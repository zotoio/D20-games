import * as THREE from "three";
import { SeededRng, clamp, damp, dampAngle, wrapAngle } from "@demos/core";
import { BOT_ARMS, CREWS, type BotArm, type BotTeam } from "../content/bots.ts";
import { GRUDGE } from "../content/betrayal.ts";
import { WEAPONS, type DamageKind } from "../content/weapons.ts";
import type { Stage } from "../render/stage.ts";
import { SEA_LEVEL, type Road } from "../world/types.ts";
import type { Combat, P3, Target } from "./combat.ts";
import { HumanView, disposeTag, nameTag } from "./human.ts";
import type { DriveInput, Vehicle } from "./vehicles/vehicle.ts";

export interface BotEvents {
  sound(name: string, p: P3, gain?: number): void;
  killed(b: Bot, by: Target | null, kind: DamageKind): void;
}

type BotState = "roam" | "fight" | "cover" | "board" | "drive";

/** A Chaos Bot: a person with a rifle, a grudge, and occasionally a vehicle. */
export class Bot implements Target {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly kind = "bot";
  readonly homeTeam: BotTeam;
  team: BotTeam;
  readonly metal = false;
  /** Turned on the player after friendly fire. Gore and maps treat this as a hostile. */
  betrayed = false;
  readonly headY = 1.45;
  readonly r = 0.42;
  h = 1.8;
  alive = true;
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;
  hp = 70;
  /** Corsairs keep 70 health. Allies carry 120 so three rifle hits can reach betrayal. */
  get maxHp(): number {
    return this.homeTeam === "resistance" ? 120 : 70;
  }
  kills = 0;
  deaths = 0;
  respawnIn = 0;
  vehicle: Vehicle | null = null;
  state: BotState = "roam";
  /** Set on mirrors of the host's bots: damage is reported to the host instead of applied. */
  puppet: ((dmg: number) => void) | null = null;
  private readonly mirror = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly view: HumanView;
  private tag: THREE.Sprite;
  private readonly rng: SeededRng;
  private readonly arm: BotArm;
  private target: Target | null = null;
  private wanted: Vehicle | null = null;
  private goal: P3 | null = null;
  private think = 0;
  private strafe = 1;
  private strafeFor = 0;
  private burst = 0;
  private cool = 0;
  private seen = false;
  private stuck = 0;
  private roadIndex = 0;
  private roadDir = 1;
  private crouch = false;
  private rideFor = 0;
  /** Seconds left of the last-warning aim at the player. */
  warnAim = 0;
  /** Seconds left of the first-hit "what the hell" stance. */
  warnPose = 0;
  lastKnown: P3 | null = null;
  huntLost = 0;
  private fire: P3 | null = null;
  private fireFor = 0;
  private readonly stage: Stage;
  private readonly combat: Combat;
  private readonly ev: BotEvents;
  private readonly road: Road;

  constructor(i: number, team: BotTeam, stage: Stage, combat: Combat, ev: BotEvents) {
    const crew = CREWS[team];
    this.id = `bot-${i}`;
    this.homeTeam = this.team = team;
    this.hp = this.maxHp;
    this.name = crew.names[i % crew.names.length]!;
    this.label = this.name;
    this.rng = new SeededRng(stage.world.seed ^ (i * 7919 + 13));
    this.stage = stage;
    this.combat = combat;
    this.ev = ev;
    this.road = stage.world.roads[0]!;
    this.arm = BOT_ARMS[i % BOT_ARMS.length]!;
    const m = stage.models;
    const look = m.human(team, crew.suit, crew.armor, team === "resistance" ? m.glow.human : m.glow.loot, { armed: true, pack: crew.pack });
    this.view = new HumanView(stage, look, true);
    this.tag = nameTag(this.name, crew.tag);
    this.view.rig.root.add(this.tag);
  }

  spawn(x: number, z: number): void {
    const y = this.stage.collision.groundAt(x, z, 1e4, 0);
    Object.assign(this, { x, y, z, vx: 0, vy: 0, vz: 0, hp: this.maxHp, alive: true, target: null, goal: null, state: "roam", vehicle: null, wanted: null, betrayed: false, warnAim: 0, warnPose: 0, lastKnown: null, huntLost: 0, corpse: 0 });
    this.team = this.homeTeam;
    this.retag(CREWS[this.homeTeam].tag, this.name);
    this.view.setBetrayedRim(false);
    this.view.rig.root.visible = true;
  }

  /** Face the player without firing: the last warning before a betrayal. */
  holdAim(seconds: number): void {
    this.warnAim = Math.max(this.warnAim, seconds);
  }

  turnHostile(): void {
    if (this.homeTeam !== "resistance") return;
    this.betrayed = true;
    this.team = "corsair";
    this.warnAim = 0;
    this.state = "fight";
    this.retag("#ff5a3c", `${this.name} · Betrayed`);
    this.view.setBetrayedRim(true);
  }

  standDown(): void {
    if (!this.betrayed) return;
    this.betrayed = false;
    this.team = this.homeTeam;
    this.target = null;
    this.lastKnown = null;
    this.huntLost = 0;
    this.retag(CREWS[this.homeTeam].tag, this.name);
    this.view.setBetrayedRim(false);
  }

  /** Flinch away from the shooter, face them, and take the warning or threat stance. */
  reactFriendly(kind: "hit" | "warn" | "threat", by: Target | null): void {
    const side = by ? Math.sign((by.x - this.x) * Math.cos(this.yaw) - (by.z - this.z) * Math.sin(this.yaw)) : 0;
    this.view.hit(side);
    if (by) {
      this.yaw = Math.atan2(-(by.x - this.x), -(by.z - this.z));
      this.target = by;
      this.seen = true;
    }
    if (kind === "warn") this.warnPose = 1.8;
    if (kind === "threat") {
      this.warnPose = 0;
      this.holdAim(GRUDGE.warnAimSec);
    }
  }

  private retag(color: string, text: string): void {
    disposeTag(this.tag);
    this.view.rig.root.remove(this.tag);
    this.tag = nameTag(text, color);
    this.view.rig.root.add(this.tag);
  }

  hit(dmg: number, by: Target | null, kind: DamageKind): void {
    if (!this.alive || kind === "emp") return;
    if (this.puppet) {
      this.view.hit();
      this.puppet(dmg);
      return;
    }
    this.hp -= dmg * (by?.kind === "player" || by?.kind === "vehicle" ? 1 : 0.6);
    const side = by ? Math.sign((by.x - this.x) * Math.cos(this.yaw) - (by.z - this.z) * Math.sin(this.yaw)) : 0;
    this.view.hit(side);
    if (by && (by.team !== this.team || this.betrayed || by.betrayed) && this.rng.chance(0.7)) {
      this.target = by;
      this.seen = true;
    }
    if (this.hp > 0) return;
    this.alive = false;
    this.deaths++;
    this.respawnIn = this.combat.rules.botRespawn;
    this.leave();
    this.corpse = 1.6;
    this.view.rig.root.visible = true;
    const dir = this.combat.shotDir;
    this.vx = dir.x * 5.2;
    this.vy = 2.2;
    this.vz = dir.z * 5.2;
    const hostile = this.team !== "resistance";
    if (hostile) {
      this.stage.fx.breakOrganic({ x: this.x, y: this.y + 1.05, z: this.z }, dir, true);
      this.ev.sound(this.stage.fx.gore ? "gore" : "hit", this, 0.75);
    } else this.ev.sound("hit", this, 0.55);
    this.ev.killed(this, by, kind);
  }

  follow(x: number, y: number, z: number, yaw: number, hp: number, betrayed = false): void {
    if (betrayed !== this.betrayed) {
      if (betrayed) this.turnHostile();
      else this.standDown();
    }
    if (hp <= 0) {
      if (this.alive) this.stage.fx.burst({ x: this.x, y: this.y + 1, z: this.z }, 5, [0x4f5a45, 0x25282a], 4);
      this.alive = this.view.rig.root.visible = false;
      return;
    }
    if (!this.alive || Math.hypot(x - this.x, z - this.z) > 20) Object.assign(this, { x, y, z, yaw });
    this.alive = this.view.rig.root.visible = true;
    this.hp = hp * this.maxHp;
    Object.assign(this.mirror, { x, y, z, yaw });
  }

  private mirrorStep(dt: number): void {
    const x = damp(this.x, this.mirror.x, 9, dt);
    const z = damp(this.z, this.mirror.z, 9, dt);
    this.vx = (x - this.x) / dt;
    this.vz = (z - this.z) / dt;
    this.x = x;
    this.z = z;
    this.y = damp(this.y, this.mirror.y, 9, dt);
    this.yaw = dampAngle(this.yaw, this.mirror.yaw, 9, dt);
  }

  leave(): void {
    if (this.vehicle) {
      this.vehicle.driver = null;
      this.vehicle.team = "neutral";
    }
    this.vehicle = null;
  }

  corpse = 0;

  step(dt: number, vehicles: readonly Vehicle[]): void {
    if (!this.alive) {
      if (this.corpse <= 0) {
        this.view.rig.root.visible = false;
        return;
      }
      this.corpse -= dt;
      this.vy -= 14 * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.z += this.vz * dt;
      const g = this.stage.collision.groundAt(this.x, this.z, this.y + 0.6, 0);
      if (this.y < g) {
        this.y = g;
        this.vy = 0;
        this.vx *= 0.6;
        this.vz *= 0.6;
      }
      this.pitch = Math.min(1.4, this.pitch + dt * 2.4);
      this.view.update(dt, { x: this.x, y: this.y, z: this.z, yaw: this.yaw, pitch: this.pitch, vx: this.vx, vz: this.vz, crouch: true, air: false, seated: false, idle: false });
      if (this.corpse <= 0) this.view.rig.root.visible = false;
      return;
    }
    if (this.puppet) this.mirrorStep(dt);
    else {
      this.think -= dt;
      this.cool -= dt;
      this.warnAim = Math.max(0, this.warnAim - dt);
      this.warnPose = Math.max(0, this.warnPose - dt);
      if (this.think <= 0) {
        this.think = 0.25 + this.rng.next() * 0.1;
        this.decide(vehicles);
      }
      if (this.vehicle) this.driveStep(dt);
      else this.walk(dt);
    }
    this.view.update(dt, {
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      pitch: this.pitch,
      vx: this.vx,
      vz: this.vz,
      crouch: this.crouch,
      air: false,
      seated: !!this.vehicle,
      idle: this.warnPose > 0 && this.warnAim <= 0 && !this.betrayed,
      warn: this.warnPose > 0 && !this.betrayed,
      threat: this.warnAim > 0 || this.betrayed,
    });
  }

  /** Runs from flames for a moment. */
  flee(from: P3, seconds: number): void {
    if (!this.alive || this.vehicle || this.puppet) return;
    this.fire = { x: from.x, y: from.y, z: from.z };
    this.fireFor = seconds;
  }

  private decide(vehicles: readonly Vehicle[]): void {
    let best: Target | null = null;
    let score = this.betrayed ? 240 : 75;
    const player = this.combat.targets.find((t) => t.kind === "player" && t.alive) ?? null;
    if (this.warnAim > 0 && player) {
      this.target = player;
      this.seen = this.stage.collision.lineOfSight(this.x, this.y + 1.6, this.z, player.x, player.y + player.h * 0.7, player.z);
      this.yaw = Math.atan2(-(player.x - this.x), -(player.z - this.z));
      this.state = "fight";
      return;
    }
    for (const t of this.combat.targets) {
      if (!t.alive || t.kind === "canister") continue;
      const prey = this.betrayed ? t.kind === "player" || t.kind === "remote" || this.combat.hostile(this.team, t) : this.combat.hostile(this.team, t);
      if (!prey) continue;
      const prefer = this.betrayed && t.kind === "player" ? 0.35 : t === this.target ? 0.7 : 1;
      const d = Math.hypot(t.x - this.x, t.z - this.z) * prefer;
      if (d >= score) continue;
      if (!this.stage.collision.lineOfSight(this.x, this.y + 1.6, this.z, t.x, t.y + t.h * 0.7, t.z)) continue;
      score = d;
      best = t;
    }
    this.seen = !!best;
    if (best) {
      this.target = best;
      this.lastKnown = { x: best.x, y: best.y, z: best.z };
      this.huntLost = 0;
    } else if (this.betrayed && player) {
      this.target = player;
      this.lastKnown ??= { x: player.x, y: player.y, z: player.z };
      this.huntLost += 0.3;
    } else if (this.target && (!this.target.alive || this.rng.chance(0.1))) this.target = null;
    if (this.vehicle) {
      this.state = "drive";
      if (!this.vehicle.alive || this.vehicle.hp < 80 || (this.rideFor -= 0.3) < 0) this.leave();
      return;
    }
    if (this.seen) this.state = this.hp < 35 ? "cover" : "fight";
    else if (this.betrayed) this.state = this.hp < 35 ? "cover" : "fight";
    else if (this.wanted) this.state = this.wanted.driver || !this.wanted.alive ? "roam" : "board";
    else this.state = "roam";
    if (this.state === "roam") {
      this.wanted = null;
      if (this.rng.chance(0.06)) this.wanted = vehicles.find((v) => v.alive && !v.driver && !v.remote && Math.hypot(v.x - this.x, v.z - this.z) < 60) ?? null;
    }
  }

  private walk(dt: number): void {
    const c = this.stage.collision;
    let dx = 0;
    let dz = 0;
    let speed = 4.6;
    this.crouch = false;
    const t = this.target;
    if (this.fire && (this.fireFor -= dt) > 0) {
      const ex = this.x - this.fire.x;
      const ez = this.z - this.fire.z;
      const d = Math.hypot(ex, ez);
      dx = d > 0.1 ? ex / d : Math.sin(this.yaw);
      dz = d > 0.1 ? ez / d : Math.cos(this.yaw);
      speed = 6.4;
      this.yaw = dampAngle(this.yaw, Math.atan2(-dx, -dz), 9, dt);
      this.pitch = damp(this.pitch, 0, 5, dt);
    } else if ((this.state === "fight" || this.state === "cover") && t) {
      const hunt = !this.seen && this.betrayed ? (this.lastKnown ?? t) : t;
      const flank = this.betrayed ? (this.seen ? 4.5 : 9) * this.strafe : 0;
      const ex = hunt.x - this.x + (-(hunt.z - this.z) / (Math.hypot(hunt.x - this.x, hunt.z - this.z) || 1)) * flank;
      const ez = hunt.z - this.z + ((hunt.x - this.x) / (Math.hypot(hunt.x - this.x, hunt.z - this.z) || 1)) * flank;
      const d = Math.hypot(ex, ez) || 1;
      this.strafeFor -= dt;
      if (this.strafeFor <= 0) {
        this.strafeFor = this.rng.range(0.7, 2.1);
        this.strafe = this.rng.chance(0.5) ? 1 : -1;
        this.crouch = this.rng.chance(0.2);
      }
            const close = this.state === "cover" ? -1 : clamp((d - this.arm.near) / 8, -1, 1);
      dx = (ex / d) * close - (ez / d) * this.strafe * 0.8;
      dz = (ez / d) * close + (ex / d) * this.strafe * 0.8;
      this.yaw = dampAngle(this.yaw, Math.atan2(-ex, -ez), 9, dt);
      this.pitch = damp(this.pitch, Math.atan2(t.y + t.h * 0.6 - this.y - 1.5, d), 9, dt);
      if (this.warnAim > 0) {
        this.yaw = dampAngle(this.yaw, Math.atan2(-(t.x - this.x), -(t.z - this.z)), 12, dt);
      } else if (this.seen) this.shoot(t, Math.hypot(t.x - this.x, t.z - this.z) || 1);
    } else {
      if (this.state === "board" && this.wanted) {
        this.goal = { x: this.wanted.x, y: 0, z: this.wanted.z };
        if (Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < 3) {
          this.board(this.wanted);
          return;
        }
      }
      if (!this.goal || Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < 5) this.goal = this.pickGoal();
      const ex = this.goal.x - this.x;
      const ez = this.goal.z - this.z;
      const d = Math.hypot(ex, ez) || 1;
      dx = ex / d;
      dz = ez / d;
      speed = 6;
      this.yaw = dampAngle(this.yaw, Math.atan2(-this.vx, -this.vz), 6, dt);
      this.pitch = damp(this.pitch, 0, 5, dt);
    }
    const l = Math.hypot(dx, dz);
    if (l > 0.05) {
      dx /= l;
      dz /= l;
      if (c.raycast(this.x, this.y + 0.8, this.z, dx, 0, dz, 2.6)) {
        const a = 1.15 * this.strafe;
        [dx, dz] = [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
      }
    }
    this.vx = damp(this.vx, dx * speed, 6, dt);
    this.vz = damp(this.vz, dz * speed, 6, dt);
    const ox = this.x;
    const oz = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    c.resolve(this, 0.4, 1.8);
    const moved = Math.hypot(this.x - ox, this.z - oz) / dt;
    this.stuck = moved < 1 && l > 0.1 ? this.stuck + dt : 0;
    if (this.stuck > 0.9) {
      this.stuck = 0;
      this.strafe = -this.strafe;
      this.goal = null;
      if (this.vy === 0) this.vy = 6;
    }
    this.vy -= 18 * dt;
    this.y += this.vy * dt;
    const g = Math.max(c.groundAt(this.x, this.z, this.y + 0.2, 0.7), c.inCave(this.x, this.y + 0.5, this.z) ? -99 : SEA_LEVEL - 1.2);
    if (this.y <= g + (this.vy <= 0 ? 0.4 : 0)) {
      this.y = g;
      this.vy = 0;
    }
  }

  private pickGoal(): P3 {
    // Bots drift toward the action: the player's surroundings, then any landmark.
    const me = this.combat.targets.find((t) => t.kind === "player");
    if (me && this.rng.chance(0.65)) {
      const a = this.rng.range(0, 6.28);
      const r = this.rng.range(12, 55);
      return { x: me.x + Math.cos(a) * r, y: 0, z: me.z + Math.sin(a) * r };
    }
    const l = this.rng.pick(this.stage.world.landmarks);
    return { x: l.x, y: 0, z: l.z };
  }

  private shoot(t: Target, d: number): void {
    if (this.cool > 0) return;
    if (Math.abs(wrapAngle(Math.atan2(-(t.x - this.x), -(t.z - this.z)) - this.yaw)) > 0.25) return;
    const w = WEAPONS[this.arm.weapon];
    if (d > w.range) return;
    const { weapon, burst, pause, every, damage, pellets, error } = this.arm;
    if (this.burst <= 0) {
      this.burst = typeof burst === "number" ? burst : this.rng.int(...burst);
      this.cool = typeof pause === "number" ? pause : this.rng.range(...pause);
      return;
    }
    this.burst--;
    this.cool = every;
    const m = { x: this.x - Math.sin(this.yaw) * 0.8 + Math.cos(this.yaw) * 0.12, y: this.y + 1.36, z: this.z - Math.cos(this.yaw) * 0.8 - Math.sin(this.yaw) * 0.12 };
    this.fireFrom(m, t, damage, pellets, error);
    this.ev.sound(`fire-${weapon}`, m, 0.7);
  }

  private fireFrom(m: P3, t: Target, dmg: number, pellets: number, err: number): void {
    const base = new THREE.Vector3(t.x - m.x, t.y + t.h * 0.6 - m.y, t.z - m.z).normalize();
    for (let i = 0; i < pellets; i++) {
      const d = base.clone();
      d.x += (Math.random() - 0.5) * err * 2;
      d.y += (Math.random() - 0.5) * err * 2;
      d.z += (Math.random() - 0.5) * err * 2;
      d.normalize();
      const h = this.combat.trace(m, d, 220, (o) => o === (this as Target) || o === this.vehicle || (o.team === this.team && !o.betrayed && !(this.betrayed && (o.kind === "player" || o.kind === "remote"))));
      this.combat.impactFx(h);
      this.combat.strike({ ...h, head: false }, dmg, this, this.arm.weapon);
      this.stage.fx.tracer(m, h, "human");
    }
    this.stage.fx.muzzle(m, base, 0.7);
    this.combat.noise(this, 60, this.team);
  }

  private board(v: Vehicle): void {
    this.vehicle = v;
    this.wanted = null;
    v.driver = this;
    v.team = this.team;
    this.rideFor = this.rng.range(25, 60);
    let best = 1e9;
    this.road.points.forEach((p, i) => {
      const d = Math.hypot(p.x - v.x, p.z - v.z);
      if (d < best) {
        best = d;
        this.roadIndex = i;
      }
    });
    this.roadDir = this.rng.chance(0.5) ? 1 : -1;
  }

  /** Follows the ring road and shoots at whatever it passes. */
  private driveStep(dt: number): void {
    const v = this.vehicle!;
    const n = this.road.points.length;
    const p = this.road.points[this.roadIndex]!;
    if (Math.hypot(p.x - v.x, p.z - v.z) < 16) this.roadIndex = (this.roadIndex + this.roadDir * 2 + n) % n;
    const want = Math.atan2(-(p.x - v.x), -(p.z - v.z));
    const off = wrapAngle(want - v.yaw);
    const t = this.target;
    const input: DriveInput = { throttle: Math.abs(off) > 1.1 ? 0.35 : 0.85, steer: clamp(-off * 2, -1, 1), handbrake: false, boost: Math.abs(off) < 0.12 && this.rng.chance(0.4), fire: false, aim: { x: -Math.sin(v.yaw), y: 0, z: -Math.cos(v.yaw) } };
    if (t && this.seen) {
      const d = new THREE.Vector3(t.x - v.x, t.y + t.h * 0.5 - v.y - 1.6, t.z - v.z).normalize();
      input.aim = d;
      input.fire = this.rng.chance(0.5);
    }
    if (v.speed < 1.2) this.stuck += dt;
    else this.stuck = 0;
    if (this.stuck > 2.5) {
      this.stuck = 0;
      this.leave();
      return;
    }
    v.step(dt, input);
    if (!v.alive) {
      this.leave();
      return;
    }
    const s = v.seat(new THREE.Vector3());
    this.x = s.x;
    this.z = s.z;
    this.y = s.y - 1.15;
    this.vx = v.vx;
    this.vz = v.vz;
    this.yaw = v.yaw;
  }

  dispose(): void {
    this.leave();
    disposeTag(this.tag);
    this.view.dispose();
  }
}
