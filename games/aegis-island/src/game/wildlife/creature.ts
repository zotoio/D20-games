import * as THREE from "three";
import { clamp, clamp01, damp, dampAngle, lerp, wrapAngle } from "@demos/core";
import type { Species } from "../../content/species/index.ts";
import type { DamageKind } from "../../content/weapons.ts";
import type { Stage } from "../../render/stage.ts";
import type { Genome } from "../../world/breeding.ts";
import { caveSample, terrainHeight } from "../../world/sample.ts";
import { SEA_LEVEL } from "../../world/types.ts";
import type { P3, Target } from "../combat.ts";
import { rand } from "./random.ts";
import { moodVocal, painVocal, vocalGain, vocalSound, type VocalEvent } from "../../audio/wildlife-vocals.ts";
import { PLAN_BONES, regionOf, type BodyRegion } from "../../content/species/rig.ts";
import type { Wildlife } from "./wildlife.ts";

export type Mood = "rest" | "graze" | "roam" | "alert" | "flee" | "stalk" | "attack" | "feed" | "dead";

const EULER = new THREE.Euler(0, 0, 0, "YXZ");
const QUAT = new THREE.Quaternion();
const POS = new THREE.Vector3();
const SCALE = new THREE.Vector3();
const MAT = new THREE.Matrix4();
const CAVE = { sd: 0, floor: 0, ceil: 0 };

/** One animal: senses, a small set of moods, and movement for its kind of body. */
export class Creature implements Target {
  readonly id: string;
  readonly kind = "creature";
  readonly team = "neutral" as const;
  readonly metal = false;
  readonly headY: number | null;
  readonly genome: Genome;
  readonly label: string;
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
  /** Seconds left on a directional hurt clip. */
  hurtFor = 0;
  hurtClip: "hurtL" | "hurtR" | "hurtF" | null = null;
  /** Gun-impact work can assign these. Wildlife calls them from hit and death. */
  hurtHook: ((amount: number, dir: P3) => void) | null = null;
  deathHook: ((cause: string) => void) | null = null;
  private distressClock = 0;
  readonly bones: readonly string[];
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
    this.label = `${/^[aeiou]/i.test(o.genome.name) ? "an" : "a"} ${o.genome.name.toLowerCase()}`;
    this.species = o.genome.species;
    this.bones = PLAN_BONES[this.species.plan];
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

  hit(dmg: number, by: Target | null, kind: DamageKind, at: P3): void {
    if (!this.alive) return;
    this.hp -= dmg;
    this.flash = 1;
    const dir = { x: this.x - at.x, y: this.y - at.y, z: this.z - at.z };
    this.onHurt(dmg, dir);
    if (dmg >= this.genome.hp * 0.45 && this.hp > 0) this.wild.stage.fx.sever(at, this.wild.combat.shotDir, false);
    if (this.hp <= 0) {
      this.die(by, at);
      return;
    }
    if (kind === "burn" || kind === "flame") {
      this.angry = 0;
      this.flee(by ?? at, 6);
      return;
    }
    this.wild.alarm(this, by ?? null, at);
    this.vocal(painVocal(dmg, this.hp, this.genome.hp), 1.15);
    this.wild.herdCall(this, this.hp < this.genome.hp * 0.32 ? "distress" : "herd");
  }

  /** Pain hook for gun-impact and other damage sources. `dir` points from the hit toward the animal. */
  onHurt(amount: number, dir: P3): void {
    const side = dir.x * Math.cos(this.yaw) - dir.z * Math.sin(this.yaw);
    this.hurtClip = Math.abs(side) < 0.25 ? "hurtF" : side > 0 ? "hurtR" : "hurtL";
    this.hurtFor = 0.55;
    this.hurtHook?.(amount, dir);
  }

  /** Death hook. `cause` is the damage kind or "unknown". */
  onDeath(cause: string): void {
    this.deathHook?.(cause);
  }

  /** Body region under a world-space hit, for ragdoll and wound placement. */
  regionAt(at: P3): BodyRegion {
    const c = Math.cos(-this.yaw);
    const s = Math.sin(-this.yaw);
    const dx = at.x - this.x;
    const dz = at.z - this.z;
    return regionOf(this.species.plan, { x: dx * c - dz * s, y: at.y - this.y, z: dx * s + dz * c }, this.length, this.h);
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
    if (fresh && Math.random() < 0.4) this.vocal("flee", 0.9);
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
    const dir = this.wild.combat.shotDir;
    this.vx = dir.x * 3.6;
    this.vy = Math.max(1.4, dir.y * 2.8 + 1.6);
    this.vz = dir.z * 3.6;
    const ground = this.wild.stage.collision.groundAt(at.x, at.z, at.y, 0.5);
    this.wild.stage.fx.breakOrganic({ x: at.x, y: ground + 0.55, z: at.z }, dir, true);
    this.wild.stage.fx.sever(at, dir, false);
    this.wild.ev.sound(this.wild.stage.fx.gore ? "gore" : "hit", this, 0.7);
    this.vocal("death", 1.05);
    this.onDeath(by?.kind ?? "unknown");
    this.wild.alarm(this, null, at);
    this.wild.herdCall(this, "death");
    this.wild.ev.killed(this, by);
  }

  vocal(event: VocalEvent, gain = 1): void {
    const mobile = this.wild.settings.quality === "mobile";
    const priority = event === "death" || event === "painLight" || event === "painHeavy" || event === "distress" || event === "alert";
    if ((event === "flee" || event === "alert" || event === "threat") && this.callClock > 0.55 && this.callClock < 4) return;
    if (!this.wild.takeVoice(priority)) return;
    if (event === "idle") this.callClock = rand(7, 22);
    else if (event === "alert" || event === "flee" || event === "threat") this.callClock = rand(1.1, 2.0);
    else if (event === "painLight" || event === "painHeavy" || event === "distress") this.callClock = Math.max(this.callClock, 0.28);
    const size = 0.82 + Math.min(0.4, this.h * 0.18);
    const rate = mobile ? 1 : this.genome.pitch * size;
    this.wild.ev.sound(vocalSound(this.species.id, event), this, gain * vocalGain(event, mobile), rate, mobile);
  }

  private call(gain: number): void {
    this.vocal(moodVocal(this.mood) ?? "idle", gain);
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
    if (this.mood === "stalk") {
      this.enter("attack", 10);
      return;
    }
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
    this.hurtFor = Math.max(0, this.hurtFor - dt);
    if (this.hurtFor <= 0) this.hurtClip = null;
    if (!this.alive) {
      this.fall(dt);
      return;
    }
    this.left -= dt;
    this.angry = Math.max(0, this.angry - dt);
    this.cooldown -= dt;
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock = rand(0.22, 0.38);
      this.think();
    }
    this.callClock -= dt;
    if (this.callClock <= 0) this.call(0.55);
    if (this.alive && this.hp < this.genome.hp * 0.32) {
      this.distressClock -= dt;
      if (this.distressClock <= 0) {
        this.distressClock = rand(2.4, 4.2);
        this.vocal("distress", 0.9);
      }
    }
    if (this.mood === "alert" && this.callClock <= 0.55 && Math.random() < dt * 0.8) this.vocal("alert", 0.7);
    if (this.mood === "flee" && this.callClock <= 0.55 && Math.random() < dt * 0.7) this.vocal("flee", 0.75);
    if (this.mood === "attack" && this.windup > 0.2 && Math.random() < dt * 0.8) this.vocal("attack", 0.8);
    if (this.mood === "stalk" && Math.random() < dt * 0.2) this.vocal("threat", 0.7);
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
    const cruise = s.form.moth ? 2.2 : s.form.cruise ? s.form.cruise : s.habitat === "caveAir" ? 3.4 : this.mood === "flee" ? 12 : 8.5;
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
    const soar = s.form.soars ? 0.35 : 1;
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
    // The death clip already lays the body down. A second root roll drives it through the ground.
    const dist = Math.hypot(this.x - stage.camera.position.x, this.z - stage.camera.position.z);
    const pose = { mood: this.mood, stride: this.stride, flash: this.flash, hurt: this.alive ? this.hurtClip : "death", speed: Math.hypot(this.vx, this.vz), walk: this.species.walk * this.genome.speed, run: this.species.run * this.genome.speed, scale: this.size };
    if (!this.alive && stage.fx.gore) return;
    if (!this.alive) {
      MAT.compose(POS.set(v.x, v.y + this.hop, v.z), QUAT.setFromEuler(EULER.set(this.pitch, this.yaw, 0, "YXZ")), SCALE.setScalar(this.size));
      if (stage.wildlifeHeroes.draw(this.id, this.genome, MAT, pose, dist, dt)) return;
    }
    // Rolling over needs lift, or half the body sinks into the ground.
    const lift = this.alive ? 0 : Math.abs(Math.sin(this.roll)) * this.genome.body.girth * this.genome.scale * this.size * 0.8 + (Math.abs(this.roll) > 2 ? this.h * 0.7 : 0);
    MAT.compose(POS.set(v.x, v.y + this.hop + lift, v.z), QUAT.setFromEuler(EULER.set(this.pitch, this.yaw, this.roll, "YXZ")), SCALE.setScalar(this.size));
    const drawn = stage.wildlifeHeroes.draw(this.id, this.genome, MAT, pose, dist, dt);
    if (!drawn) stage.creatures.draw(this.genome, MAT, { phase: this.phase % 64, stride: this.stride, spread: this.spread, pitch: this.headPitch, turn: this.look, flash: this.flash, offset: this.offset, glow: this.alive ? 1 : Math.max(0, 1 - this.deadFor) });
  }
}
