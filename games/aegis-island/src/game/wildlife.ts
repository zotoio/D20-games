import * as THREE from "three";
import { clamp, clamp01, damp, dampAngle, lerp, wrapAngle } from "@demos/core";
import type { Stage } from "../render/stage.ts";
import { SPECIES, activity, breed, speciesOf, type Genome, type Species } from "../world/creatures.ts";
import { biomeAt, caveSample, terrainHeight, terrainNormal } from "../world/sample.ts";
import { HALF, LAVA_LEVEL, SEA_LEVEL, type BiomeId } from "../world/types.ts";
import { visibility } from "../world/weather.ts";
import type { Combat, P3, Target } from "./combat.ts";
import type { DamageKind } from "./defs.ts";
import type { Player } from "./player.ts";
import type { Settings } from "./settings.ts";

export type Mood = "rest" | "graze" | "roam" | "alert" | "flee" | "stalk" | "attack" | "feed" | "dead";

export interface WildEvents {
  sound(name: string, p: P3, gain?: number, rate?: number): void;
  killed(c: Creature, by: Target | null): void;
}

const BASE_POPULATION = 22;
const MOST = 56;
const FAR = 135;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const EULER = new THREE.Euler(0, 0, 0, "YXZ");
const QUAT = new THREE.Quaternion();
const POS = new THREE.Vector3();
const SCALE = new THREE.Vector3();
const MAT = new THREE.Matrix4();

/** One animal: senses, a small set of moods, and movement for its kind of body. */
export class Creature implements Target {
  readonly id: string;
  readonly kind = "creature";
  readonly team = "neutral" as const;
  readonly metal = false;
  readonly headY: number | null;
  readonly genome: Genome;
  readonly species: Species;
  readonly herd: number;
  readonly r: number;
  readonly h: number;
  alive = true;
  x: number;
  y: number;
  z: number;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = rand(0, 6.28);
  hp: number;
  mood: Mood = "roam";
  /** Seconds left in the current mood. */
  left = rand(1, 5);
  airborne: boolean;
  prey: Target | null = null;
  angry = 0;
  deadFor = 0;
  leader: Creature | null = null;
  phase = Math.random();
  stride = 0;
  spread: number;
  visual: { x: number; y: number; z: number };
  private threat: P3 | null = null;
  private goal: P3 | null = null;
  private clock = Math.random() * 0.3;
  private callClock = rand(2, 16);
  private windup = 0;
  private cooldown = 0;
  private flash = 0;
  private pitch = 0;
  private roll = 0;
  private headPitch = 0;
  private look = 0;
  private speed = 0;
  private hop = 0;
  private stuck = 0;
  private skip = 0;
  private readonly offset = Math.random();
  private readonly slot = { x: rand(-1, 1), y: rand(-1, 1), z: rand(-1, 1) };
  private readonly size: number;
  private readonly waves: number;
  private readonly length: number;
  private readonly wild: Wildlife;

  constructor(o: { id: string; genome: Genome; at: P3; herd: number; size: number; hpScale: number }, wild: Wildlife) {
    this.id = o.id;
    this.wild = wild;
    this.genome = o.genome;
    this.species = o.genome.species;
    this.herd = o.herd;
    this.size = o.size;
    const b = wild.stage.creatures.body(o.genome);
    this.length = b.length * o.size;
    this.waves = b.wave[1];
    this.r = Math.max(this.flies ? 0.3 : 0.2, b.radius * o.size);
    this.h = Math.max(0.24, b.height * o.size);
    this.headY = b.height * o.size > 0.9 ? this.h * 0.74 : null;
    this.hp = o.genome.hp * o.hpScale;
    this.x = o.at.x;
    this.y = o.at.y;
    this.z = o.at.z;
    this.airborne = this.flies && (this.species.habitat === "caveAir" || Math.random() < 0.6);
    this.spread = this.airborne ? 1 : 0;
    if (this.airborne) this.y += rand(4, 9);
    this.visual = { x: this.x, y: this.y, z: this.z };
  }

  get bulk(): number {
    return this.r * this.h * this.length;
  }
  get flies(): boolean {
    return this.species.plan === "flyer";
  }
  get swims(): boolean {
    return this.species.habitat === "water";
  }
  get floats(): boolean {
    return this.species.plan === "jelly";
  }

  hit(dmg: number, by: Target | null, _kind: DamageKind, at: P3): void {
    if (!this.alive) return;
    this.hp -= dmg;
    this.flash = 1;
    if (this.hp <= 0) {
      this.die(by, at);
      return;
    }
    this.wild.alarm(this, by ?? null, at);
    this.call(1.2);
  }

  /** Told by the herd that something went wrong nearby. */
  provoke(by: Target | null, from: P3): void {
    if (!this.alive) return;
    const fights = this.wild.temperOf(this) === "hunter" || this.wild.temperOf(this) === "defensive";
    if (by && fights && this.species.bite > 0 && this.wild.canFight(by) && this.hp > this.genome.hp * 0.2) {
      this.angry = 18;
      this.prey = by;
      this.enter("attack", 14);
    } else this.flee(from, rand(4, 7));
  }

  flee(from: P3, seconds: number): void {
    if (!this.alive || this.wild.settings.temper === "tame") return;
    const fresh = this.mood !== "flee";
    this.threat = { x: from.x, y: from.y, z: from.z };
    this.enter("flee", seconds);
    if (this.flies) this.airborne = true;
    if (fresh && Math.random() < 0.4) this.call(0.9);
  }

  private enter(m: Mood, seconds: number): void {
    this.mood = m;
    this.left = seconds;
    this.goal = null;
    if (m !== "attack") this.windup = 0;
  }

  private die(by: Target | null, at: P3): void {
    this.alive = false;
    this.mood = "dead";
    this.hp = 0;
    const l = Math.hypot(this.x - at.x, this.z - at.z) || 1;
    this.vx = ((this.x - at.x) / l) * 1.6;
    this.vz = ((this.z - at.z) / l) * 1.6;
    this.call(1);
    this.wild.alarm(this, null, at);
    this.wild.ev.killed(this, by);
  }

  private call(gain: number): void {
    const s = this.species;
    this.callClock = rand(7, 26);
    this.wild.ev.sound(`call-${s.voice}`, this, gain * (0.45 + Math.min(1, this.h) * 0.5), this.genome.pitch);
  }

  // ---- Deciding ------------------------------------------------------------

  private think(): void {
    const w = this.wild;
    const s = this.species;
    const temper = w.temperOf(this);
    const p = w.player;
    const d = p.alive ? Math.hypot(p.x - this.x, p.y - this.y, p.z - this.z) : 999;
    const reach = s.sight * w.settings.wariness * w.sight * (w.riding ? 1.7 : p.crouching ? 0.5 : p.sprinting ? 1.25 : 1);
    const busy = this.mood === "attack" || this.mood === "stalk" || this.mood === "flee";

    if (this.angry <= 0 && this.mood !== "flee") {
      const ear = w.heard(this);
      if (ear) {
        if (temper === "hunter" && Math.random() < 0.5) this.enter("alert", 1.5);
        else if (temper !== "defensive" || Math.random() < 0.5) this.flee(ear, rand(3, 6));
        return;
      }
    }
    if (!busy && temper !== "tame" && d < reach) {
      const near = d / Math.max(1, reach);
      if (temper === "shy") {
        if (near < 0.72 / this.genome.nerve) this.flee(p, rand(3, 5));
        else this.enter("alert", 0.8);
        return;
      }
      if (temper === "calm") {
        if (near < 0.28 / this.genome.nerve || (w.riding && near < 0.5)) this.flee(p, rand(2, 4));
        else if (near < 0.6 && this.mood !== "alert" && Math.random() < 0.3) this.enter("alert", 1.6);
      } else if (temper === "defensive") {
        if (d < 3.2 + this.r && !w.riding) this.provoke(p, p);
        else if (near < 0.5) this.enter("alert", 0.9);
        if (this.mood !== "roam") return;
      } else if (w.riding) this.flee(p, 3);
      else if (w.canFight(p)) {
        this.prey = p;
        this.enter(d > 12 ? "stalk" : "attack", d > 12 ? 9 : 12);
        return;
      }
    }
    if (!busy && w.settings.foodChain) {
      if (s.temper === "hunter" && this.mood !== "feed" && Math.random() < 0.05) {
        const q = w.preyFor(this);
        if (q) {
          this.prey = q;
          this.enter("stalk", 10);
          return;
        }
      } else if (s.temper !== "hunter" && s.temper !== "defensive") {
        const q = w.hunterNear(this);
        if (q) {
          this.flee(q, 3);
          return;
        }
      }
    }
    if (this.left > 0) return;
    if (this.mood === "stalk") return this.enter("attack", 10);
    if (this.mood === "attack") {
      this.prey = null;
      this.angry = 0;
    }
    const roll = Math.random();
    if (this.flies) {
      if (this.airborne && s.habitat === "air" && roll < 0.3 && !w.stormy) {
        this.enter("graze", rand(6, 18));
        const at = w.perch(this);
        if (at) this.goal = at;
        else this.enter("roam", 6);
      } else {
        this.airborne ||= roll < 0.6 || s.habitat === "caveAir";
        this.enter(this.airborne ? "roam" : "graze", rand(5, 14));
      }
      return;
    }
    if (roll < 0.42) this.enter("roam", rand(4, 10));
    else if (roll < 0.85) this.enter("graze", rand(4, 11));
    else this.enter("rest", rand(5, 14));
  }

  // ---- Moving --------------------------------------------------------------

  step(dt: number, distance: number): void {
    // Distant animals think and move at half rate, with double steps.
    if (distance > 55) {
      this.skip ^= 1;
      if (this.skip) return;
      dt *= 2;
    }
    this.flash = Math.max(0, this.flash - dt * 5);
    if (!this.alive) return this.fall(dt);
    this.left -= dt;
    this.angry = Math.max(0, this.angry - dt);
    this.cooldown -= dt;
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock = rand(0.22, 0.38);
      this.think();
    }
    this.callClock -= dt;
    if (this.callClock <= 0) this.call(0.6);
    const want = this.steer(dt);
    if (this.flies && this.airborne) this.fly(dt, want);
    else if (this.swims || this.floats) this.drift(dt, want);
    else this.walk(dt, want);
  }

  /** Works out a heading and speed from the current mood. Returns speed in metres per second. */
  private steer(dt: number): number {
    const s = this.species;
    const pace = this.genome.speed;
    let speed = 0;
    let to: P3 | null = null;
    this.look = damp(this.look, 0, 3, dt);
    let nod = 0;
    if (this.mood === "flee" && this.threat) {
      const a = Math.atan2(this.z - this.threat.z, this.x - this.threat.x) + Math.sin(this.left * 1.7 + this.offset * 6) * 0.5;
      to = { x: this.x + Math.cos(a) * 9, y: this.y, z: this.z + Math.sin(a) * 9 };
      speed = s.run * pace;
    } else if ((this.mood === "stalk" || this.mood === "attack") && this.prey) {
      const q = this.prey;
      const d = Math.hypot(q.x - this.x, q.z - this.z);
      const lost = !q.alive || d > s.sight * 2.4 || (q === this.wild.player && !this.wild.canFight(q));
      if (lost) {
        this.prey = null;
        this.enter("roam", 4);
      } else {
        to = q;
        const reach = this.front + q.r + 0.45 * this.size;
        if (this.mood === "stalk") {
          speed = s.walk * 1.5 * pace;
          nod = -0.25;
          if (d < 11) this.enter("attack", 12);
        } else if (this.windup > 0) {
          this.windup -= dt;
          nod = 0.35;
          speed = s.run * 0.5;
          if (this.windup <= 0) {
            this.cooldown = rand(1, 1.6);
            nod = -0.7;
            if (d < reach + 0.5 && Math.abs(q.y - this.y) < 2.2) this.wild.bite(this, q);
          }
        } else if (d < reach + 0.15) {
          if (this.cooldown <= 0) this.windup = 0.34;
          else speed = -s.walk * 0.6;
        } else speed = s.run * pace * (this.swims ? 0.8 : 1);
        if (this.swims) to = { ...q, y: q.y + 0.6 };
      }
    } else if (this.mood === "alert") {
      const p = this.wild.player;
      this.look = clamp(wrapAngle(Math.atan2(-(p.x - this.x), -(p.z - this.z)) - this.yaw), -1.1, 1.1);
      nod = 0.12;
      if (this.species.temper !== "shy" && Math.abs(this.look) > 0.8) to = p;
    } else if (this.mood === "graze" || this.mood === "feed") {
      nod = this.airborne ? 0 : -0.55 - Math.sin(this.left * 1.9) * 0.18;
      if (this.goal && this.airborne) {
        to = this.goal;
        speed = s.run * 0.55;
      } else if (Math.sin(this.left * 0.9 + this.offset * 9) > 0.75) speed = s.walk * 0.35;
    } else if (this.mood === "roam" || this.floats || this.swims) {
      if (this.leader?.alive) {
        const l = this.leader;
        const gap = this.flies ? 3.2 : 1.6 + this.r * 2;
        const at = { x: l.x + this.slot.x * gap * 1.5, y: l.y + this.slot.y * gap * 0.5, z: l.z + this.slot.z * gap * 1.5 };
        const d = Math.hypot(at.x - this.x, at.z - this.z);
        to = at;
        speed = (this.flies && this.airborne ? s.run * 0.62 : s.walk * pace) * clamp(d / (gap * 0.8), this.flies || this.swims ? 0.75 : 0, 1.9);
      } else {
        if (!this.goal || Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < 2) this.goal = this.wild.wanderPoint(this);
        to = this.goal;
        speed = this.flies && this.airborne ? s.run * 0.6 : s.walk * pace;
      }
    }
    this.headPitch = damp(this.headPitch, nod, this.windup > 0 || nod < -0.6 ? 14 : 4, dt);
    if (to) {
      this.detour = Math.max(0, this.detour - dt);
      const goal = Math.atan2(-(to.x - this.x), -(to.z - this.z)) + (this.detour > 0 ? this.dodge : 0);
      const agile = this.flies && this.airborne ? 1.7 : speed > s.walk * 2 ? 5 : 2.6;
      const before = this.yaw;
      // Crabs run side-on.
      this.yaw = dampAngle(this.yaw, s.form.wide && speed > 0 ? goal + (this.offset > 0.5 ? 1.3 : -1.3) : goal, agile, dt);
      this.roll = damp(this.roll, this.flies && this.airborne ? clamp(wrapAngle(this.yaw - before) / dt, -1.3, 1.3) * 0.55 : 0, 4, dt);
      this.aim = to;
    } else this.aim = null;
    return speed;
  }

  private aim: P3 | null = null;
  /** Seconds left walking around something, and the angle taken to do it. */
  private detour = 0;
  private dodge = 1.25;

  /** How far the body reaches ahead of its centre. */
  private get front(): number {
    return Math.max(this.r, this.length * 0.42);
  }

  /** Keeps the body out of whoever it is walking into, so attackers stop in front of you, not inside you. */
  private keepOff(q: { x: number; y: number; z: number; r: number }): void {
    const [dx, dz] = [this.x - q.x, this.z - q.z];
    const d = Math.hypot(dx, dz);
    const least = this.front + q.r;
    if (d >= least || Math.abs(q.y - this.y) > 1.8) return;
    const k = d > 0.01 ? least / d : 0;
    this.x = q.x + (k ? dx * k : Math.sin(this.yaw) * least);
    this.z = q.z + (k ? dz * k : Math.cos(this.yaw) * least);
  }

  private heading(): [number, number] {
    const side = this.species.form.wide && this.speed > 0 && this.aim ? (this.offset > 0.5 ? -1.3 : 1.3) : 0;
    return [-Math.sin(this.yaw + side), -Math.cos(this.yaw + side)];
  }

  private walk(dt: number, want: number): void {
    const s = this.species;
    const col = this.wild.stage.collision;
    this.speed = damp(this.speed, want, want > this.speed ? 5 : 8, dt);
    const [fx, fz] = this.heading();
    const [ox, oz] = [this.x, this.z];
    this.x += fx * this.speed * dt;
    this.z += fz * this.speed * dt;
    if (Math.abs(this.speed) > 0.05) {
      if (this.wild.blocked(this, this.x, this.z)) {
        this.x = ox;
        this.z = oz;
        this.speed *= 0.4;
        this.goal = null;
        this.stuck += dt;
        this.yaw += (this.offset > 0.5 ? 1 : -1) * 3.2 * dt;
        if (this.stuck > 1.2) {
          this.stuck = 0;
          if (this.mood === "attack" || this.mood === "stalk") {
            this.prey = null;
            this.enter("roam", 5);
          } else if (this.threat) this.threat = { x: this.x + rand(-5, 5), y: this.y, z: this.z + rand(-5, 5) };
        }
      } else {
        this.stuck = Math.max(0, this.stuck - dt);
        const body = { x: this.x, y: this.y, z: this.z };
        col.resolve(body, Math.min(0.7, this.r), Math.max(0.5, this.h), 0.4);
        this.x = body.x;
        this.z = body.z;
      }
    }
    this.keepOff(this.wild.player);
    if (this.prey && this.prey !== (this.wild.player as Target)) this.keepOff(this.prey);
    const g = col.groundAt(this.x, this.z, this.y, 0.7);
    if (this.y > g + 0.02) {
      this.vy -= 16 * dt;
      this.y = Math.max(g, this.y + this.vy * dt);
    } else {
      this.y = damp(this.y, g, 18, dt);
      this.vy = 0;
    }
    this.vx = (this.x - ox) / dt;
    this.vz = (this.z - oz) / dt;
    const moving = Math.hypot(this.vx, this.vz);
    if (this.speed > 0.4 && moving < this.speed * 0.3 && this.detour <= 0) {
      this.stuck += dt * 2;
      if (this.stuck > 0.5) {
        this.stuck = 0;
        this.detour = rand(0.7, 1.5);
        this.dodge *= -1.1;
        if (Math.abs(this.dodge) > 2.4) this.dodge = 1.25;
      }
    }
    if (s.plan === "serpent") this.phase += (moving * dt * this.waves) / 6.2832;
    else if (s.plan === "hopper") {
      const rate = moving > 0.1 ? clamp(moving / (0.5 + this.genome.body.leg * this.genome.scale * 3), 0.9, 3.4) : 0;
      this.phase += rate * dt;
      const arc = Math.max(0, Math.sin((this.phase % 1) * Math.PI * 2 - 0.6));
      this.hop = arc * Math.min(0.55, 0.1 + moving * 0.055) * this.size;
    } else this.phase += (moving * dt) / ((this.genome.body.leg * (s.plan === "crawler" ? 0.9 : 2.1) + 0.12) * this.genome.scale * this.size);
    this.stride = damp(this.stride, clamp01(moving / Math.max(0.5, s.walk * 1.4)) * lerp(0.62, 1, clamp01(moving / s.run)), 9, dt);
    this.spread = damp(this.spread, 0, 7, dt);
    // Long and low bodies lie along the slope.
    const reach = Math.max(0.2, this.length * 0.35);
    const [ax, az] = [-Math.sin(this.yaw) * reach, -Math.cos(this.yaw) * reach];
    const up = col.groundAt(this.x + ax, this.z + az, this.y, 1) - col.groundAt(this.x - ax, this.z - az, this.y, 1);
    this.pitch = dampAngle(this.pitch, clamp(Math.atan2(up, reach * 2), -0.75, 0.75) * (s.plan === "strider" ? 0.15 : 1), 7, dt);
    if (s.form.low || s.plan === "crawler" || s.plan === "serpent") {
      const side = col.groundAt(this.x - az * 0.4, this.z + ax * 0.4, this.y, 1) - col.groundAt(this.x + az * 0.4, this.z - ax * 0.4, this.y, 1);
      this.roll = dampAngle(this.roll, clamp(Math.atan2(side, reach * 0.8), -0.6, 0.6), 7, dt);
    }
  }

  private fly(dt: number, want: number): void {
    const w = this.wild;
    const s = this.species;
    const landing = this.mood === "graze" && this.goal;
    this.speed = damp(this.speed, Math.max(want, s.run * (s.form.moth ? 0.25 : 0.45)), 2, dt);
    const [fx, fz] = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    let floor = w.stage.collision.groundAt(this.x, this.z, this.y, 0.5);
    let roof = 1e4;
    if (s.habitat === "caveAir") {
      const c = caveSample(w.stage.world, this.x, this.z, CAVE);
      if (c.sd < 0) [floor, roof] = [c.floor, c.ceil];
    }
    floor = Math.max(floor, SEA_LEVEL);
    const cruise = s.form.moth ? 2.2 : s.id === "ash-vulture" ? 26 : s.habitat === "caveAir" ? 3.4 : this.mood === "flee" ? 12 : 8.5;
    let height = this.leader?.alive && this.leader.airborne ? this.leader.y + this.slot.y * 1.6 : floor + cruise + this.slot.y * cruise * 0.25;
    if (landing) {
      const d = Math.hypot(this.goal!.x - this.x, this.goal!.z - this.z);
      height = floor + clamp(d * 0.45, 0, cruise);
      if (d < 3) this.speed = damp(this.speed, 1.2, 5, dt);
      if (this.y < floor + 0.12) {
        this.airborne = false;
        this.goal = null;
        this.vy = 0;
        this.y = floor;
        return;
      }
    }
    height = Math.min(height, roof - this.h - 0.4);
    height = Math.max(height, landing ? floor : floor + 0.9);
    this.vy = damp(this.vy, clamp((height - this.y) * 1.4, -4.5, 4.5), 3, dt);
    const [ox, oz] = [this.x, this.z];
    this.x += fx * this.speed * dt;
    this.z += fz * this.speed * dt;
    this.y += this.vy * dt;
    if (w.airBlocked(this, this.x, this.y, this.z)) {
      this.x = ox;
      this.z = oz;
      this.goal = null;
      this.yaw += (this.offset > 0.5 ? 1 : -1) * 4 * dt;
      if (s.habitat !== "caveAir") this.y += 3 * dt;
    }
    this.y = Math.max(this.y, floor);
    this.vx = (this.x - ox) / dt;
    this.vz = (this.z - oz) / dt;
    const beat = s.form.moth ? 6.5 : clamp(2.1 / Math.sqrt(this.genome.body.wing * this.genome.scale), 1.3, 5);
    const effort = clamp01(0.3 + this.vy * 0.24 + (this.speed < s.run * 0.5 ? 0.35 : 0) + (this.mood === "flee" ? 0.4 : 0));
    const soar = s.id === "ash-vulture" || s.id === "sailwing" ? 0.35 : 1;
    this.stride = damp(this.stride, s.form.moth ? 1 : lerp(0.05, 1, effort) * (this.vy > 0.8 ? 1 : soar), 3, dt);
    this.phase += beat * dt * (0.6 + this.stride * 0.5);
    this.spread = damp(this.spread, 1, 9, dt);
    this.pitch = damp(this.pitch, clamp(this.vy * 0.09, -0.5, 0.5), 4, dt);
  }

  private drift(dt: number, want: number): void {
    const w = this.wild;
    this.speed = damp(this.speed, want, 2.4, dt);
    const [fx, fz] = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    const pulse = this.floats ? 0.5 + 0.8 * Math.max(0, Math.cos(this.phase * 6.2832)) : 1;
    const [ox, oz] = [this.x, this.z];
    this.x += fx * this.speed * pulse * dt;
    this.z += fz * this.speed * pulse * dt;
    let lo: number;
    let hi: number;
    if (this.swims) {
      lo = terrainHeight(w.stage.world.height, this.x, this.z) + (this.floats ? this.genome.body.tail * this.genome.scale * this.size + 0.1 : this.h * 0.6);
      hi = SEA_LEVEL - this.h * 0.7 - 0.06;
    } else {
      const c = caveSample(w.stage.world, this.x, this.z, CAVE);
      lo = (c.sd < 0 ? c.floor : w.stage.collision.groundAt(this.x, this.z, this.y)) + this.genome.body.tail * this.genome.scale * this.size + 0.5;
      hi = c.sd < 0 ? Math.min(lo + 3.5, c.ceil - this.h - 0.4) : lo + 3;
    }
    const shut = hi < lo - 0.15 || (this.swims ? false : w.airBlocked(this, this.x, this.y, this.z));
    if (shut) {
      this.x = ox;
      this.z = oz;
      this.goal = null;
      this.yaw += (this.offset > 0.5 ? 1 : -1) * 4 * dt;
    } else {
      const deep = this.aim && (this.leader || this.mood === "attack") ? clamp(this.aim.y, lo, Math.max(lo, hi)) : lerp(lo, Math.max(lo, hi), 0.5 + 0.4 * Math.sin(this.offset * 6 + w.time * 0.23));
      this.y = damp(this.y, deep, 1.4, dt);
    }
    this.vx = (this.x - ox) / dt;
    this.vz = (this.z - oz) / dt;
    this.phase += dt * (this.floats ? 0.42 + this.speed * 0.4 : 0.8 + this.speed * 1.1);
    this.stride = damp(this.stride, clamp01(0.3 + this.speed / this.species.run), 4, dt);
    this.pitch = this.floats ? clamp(this.speed * 0.4, 0, 0.5) * -1 : 0;
  }

  private fall(dt: number): void {
    this.deadFor += dt;
    const g = this.wild.stage.collision.groundAt(this.x, this.z, this.y, 0.5);
    const water = this.y < SEA_LEVEL && !this.wild.stage.collision.inCave(this.x, this.y + 0.5, this.z);
    this.vy = water ? damp(this.vy, this.swims ? 0.12 : -0.4, 3, dt) : this.vy - 14 * dt;
    this.y = Math.max(g - (this.deadFor > 14 ? (this.deadFor - 14) * 0.25 : 0), this.y + this.vy * dt);
    if (this.y <= g) this.vy = 0;
    const k = Math.exp(-dt * 4);
    this.vx *= k;
    this.vz *= k;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const belly = this.species.plan === "crawler" ? Math.PI : this.species.plan === "serpent" ? 0.6 : 1.5;
    this.roll = damp(this.roll, (this.offset > 0.5 ? 1 : -1) * belly, 6, dt);
    this.pitch = damp(this.pitch, 0, 5, dt);
    this.stride = damp(this.stride, 0, 5, dt);
    this.hop = damp(this.hop, 0, 8, dt);
    this.spread = damp(this.spread, this.flies ? 0.35 : 0, 3, dt);
    this.headPitch = damp(this.headPitch, -0.3, 4, dt);
  }

  draw(stage: Stage, dt: number): void {
    const k = 1 - Math.exp(-dt * 26);
    const v = this.visual;
    if (Math.hypot(this.x - v.x, this.z - v.z) > 6) Object.assign(v, { x: this.x, y: this.y, z: this.z });
    v.x += (this.x - v.x) * k;
    v.y += (this.y - v.y) * k;
    v.z += (this.z - v.z) * k;
    // Rolling over needs lift, or half the body sinks into the ground.
    const lift = this.alive ? 0 : Math.abs(Math.sin(this.roll)) * this.genome.body.girth * this.genome.scale * this.size * 0.8 + (Math.abs(this.roll) > 2 ? this.h * 0.7 : 0);
    MAT.compose(POS.set(v.x, v.y + this.hop + lift, v.z), QUAT.setFromEuler(EULER.set(this.pitch, this.yaw, this.roll, "YXZ")), SCALE.setScalar(this.size));
    stage.creatures.draw(this.genome, MAT, { phase: this.phase % 64, stride: this.stride, spread: this.spread, pitch: this.headPitch, turn: this.look, flash: this.flash, offset: this.offset, glow: this.alive ? 1 : Math.max(0, 1 - this.deadFor) });
  }
}

const CAVE = { sd: 0, floor: 0, ceil: 0 };

/** Keeps the country around the player populated, and runs every animal in it. */
export class Wildlife {
  readonly list: Creature[] = [];
  readonly stage: Stage;
  readonly player: Player;
  readonly combat: Combat;
  readonly ev: WildEvents;
  settings: Settings;
  riding = false;
  time = 0;
  /** Share of normal sight left by the weather. */
  sight = 1;
  stormy = false;
  private readonly breeds = new Map<string, Genome>();
  private spawnClock = 0;
  private serial = 0;
  private herds = 0;
  private last = { x: 1e9, z: 1e9 };

  constructor(stage: Stage, player: Player, combat: Combat, settings: Settings, ev: WildEvents) {
    this.stage = stage;
    this.player = player;
    this.combat = combat;
    this.settings = settings;
    this.ev = ev;
  }

  genome(s: Species, variant: number): Genome {
    const m = this.settings.mutation;
    const key = `${s.id}-${variant}-${m}`;
    let g = this.breeds.get(key);
    if (!g) this.breeds.set(key, (g = breed(this.stage.world.seed, s, variant, m)));
    return g;
  }

  temperOf(c: Creature): Species["temper"] | "tame" {
    const t = this.settings.temper;
    if (t === "tame") return "tame";
    if (t === "savage" && c.species.bite > 0) return "hunter";
    if (t === "defensive" && c.species.temper === "hunter") return c.angry > 0 ? "hunter" : "defensive";
    return c.species.temper;
  }

  canFight(t: Target): boolean {
    if (this.settings.temper === "tame" || !t.alive) return false;
    return t === (this.player as Target) ? !this.riding && this.player.invulnerable <= 0 : t.kind === "creature" || t.kind === "bot";
  }

  bite(c: Creature, t: Target): void {
    const toPlayer = t === (this.player as Target);
    const dmg = c.species.bite * Math.sqrt(c.genome.scale) * (toPlayer ? this.settings.creatureDamage : 1.6);
    this.ev.sound(c.species.bite > 12 ? "pounce" : "slash", c, 0.6, c.genome.pitch);
    if (dmg > 0) t.hit(dmg, c, "melee", { x: c.x, y: c.y + c.h * 0.6, z: c.z });
    if (!toPlayer && !t.alive) {
      c.prey = null;
      c.mood = "feed";
      c.left = 12;
    }
  }

  /** Spreads fright or anger through a herd. */
  alarm(c: Creature, by: Target | null, from: P3): void {
    for (const o of this.list) if (o.alive && (o === c || (o.herd === c.herd && Math.hypot(o.x - c.x, o.z - c.z) < 45))) o.provoke(by, from);
  }

  /** Thunder, explosions and anything else that frightens everyone. */
  startle(p: P3, r: number): void {
    for (const c of this.list) if (c.alive && c.angry <= 0 && c.species.temper !== "hunter" && Math.hypot(c.x - p.x, c.z - p.z) < r) c.flee(p, rand(2, 5));
  }

  heard(c: Creature): P3 | null {
    for (const n of this.combat.noises) {
      if (Math.hypot(n.x - c.x, n.z - c.z) < n.r * 0.5 * this.settings.wariness) return { x: n.x, y: c.y, z: n.z };
    }
    return null;
  }

  preyFor(c: Creature): Creature | null {
    let best: Creature | null = null;
    let near = c.species.sight;
    for (const o of this.list) {
      if (!o.alive || o === c || o.airborne || o.swims || o.species.temper === "hunter" || o.bulk > c.bulk * 1.2) continue;
      const d = Math.hypot(o.x - c.x, o.z - c.z);
      if (d < near) {
        near = d;
        best = o;
      }
    }
    return best;
  }

  hunterNear(c: Creature): Creature | null {
    return this.list.find((o) => o.alive && o.species.temper === "hunter" && o.mood !== "feed" && Math.hypot(o.x - c.x, o.z - c.z) < 9 && Math.abs(o.y - c.y) < 4) ?? null;
  }

  // ---- Places ----------------------------------------------------------------

  private lava(x: number, z: number): boolean {
    const v = this.stage.world.volcano;
    return this.player.lavaAt(x, z) > 0.25 || (Math.hypot(x - v.x, z - v.z) < v.rim && terrainHeight(this.stage.world.height, x, z) < LAVA_LEVEL + 3);
  }

  /** Whether walking into a spot is a bad idea for this animal. */
  blocked(c: Creature, x: number, z: number): boolean {
    if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30) return true;
    const w = this.stage.world;
    if (c.species.habitat === "cave") {
      const s = caveSample(w, x, z, CAVE);
      return s.sd > -0.5 - Math.min(0.8, c.r);
    }
    const h = terrainHeight(w.height, x, z);
    if (h < (c.species.habitat === "shore" ? SEA_LEVEL - 0.3 : SEA_LEVEL + 0.25)) return true;
    if (Math.abs(this.stage.collision.groundAt(x, z, c.y, 0.7) - c.y) > 1.6) return true;
    return this.lava(x, z) || (terrainNormal(w.height, x, z).y < 0.66 && h > c.y);
  }

  airBlocked(c: Creature, x: number, y: number, z: number): boolean {
    if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30) return true;
    if (c.species.habitat === "caveAir") {
      const s = caveSample(this.stage.world, x, z, CAVE);
      return s.sd > -0.7;
    }
    return this.stage.collision.groundAt(x, z, y + 1.4, 0) > y + 0.3;
  }

  wanderPoint(c: Creature): P3 | null {
    const range = c.flies ? 45 : c.swims ? 16 : 14;
    for (let i = 0; i < 6; i++) {
      const a = c.yaw + rand(-1.5, 1.5) + (i > 3 ? Math.PI : 0);
      const d = rand(0.35, 1) * range;
      const x = c.x - Math.sin(a) * d;
      const z = c.z - Math.cos(a) * d;
      if (c.swims) {
        if (terrainHeight(this.stage.world.height, x, z) < SEA_LEVEL - 1.1) return { x, y: SEA_LEVEL - 0.8, z };
      } else if (c.flies || c.floats) {
        if (c.species.habitat !== "caveAir" || caveSample(this.stage.world, x, z, CAVE).sd < -1.4) return { x, y: c.y, z };
      } else if (c.species.habitat === "cave") {
        if (caveSample(this.stage.world, x, z, CAVE).sd < -1.4) return { x, y: c.y, z };
      } else {
        const h = terrainHeight(this.stage.world.height, x, z);
        if (h > SEA_LEVEL + 0.3 && !this.lava(x, z) && (c.species.habitat !== "shore" || h < 6)) return { x, y: h, z };
      }
    }
    return null;
  }

  /** A clear patch of ground for a bird to come down on. */
  perch(c: Creature): P3 | null {
    for (let i = 0; i < 6; i++) {
      const x = c.x + rand(-26, 26);
      const z = c.z + rand(-26, 26);
      const y = terrainHeight(this.stage.world.height, x, z);
      if (y < SEA_LEVEL + 0.4 || this.lava(x, z) || terrainNormal(this.stage.world.height, x, z).y < 0.85) continue;
      if (this.stage.collision.groundAt(x, z, y + 60, 0) > y + 0.6) continue;
      return { x, y, z };
    }
    return null;
  }

  private hidden(x: number, y: number, z: number, d: number): boolean {
    const cam = this.stage.camera;
    const f = cam.getWorldDirection(POS);
    const [dx, dy, dz] = [x - cam.position.x, y - cam.position.y, z - cam.position.z];
    if ((dx * f.x + dy * f.y + dz * f.z) / Math.max(1, d) < 0.45) return true;
    return !this.stage.collision.lineOfSight(cam.position.x, cam.position.y, cam.position.z, x, y + 0.8, z);
  }

  private site(first: boolean): { p: P3; biome: BiomeId; cave: boolean } | null {
    const w = this.stage.world;
    const p = this.player;
    if (this.stage.under > 0.25 || (this.stage.biome === "caves" && Math.random() < 0.3)) {
      const rooms = w.caveNodes.filter((n) => n.r > 0 && Math.hypot(n.x - p.x, n.z - p.z) < 95);
      if (rooms.length) {
        const n = rooms[Math.floor(Math.random() * rooms.length)]!;
        const a = rand(0, 6.28);
        const r = Math.sqrt(Math.random()) * n.r * 0.82;
        return { p: { x: n.x + Math.cos(a) * r, y: n.floor, z: n.z + Math.sin(a) * r }, biome: "caves", cave: true };
      }
    }
    if (this.stage.under > 0.6) return null;
    const a = rand(0, 6.28);
    const d = rand(first ? 15 : 32, first ? 70 : 92);
    const x = p.x + Math.cos(a) * d;
    const z = p.z + Math.sin(a) * d;
    if (Math.abs(x) > HALF - 40 || Math.abs(z) > HALF - 40) return null;
    return { p: { x, y: terrainHeight(w.height, x, z), z }, biome: biomeAt(w, x, z), cave: false };
  }

  private fits(s: Species, at: P3, cave: boolean): boolean {
    if (s.habitat === "cave" || s.habitat === "caveAir") return cave;
    if (cave) return false;
    if (s.habitat === "water") return at.y < SEA_LEVEL - 1.6;
    if (s.habitat === "air") return at.y > SEA_LEVEL - 4;
    if (at.y < SEA_LEVEL + 0.4 || this.lava(at.x, at.z) || terrainNormal(this.stage.world.height, at.x, at.z).y < 0.8) return false;
    if (this.stage.collision.groundAt(at.x, at.z, at.y + 40, 0) > at.y + 0.6) return false;
    return s.habitat !== "shore" || at.y < 5;
  }

  /** Puts one group down. Returns how many animals arrived. */
  private settle(first: boolean): number {
    const site = this.site(first);
    if (!site) return 0;
    const { p, biome, cave } = site;
    const d = Math.hypot(p.x - this.player.x, p.z - this.player.z);
    if (!first && d < 75 && !this.hidden(p.x, p.y, p.z, d)) return 0;
    const night = this.stage.sky.night;
    const rain = this.stage.climate.now.rain;
    const options = speciesOf(biome).filter((s) => this.fits(s, p, cave));
    const herds = (s: Species) => new Set(this.list.filter((c) => c.species === s && c.alive).map((c) => c.herd)).size;
    // Birds fit anywhere, so without a limit they would crowd out everything that needs a particular place.
    const room = (s: Species) => (herds(s) < (s.group[1] > 6 || s.habitat === "air" ? 1 : 3) * Math.max(1, this.settings.creatures) ? 1 : 0);
    const weights = options.map((s) => (room(s) * s.common * activity(s, night, rain, this.settings.bodyClock)) / (1 + herds(s) * 2));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    const s = options.find((_, i) => (r -= weights[i]!) < 0);
    return s ? this.introduce(s, p) : 0;
  }

  /** Spawns a group of one species around a point. Also used by the test hooks. */
  introduce(s: Species, p: P3, count?: number, variant?: number): number {
    const lo = s.group[0];
    const n = count ?? Math.max(1, Math.round(rand(lo, s.group[1]) * Math.min(1.4, 0.5 + this.settings.creatures * 0.5)));
    const herd = ++this.herds;
    const main = variant ?? Math.floor(Math.random() * this.settings.variants);
    let leader: Creature | null = null;
    let made = 0;
    for (let i = 0; i < n && this.list.length < MOST + 12; i++) {
      const spreadOut = i ? 1.2 + Math.sqrt(i) * (s.body.len + 0.8) : 0;
      const a = i * 2.4;
      const at = { x: p.x + Math.cos(a) * spreadOut, y: p.y, z: p.z + Math.sin(a) * spreadOut };
      if (s.habitat === "water") at.y = SEA_LEVEL - 0.9;
      else if (s.habitat !== "cave" && s.habitat !== "caveAir") at.y = Math.max(SEA_LEVEL - 0.3, terrainHeight(this.stage.world.height, at.x, at.z));
      if (i && !this.fits(s, { ...at, y: s.habitat === "water" ? terrainHeight(this.stage.world.height, at.x, at.z) : at.y }, s.habitat === "cave" || s.habitat === "caveAir")) continue;
      const g = this.genome(s, variant ?? (Math.random() < 0.8 ? main : Math.floor(Math.random() * this.settings.variants)));
      const c = new Creature({ id: `w-${this.serial++}`, genome: g, at, herd, size: this.settings.creatureSize, hpScale: this.settings.creatureHealth }, this);
      if (leader) c.leader = leader;
      else leader = c;
      this.list.push(c);
      made++;
    }
    return made;
  }

  // ---- Loop --------------------------------------------------------------------

  step(dt: number): void {
    this.time += dt;
    const p = this.player;
    const w = this.stage.climate.now;
    const outside = 1 - this.stage.under;
    this.sight = this.settings.weatherPlay ? lerp(1, visibility(w), outside) : 1;
    this.stormy = w.bolt > 0.3 || w.rain > 0.7;
    this.spawnClock -= dt;
    if (this.spawnClock <= 0) {
      this.spawnClock = 0.4;
      this.populate();
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i]!;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      c.step(dt, d);
      if (d > FAR || c.deadFor > 18) this.list.splice(i, 1);
      if (c.leader && !c.leader.alive) c.leader = this.list.find((o) => o.alive && o !== c && o.herd === c.herd && !o.leader) ?? null;
    }
  }

  private populate(): void {
    const p = this.player;
    const moved = Math.hypot(p.x - this.last.x, p.z - this.last.z) > 150;
    this.last = { x: p.x, z: p.z };
    const want = Math.min(MOST, Math.round(BASE_POPULATION * this.settings.creatures));
    let have = this.list.filter((c) => c.alive).length;
    if (have < want) {
      const tries = moved ? 140 : 4;
      for (let i = 0; i < tries && have < want; i++) have += this.settle(moved);
    }
    // Species whose hour has passed slip away once nobody is watching.
    const night = this.stage.sky.night;
    const rain = this.stage.climate.now.rain;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i]!;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      const cave = c.species.habitat === "cave" || c.species.habitat === "caveAir";
      const over = have > want + 10 || (d > 38 && activity(c.species, night, rain, this.settings.bodyClock) < 0.12) || (cave && this.stage.under < 0.1 && d > 70);
      if (!over || (d < 90 && !this.hidden(c.x, c.y, c.z, d))) continue;
      this.list.splice(i, 1);
      have--;
    }
  }

  draw(dt: number): void {
    const m = this.stage.creatures;
    m.shine = this.settings.creatureGlow;
    m.begin();
    for (const c of this.list) c.draw(this.stage, dt);
    m.end(dt);
  }

  /** The animal nearest the middle of the view, if one is close enough to make out. */
  inView(range: number): Creature | null {
    const cam = this.stage.camera;
    const f = cam.getWorldDirection(new THREE.Vector3());
    let best: Creature | null = null;
    let score = 0;
    for (const c of this.list) {
      if (!c.alive) continue;
      const [dx, dy, dz] = [c.x - cam.position.x, c.y + c.h * 0.5 - cam.position.y, c.z - cam.position.z];
      const d = Math.hypot(dx, dy, dz);
      if (d > range) continue;
      const dot = (dx * f.x + dy * f.y + dz * f.z) / Math.max(0.1, d);
      const off = Math.acos(Math.min(1, dot)) - c.r / Math.max(1, d);
      if (off > 0.11 || 1 - off <= score) continue;
      if (!this.stage.collision.lineOfSight(cam.position.x, cam.position.y, cam.position.z, c.x, c.y + c.h * 0.6, c.z)) continue;
      score = 1 - off;
      best = c;
    }
    return best;
  }

  clear(): void {
    this.list.length = 0;
    this.last = { x: 1e9, z: 1e9 };
    this.breeds.clear();
  }
}

export const SPECIES_TOTAL = SPECIES.length;
