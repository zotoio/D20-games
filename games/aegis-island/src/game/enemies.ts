import * as THREE from "three";
import { clamp, clamp01, damp, dampAngle, lerp, wrapAngle } from "@demos/core";
import { poseLeg, type Rig } from "../render/models.ts";
import type { Stage } from "../render/stage.ts";
import { SEA_LEVEL, type EnemyKind } from "../world/types.ts";
import type { Combat, P3, Target } from "./combat.ts";
import type { DamageKind, Team } from "./defs.ts";

export type AiState = "patrol" | "suspicious" | "search" | "chase" | "combat" | "windup" | "strike" | "recover" | "stunned";
export const AI_STATES: readonly AiState[] = ["patrol", "suspicious", "search", "chase", "combat", "windup", "strike", "recover", "stunned"];
export const ENEMY_KINDS: readonly EnemyKind[] = ["drone", "mech", "stalker"];

interface KindDef {
  hp: number;
  r: number;
  h: number;
  head: number | null;
  speed: number;
  run: number;
  sight: number;
  /** Half angle of the vision cone. */
  cone: number;
  hearing: number;
  /** Distance it tries to fight from. */
  band: readonly [number, number];
  windup: number;
  recover: readonly [number, number];
  turn: number;
  shards: number;
}

export const KINDS: Record<EnemyKind, KindDef> = {
  drone: { hp: 58, r: 0.72, h: 0.9, head: null, speed: 4.5, run: 9.5, sight: 62, cone: 1.05, hearing: 1, band: [12, 26], windup: 0.42, recover: [0.9, 1.7], turn: 5, shards: 0.12 },
  mech: { hp: 430, r: 0.95, h: 3.7, head: 2.95, speed: 1.9, run: 3.6, sight: 72, cone: 0.95, hearing: 0.8, band: [14, 34], windup: 0.95, recover: [1.3, 2.1], turn: 1.7, shards: 1 },
  stalker: { hp: 110, r: 0.62, h: 1.35, head: null, speed: 3.4, run: 10.5, sight: 44, cone: 1.35, hearing: 1.7, band: [5, 9], windup: 0.45, recover: [0.8, 1.4], turn: 7, shards: 0.25 },
};

export interface EnemyEvents {
  sound(name: string, p: P3, gain?: number): void;
  killed(e: Enemy, by: Target | null, kind: DamageKind): void;
  spotted(e: Enemy, t: Target): void;
  bolt(o: P3, e: P3): void;
}

/** Limits how many machines may attack one target at the same moment, so crowds stay readable. */
export class AttackTokens {
  private readonly held = new Map<Enemy, string>();
  limit = 3;

  request(e: Enemy, targetId: string): boolean {
    let n = 0;
    for (const [k, v] of this.held) {
      if (!k.alive) this.held.delete(k);
      else if (v === targetId && k !== e) n++;
    }
    if (n >= this.limit) return false;
    this.held.set(e, targetId);
    return true;
  }

  release(e: Enemy): void {
    this.held.delete(e);
  }
}

type StateFn = (e: Enemy, dt: number) => void;

/** One AEGIS machine: senses, memory, a small state table, kind-specific locomotion and attacks. */
export class Enemy implements Target {
  readonly id: string;
  readonly kind = "enemy";
  readonly type: EnemyKind;
  readonly def: KindDef;
  readonly rig: Rig;
  readonly garrison: string | null;
  readonly slot: number;
  team = "aegis" as const;
  readonly metal = true;
  readonly headY: number | null;
  readonly r: number;
  readonly h: number;
  alive = true;
  x: number;
  y: number;
  z: number;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw: number;
  hp: number;
  readonly maxHp: number;
  state: AiState = "patrol";
  stateTime = 0;
  target: Target | null = null;
  awareness = 0;
  /** Where the target was last seen or heard. */
  memory: P3 | null = null;
  sinceSeen = 99;
  visible = false;
  seed: number;
  /** Pursuit squads are born hunting. */
  hunter = false;
  /** Set on mirrors of another player's machine: damage is reported to its owner instead of applied. */
  puppet: ((dmg: number) => void) | null = null;
  private readonly mirror = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly home: P3;
  private readonly homeRadius: number;
  private goal: { x: number; z: number } | null = null;
  private senseClock: number;
  private orbit = 1;
  private burst = 0;
  private burstClock = 0;
  private recoverFor = 1;
  private leap = 0;
  private flash = 0;
  private stuck = 0;
  private stride = 0;
  private aimPitch = 0;
  private stunLeft = 0;
  private plates = 2;
  private smoke = 0;
  private altitude = 3;
  private wander = 0;
  private lockPoint: P3 = { x: 0, y: 0, z: 0 };
  private readonly stage: Stage;
  private readonly combat: Combat;
  private readonly tokens: AttackTokens;
  private readonly ev: EnemyEvents;

  constructor(o: { id: string; type: EnemyKind; x: number; y: number; z: number; radius: number; garrison: string | null; slot: number }, stage: Stage, combat: Combat, tokens: AttackTokens, ev: EnemyEvents) {
    this.id = o.id;
    this.type = o.type;
    this.def = KINDS[o.type];
    this.garrison = o.garrison;
    this.slot = o.slot;
    this.r = this.def.r;
    this.h = this.def.h;
    this.headY = this.def.head;
    this.hp = this.maxHp = this.def.hp * combat.rules.enemyHealth;
    this.home = { x: o.x, y: o.y, z: o.z };
    this.homeRadius = o.radius;
    this.seed = o.slot * 7.31 + o.x * 0.17 + o.z * 0.11;
    this.senseClock = (this.seed * 0.37) % 0.18;
    this.stage = stage;
    this.combat = combat;
    this.tokens = tokens;
    this.ev = ev;
    const a = this.seed * 2.4;
    this.x = o.x + Math.cos(a) * o.radius * 0.55;
    this.z = o.z + Math.sin(a) * o.radius * 0.55;
    this.y = o.y;
    this.stage.collision.resolve(this, this.r, this.h);
    this.y = this.stage.collision.groundAt(this.x, this.z, o.y + 1.5, 1.5) + (this.type === "drone" ? 3 : 0);
    this.yaw = a;
    this.rig = stage.models.enemy(o.type);
    stage.scene.add(this.rig.root);
    this.animate(0.016);
  }

  // ---- Damage ------------------------------------------------------------

  hit(dmg: number, by: Target | null, kind: DamageKind, at: P3): void {
    if (!this.alive) return;
    if (this.puppet) {
      this.flash = 0.07;
      this.puppet(dmg);
      return;
    }
    if (kind === "emp") {
      this.stunLeft = 5;
      this.enter("stunned");
    }
    this.hp -= dmg * (this.state === "stunned" ? 1.35 : 1);
    this.flash = 0.07;
    if (by && by.team !== "aegis") {
      this.awareness = 1;
      this.memory = { x: by.x, y: by.y, z: by.z };
      if (!this.target || !this.target.alive) this.target = by;
      if (this.state === "patrol" || this.state === "suspicious" || this.state === "search") this.enter("chase");
    }
    const armour = this.type === "mech" ? this.hp / this.maxHp : 1;
    if (this.type === "mech" && armour < this.plates / 3 && this.plates > 0) {
      this.plates--;
      this.stage.fx.burst({ x: this.x, y: this.y + 2.4, z: this.z }, 6, [0xd9d4c6, 0x9c2f1c], 5);
      this.stage.fx.impact(at, { x: 0, y: 1, z: 0 }, "metal", 3);
      this.ev.sound("plate", this);
      if (this.state === "windup") this.enter("recover");
    }
    if (this.hp <= 0) this.die(by, kind);
  }

  private die(by: Target | null, kind: DamageKind): void {
    this.alive = false;
    this.tokens.release(this);
    const p = { x: this.x, y: this.y + this.h * 0.5, z: this.z };
    this.stage.fx.burst(p, this.type === "mech" ? 22 : 11, [0xd9d4c6, 0x23272a, 0x9c2f1c, 0x4a5256], this.type === "mech" ? 8 : 6);
    this.rig.root.removeFromParent();
    this.ev.killed(this, by, kind);
    // Machines burst when they fail. The wreck only threatens what is standing right beside it.
    this.combat.explode(p, this.type === "mech" ? 5 : 2.8, this.type === "mech" ? 45 : 16, by, "wreck");
  }

  /** Latest network state for a mirror. */
  follow(x: number, y: number, z: number, yaw: number, hp: number, state: AiState): void {
    const far = Math.hypot(x - this.x, z - this.z) > 14;
    Object.assign(this.mirror, { x, y, z, yaw });
    this.hp = hp * this.maxHp;
    this.state = state;
    if (far) Object.assign(this, { x, y, z, yaw });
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
    this.animate(dt);
  }

  /** Visual death of a mirror. The owner resolves the blast. */
  burstOnly(): void {
    this.stage.fx.burst({ x: this.x, y: this.y + this.h * 0.5, z: this.z }, 12, [0xd9d4c6, 0x23272a, 0x9c2f1c], 7);
    this.remove();
  }

  remove(): void {
    this.alive = false;
    this.tokens.release(this);
    this.rig.root.removeFromParent();
  }

  // ---- Brain -------------------------------------------------------------

  enter(s: AiState): void {
    if (this.state === s) return;
    if (s !== "windup" && s !== "strike") this.tokens.release(this);
    this.state = s;
    this.stateTime = 0;
    this.goal = null;
  }

  private sense(dt: number, alert: number): void {
    const d = this.def;
    const sight = d.sight * (1 + alert * 0.09) * (this.stage.sky.night > 0.5 ? 0.8 : 1) * this.combat.rules.enemySight * this.combat.sight;
    let best: Target | null = null;
    let bestScore = 0;
    for (const t of this.combat.targets) {
      if (!t.alive || t.team === "aegis" || t.team === "neutral" || t.kind === "canister") continue;
      const dx = t.x - this.x;
      const dz = t.z - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist > sight) continue;
      const off = Math.abs(wrapAngle(Math.atan2(-dx, -dz) - this.yaw));
      const near = dist < 7;
      if (!near && off > (this.state === "combat" || this.state === "chase" ? 2 : d.cone)) continue;
      const eye = this.y + this.h * 0.8;
      if (!this.stage.collision.lineOfSight(this.x, eye, this.z, t.x, t.y + t.h * 0.75, t.z)) continue;
      const low = t.h < 1.5 ? 0.45 : 1;
      const score = (near ? 3 : 1.1 - dist / sight) * low * (t === this.target ? 1.6 : 1);
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    this.visible = !!best;
    if (best) {
      this.awareness = Math.min(1, this.awareness + dt * (0.55 + bestScore * 2.6) * (1 + alert * 0.12));
      this.memory = { x: best.x, y: best.y, z: best.z };
      this.sinceSeen = 0;
      if (this.awareness >= 1) {
        if (!this.target) this.ev.spotted(this, best);
        this.target = best;
      }
    } else {
      this.sinceSeen += dt;
      this.awareness = Math.max(this.target ? 0.5 : 0, this.awareness - dt * 0.16);
    }
    for (const n of this.combat.noises) {
      if (n.team === "aegis") continue;
      const dist = Math.hypot(n.x - this.x, n.z - this.z);
      if (dist > n.r * this.def.hearing * this.combat.rules.enemyHearing) continue;
      if (this.sinceSeen > 0.5) this.memory = { x: n.x + Math.sin(this.seed + this.stateTime) * dist * 0.12, y: this.y, z: n.z + Math.cos(this.seed + this.stateTime) * dist * 0.12 };
      this.awareness = Math.max(this.awareness, dist < n.r * 0.35 ? 0.85 : 0.6);
    }
  }

  step(dt: number, alert: number): void {
    if (!this.alive) return;
    this.stateTime += dt;
    this.flash -= dt;
    if (this.puppet) {
      this.mirrorStep(dt);
      return;
    }
    this.senseClock -= dt;
    if (this.senseClock <= 0) {
      const elapsed = 0.16 - this.senseClock;
      this.senseClock = 0.16;
      if (this.state !== "stunned") this.sense(elapsed, alert);
    }
    if (this.target && !this.target.alive) {
      this.target = null;
      this.awareness = 0.6;
      if (this.state !== "stunned") this.enter("search");
    }
    BRAIN[this.state](this, dt);
    this.integrate(dt);
    this.animate(dt);
  }

  dist(p: P3): number {
    return Math.hypot(p.x - this.x, p.z - this.z);
  }

  face(x: number, z: number, dt: number, rate = this.def.turn): void {
    this.yaw = dampAngle(this.yaw, Math.atan2(-(x - this.x), -(z - this.z)), rate, dt);
  }

  /** Steers toward a point, sliding around whatever is in the way. */
  drive(x: number, z: number, pace: number, dt: number, turn = true): void {
    const speed = pace * this.combat.rules.enemySpeed;
    let dx = x - this.x;
    let dz = z - this.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.6) {
      this.brake(dt);
      return;
    }
    dx /= l;
    dz /= l;
    const c = this.stage.collision;
    const y = this.y + (this.type === "drone" ? 0.3 : 0.9);
    const probe = Math.min(l, 2.6 + speed * 0.35);
    const free = (a: number) => {
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      return c.raycast(this.x, y, this.z, dx * ca - dz * sa, 0, dx * sa + dz * ca, probe)?.t ?? probe;
    };
    if (free(0) < probe * 0.95) {
      let best = -1;
      let pick = 0;
      for (const a of [0.55, 1.1, 1.7]) {
        for (const s of [this.orbit, -this.orbit]) {
          const f = free(a * s) - a * 0.4;
          if (f > best) {
            best = f;
            pick = a * s;
          }
        }
        if (best > probe * 0.7) break;
      }
      const ca = Math.cos(pick);
      const sa = Math.sin(pick);
      [dx, dz] = [dx * ca - dz * sa, dx * sa + dz * ca];
    }
    // Walkers refuse deep water and molten ground.
    if (this.type !== "drone") {
      const g = c.groundAt(this.x + dx * 2.5, this.z + dz * 2.5, this.y + 0.5, 1.2);
      if ((g < SEA_LEVEL - 0.8 && !c.inCave(this.x, this.y + 0.5, this.z)) || g < this.y - 5) {
        this.brake(dt);
        this.goal = null;
        return;
      }
    }
    const k = 1 - Math.exp(-dt * (this.type === "mech" ? 3 : 5));
    this.vx += (dx * speed - this.vx) * k;
    this.vz += (dz * speed - this.vz) * k;
    if (turn) this.face(this.x + dx, this.z + dz, dt);
    this.stuck = Math.hypot(this.vx, this.vz) < speed * 0.2 ? this.stuck + dt : 0;
    if (this.stuck > 0.8) {
      this.orbit = -this.orbit;
      this.stuck = 0;
      this.goal = null;
    }
  }

  brake(dt: number): void {
    this.vx = damp(this.vx, 0, 6, dt);
    this.vz = damp(this.vz, 0, 6, dt);
  }

  patrol(dt: number): void {
    if (!this.goal) {
      this.wander++;
      const a = this.seed + this.wander * 2.1;
      const r = this.homeRadius * (0.35 + 0.6 * Math.abs(Math.sin(this.seed + this.wander * 1.7)));
      this.goal = { x: this.home.x + Math.cos(a) * r, z: this.home.z + Math.sin(a) * r };
      this.stateTime = 0;
    }
    const d = Math.hypot(this.goal.x - this.x, this.goal.z - this.z);
    if (d < 2.4 || this.stateTime > 16) {
      this.brake(dt);
      this.yaw += Math.sin(this.stateTime * 1.1 + this.seed) * dt * 0.5;
      if (this.stateTime > 4) this.goal = null;
      return;
    }
    this.drive(this.goal.x, this.goal.z, this.def.speed, dt);
  }

  search(dt: number): void {
    if (!this.memory) {
      this.enter("patrol");
      return;
    }
    if (!this.goal) {
      this.wander++;
      const a = this.seed + this.wander * 2.4;
      this.goal = { x: this.memory.x + Math.cos(a) * 9, z: this.memory.z + Math.sin(a) * 9 };
    }
    this.drive(this.goal.x, this.goal.z, lerp(this.def.speed, this.def.run, 0.45), dt);
    // drive() drops the goal when the way there is blocked.
    if (this.goal && Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < 2) this.goal = null;
  }

  /** Movement while fighting: hold the preferred band, circle, and keep a clear line. */
  fight(dt: number): void {
    const t = this.target;
    if (!t) return;
    const d = this.dist(t);
    const [near, far] = this.def.band;
    const ux = (t.x - this.x) / (d || 1);
    const uz = (t.z - this.z) / (d || 1);
    if (this.stateTime > 3.2 + (this.seed % 2)) {
      this.orbit = -this.orbit;
      this.stateTime = 0;
    }
    let mx = -uz * this.orbit;
    let mz = ux * this.orbit;
    if (d > far || !this.visible) {
      mx = mx * 0.35 + ux;
      mz = mz * 0.35 + uz;
    } else if (d < near) {
      mx = mx * 0.6 - ux;
      mz = mz * 0.6 - uz;
    }
    const speed = this.type === "mech" ? this.def.speed : this.def.run * (d > far ? 0.95 : 0.55);
    this.drive(this.x + mx * 6, this.z + mz * 6, speed, dt, false);
    this.face(t.x, t.z, dt);
  }

  ready(): boolean {
    const t = this.target;
    if (!t || !this.visible) return false;
    const d = this.dist(t);
    if (d > (this.type === "stalker" ? 11 : this.def.band[1] * 1.5)) return false;
    const off = Math.abs(wrapAngle(Math.atan2(-(t.x - this.x), -(t.z - this.z)) - this.yaw));
    return off < 0.35 && this.tokens.request(this, t.id);
  }

  beginRecover(): void {
    const [a, b] = this.def.recover;
    this.recoverFor = lerp(a, b, (Math.sin(this.seed + this.wander++ * 3.3) + 1) / 2);
    this.enter("recover");
  }

  get recoverTime(): number {
    return this.recoverFor;
  }

  windup(dt: number): void {
    const t = this.target;
    if (!t) return;
    this.face(t.x, t.z, dt, this.def.turn * 1.3);
    // The aim point trails the target, so strafing during the tell makes the shots miss.
    const lead = this.stateTime < 0.05 ? 1 : 1 - Math.exp(-dt * 7);
    this.lockPoint.x += (t.x + t.vx * 0.18 - this.lockPoint.x) * lead;
    this.lockPoint.y += (t.y + t.h * 0.62 - this.lockPoint.y) * lead;
    this.lockPoint.z += (t.z + t.vz * 0.18 - this.lockPoint.z) * lead;
    if (this.type === "stalker") this.brake(dt);
    else this.fight(dt);
    if (this.type === "mech") {
      const m = this.muzzle();
      this.stage.fx.beam(m, this.lockPoint, 0xff3a1e, 0.025, 0.05);
    }
    if (this.stateTime >= this.def.windup) {
      this.burst = this.type === "mech" ? 9 : this.type === "drone" ? 3 : 1;
      this.burstClock = 0;
      this.leap = 0;
      this.enter("strike");
      if (this.type === "stalker") this.pounce();
    }
  }

  private pounce(): void {
    const t = this.target!;
    const d = Math.max(1, this.dist(t));
    const v = clamp(d * 1.9, 9, 17) * lerp(1, this.combat.rules.enemySpeed, 0.5);
    this.vx = ((t.x + t.vx * 0.3 - this.x) / d) * v;
    this.vz = ((t.z + t.vz * 0.3 - this.z) / d) * v;
    this.vy = 4.4;
    this.leap = 0.75;
    this.ev.sound("pounce", this);
  }

  strike(dt: number): void {
    const t = this.target;
    if (this.type === "stalker") {
      this.leap -= dt;
      if (t && this.leap > 0 && this.dist(t) < 1.9 + t.r * 0.5 && Math.abs(t.y - this.y) < 2.4) {
        t.hit(24 * this.combat.rules.enemyDamage, this, "melee", { x: t.x, y: t.y + 1, z: t.z });
        this.stage.fx.impact({ x: t.x, y: t.y + 1.1, z: t.z }, { x: 0, y: 1, z: 0 }, "metal", 1);
        this.ev.sound("slash", this);
        this.vx *= -0.35;
        this.vz *= -0.35;
        this.beginRecover();
      } else if (this.leap <= 0) this.beginRecover();
      return;
    }
    if (t) this.face(t.x, t.z, dt);
    this.fight(dt);
    this.burstClock -= dt;
    if (this.burstClock > 0) return;
    if (this.burst-- <= 0) {
      this.beginRecover();
      return;
    }
    this.burstClock = this.type === "mech" ? 0.085 : 0.13;
    const aim = this.combat.rules.enemyAim;
    if (t) {
      const k = clamp01(0.24 * aim);
      this.lockPoint.x += (t.x - this.lockPoint.x) * k;
      this.lockPoint.y += (t.y + t.h * 0.6 - this.lockPoint.y) * k;
      this.lockPoint.z += (t.z - this.lockPoint.z) * k;
    }
    const m = this.muzzle();
    const err = (this.type === "mech" ? 0.03 : 0.022) / aim;
    const d = new THREE.Vector3(this.lockPoint.x - m.x, this.lockPoint.y - m.y, this.lockPoint.z - m.z).normalize();
    d.x += (Math.random() - 0.5) * err * 2;
    d.y += (Math.random() - 0.5) * err;
    d.z += (Math.random() - 0.5) * err * 2;
    d.normalize();
    const speed = this.type === "mech" ? 78 : 46;
    this.combat.launch({ x: m.x, y: m.y, z: m.z, vx: d.x * speed, vy: d.y * speed, vz: d.z * speed, gravity: 0, size: this.type === "mech" ? 0.13 : 0.15, color: 0xff4b2b, dmg: (this.type === "mech" ? 8 : 7) * this.combat.rules.enemyDamage, splash: 0, by: this, team: "aegis", kind: "plasma" });
    this.stage.fx.muzzle(m, d, this.type === "mech" ? 1.1 : 0.7, 0xff5a36);
    this.ev.sound(`fire-${this.type}`, m);
    this.ev.bolt(m, { x: m.x + d.x * 60, y: m.y + d.y * 60, z: m.z + d.z * 60 });
  }

  muzzle(): THREE.Vector3 {
    const j = this.rig.joints;
    const v = new THREE.Vector3();
    this.rig.root.updateMatrixWorld();
    return this.type === "mech" ? j.armR!.localToWorld(v.set(0.08, -0.26, -1.6)) : j.body!.localToWorld(v.set(0, -0.25, -0.75));
  }

  get stunned(): number {
    return this.stunLeft;
  }

  tickStun(dt: number): void {
    this.stunLeft -= dt;
    this.brake(dt);
    if (Math.random() < dt * 14) this.stage.fx.particle({ x: this.x + (Math.random() - 0.5) * this.r, y: this.y + Math.random() * this.h, z: this.z + (Math.random() - 0.5) * this.r, vy: 2, vx: (Math.random() - 0.5) * 5, vz: (Math.random() - 0.5) * 5, life: 0.3, s0: 0.05, s1: 0.02, color: ARC, add: 1, cell: 2, gravity: 6 });
  }

  // ---- Body --------------------------------------------------------------

  private integrate(dt: number): void {
    const c = this.stage.collision;
    const ox = this.x;
    const oz = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    if (this.type === "drone") {
      const g = Math.max(c.groundAt(this.x, this.z, this.y + 0.5, 2), c.inCave(this.x, this.y, this.z) ? -99 : SEA_LEVEL);
      const t = this.target;
      const want = this.state === "stunned" ? g + 0.35 : g + (this.state === "patrol" ? 3 : clamp(2.6 + Math.sin(this.seed + this.wander) * 1.6 + (t && this.dist(t) > 20 ? 1.5 : 0), 2, 6));
      this.altitude = damp(this.altitude, want, this.state === "stunned" ? 3 : 1.6, dt);
      this.vy = (this.altitude - this.y) * 3;
      this.y += this.vy * dt + Math.sin(this.stateTime * 2.3 + this.seed) * 0.006;
      const up = c.raycast(this.x, this.y, this.z, 0, 1, 0, 1.3);
      if (up) this.y -= 1.3 - up.t;
      this.y = Math.max(this.y, g + 0.3);
    } else {
      this.vy -= 18 * dt;
      this.y += this.vy * dt;
      const g = c.groundAt(this.x, this.z, this.y + 0.2, this.type === "mech" ? 0.7 : 1);
      if (this.y <= g + (this.vy <= 0 && this.leap <= 0 ? 0.5 : 0)) {
        this.y = this.leap > 0 ? g : damp(this.y, g, 18, dt);
        if (this.y < g) this.y = g;
        this.vy = 0;
      }
    }
    if (c.resolve(this, this.r, this.h, this.type === "mech" ? 0.7 : 0.9) > 0) {
      this.vx = lerp(this.vx, (this.x - ox) / dt, 0.7);
      this.vz = lerp(this.vz, (this.z - oz) / dt, 0.7);
    }
    // Machines keep a little space between each other.
    for (const o of this.combat.targets) {
      if (o === this || o.kind !== "enemy" || !o.alive) continue;
      const dx = this.x - o.x;
      const dz = this.z - o.z;
      const d = Math.hypot(dx, dz);
      const min = this.r + o.r + 0.5;
      if (d > 0.01 && d < min && Math.abs(o.y - this.y) < 2.5) {
        this.x += (dx / d) * (min - d) * 0.2;
        this.z += (dz / d) * (min - d) * 0.2;
      }
    }
    if (this.hp < this.maxHp * 0.45) {
      this.smoke -= dt;
      if (this.smoke <= 0) {
        this.smoke = 0.12;
        this.stage.fx.particle({ x: this.x, y: this.y + this.h * 0.7, z: this.z, vy: 1.4, life: 1.2, s0: 0.2, s1: 0.9, color: SOOT, add: 0, alpha: 0.5, cell: 1 });
      }
    }
  }

  private animate(dt: number): void {
    const { root, joints: j, eyes, skin } = this.rig;
    const t = this.stateTime;
    root.position.set(this.x, this.y, this.z);
    root.rotation.y = this.yaw;
    const m = this.stage.models;
    const eye = this.state === "windup" || this.state === "strike" ? m.glow.hot : this.state === "patrol" ? m.glow.calm : this.state === "stunned" ? m.glow.off : m.glow.aegis;
    for (const e of eyes) e.material = eye;
    const mat = this.flash > 0 ? m.flash : m.hard;
    for (const s of skin) s.material = mat;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const fwd = -(this.vx * sin + this.vz * cos);
    const side = this.vx * cos - this.vz * sin;
    const aim = this.target ?? null;
    const ty = aim ? Math.atan2(aim.y + aim.h * 0.6 - (this.y + this.h * 0.7), Math.max(1, this.dist(aim))) : 0;
    this.aimPitch = damp(this.aimPitch, clamp(ty, -0.7, 0.8), 8, dt);
    if (this.type === "drone") {
      const b = j.body!;
      b.rotation.x = damp(b.rotation.x, clamp(-fwd * 0.045, -0.4, 0.4) + this.aimPitch * 0.6, 7, dt);
      b.rotation.z = damp(b.rotation.z, clamp(-side * 0.055, -0.5, 0.5) + (this.state === "stunned" ? Math.sin(t * 20) * 0.2 : 0), 7, dt);
      const spin = this.state === "stunned" ? 5 : 42;
      for (let i = 0; i < 4; i++) j[`rotor${i}`]!.rotation.y += dt * spin * (i % 2 ? 1 : -1);
    } else if (this.type === "mech") {
      this.stride += (Math.abs(fwd) + Math.abs(side) * 0.7) * dt * 0.62;
      const moving = clamp01(Math.hypot(fwd, side) / 1.2);
      const dir = fwd < -0.2 ? -1 : 1;
      const slump = this.state === "stunned" ? 0.35 : 0;
      j.hips!.position.y = 1.75 - 0.1 - slump - Math.abs(Math.sin(this.stride * Math.PI)) * 0.07 * moving;
      j.hips!.rotation.z = Math.sin(this.stride * Math.PI) * 0.045 * moving;
      for (const [n, ph] of [["L", 0], ["R", 1]] as const) {
        const c = (this.stride + ph) * Math.PI;
        const z = -Math.sin(c) * 0.62 * moving * dir;
        const lift = Math.max(0, Math.cos(c)) * 0.42 * moving;
        poseLeg(j[`hip${n}`]!, j[`knee${n}`]!, 0.86, 0.92, -(j.hips!.position.y - 0.05) + lift, z, -1);
        const step = Math.floor(this.stride + ph);
        const key = `step${n}`;
        if (root.userData[key] !== step && step % 2 === 0 && moving > 0.5) this.ev.sound("stomp", this, 0.8);
        root.userData[key] = step;
      }
      j.torso!.rotation.x = damp(j.torso!.rotation.x, slump * 0.8 - this.aimPitch * 0.4, 6, dt);
      j.head!.rotation.y = this.state === "patrol" ? Math.sin(t * 0.7 + this.seed) * 0.6 : damp(j.head!.rotation.y, 0, 6, dt);
      const raise = this.state === "stunned" ? 0.5 : 0;
      j.armR!.rotation.x = damp(j.armR!.rotation.x, this.aimPitch * 0.7 - raise + (this.state === "strike" ? Math.random() * 0.03 : 0), 9, dt);
      j.armL!.rotation.x = damp(j.armL!.rotation.x, Math.sin(this.stride * Math.PI) * 0.25 * moving, 6, dt);
    } else {
      this.stride += Math.hypot(fwd, side) * dt * 0.52;
      const moving = clamp01(Math.hypot(fwd, side) / 1.5);
      const crouch = this.state === "windup" ? 0.34 : this.leap > 0 ? -0.05 : this.state === "stunned" ? 0.4 : 0;
      const b = j.body!;
      const gallop = clamp01((Math.abs(fwd) - 4) / 5);
      b.position.y = damp(b.position.y, 0.98 - crouch + Math.sin(this.stride * Math.PI * 2) * 0.06 * moving, 14, dt);
      b.rotation.x = damp(b.rotation.x, this.leap > 0 ? clamp(this.vy * 0.06, -0.4, 0.4) : Math.sin(this.stride * Math.PI * 2) * 0.09 * gallop + (this.state === "windup" ? -0.12 : 0), 12, dt);
      b.rotation.z = damp(b.rotation.z, clamp(-side * 0.05, -0.3, 0.3), 8, dt);
      j.head!.rotation.y = this.state === "patrol" ? Math.sin(t * 1.3 + this.seed) * 0.7 : 0;
      for (let i = 0; i < 4; i++) {
        const front = i < 2;
        // Trot pairs diagonals; at speed the fronts and backs gather into a bound.
        const trot = i === 0 || i === 3 ? 0 : 1;
        const ph = lerp(trot, front ? 0 : 1, gallop) + (gallop > 0.5 ? (i % 2) * 0.12 : 0);
        const c = (this.stride * 2 + ph) * Math.PI;
        const z = -Math.sin(c) * lerp(0.26, 0.42, gallop) * moving + (this.leap > 0 ? (front ? -0.5 : 0.5) : 0);
        const lift = Math.max(0, Math.cos(c)) * 0.24 * moving + (this.leap > 0 ? 0.25 : 0);
        poseLeg(j[`hip${i}`]!, j[`knee${i}`]!, 0.55, 0.56, -(b.position.y - 0.02) + lift, z, front ? -1 : 1);
      }
    }
  }
}

const ARC = new THREE.Color(0x9fe8ff).multiplyScalar(6);
const SOOT = new THREE.Color(0.05, 0.045, 0.045);

/** The whole behaviour, one small function per state. */
const BRAIN: Record<AiState, StateFn> = {
  patrol(e, dt) {
    if (e.target) e.enter(e.visible ? "combat" : "chase");
    else if (e.awareness > 0.35) e.enter("suspicious");
    else e.patrol(dt);
  },
  suspicious(e, dt) {
    if (e.target) {
      e.enter(e.visible ? "combat" : "chase");
      return;
    }
    if (e.memory) {
      e.face(e.memory.x, e.memory.z, dt);
      if (e.stateTime > 1.1 && e.dist(e.memory) > 5) e.drive(e.memory.x, e.memory.z, e.def.speed * 1.3, dt);
      else e.brake(dt);
      if (e.dist(e.memory) < 6 && e.stateTime > 2) e.enter("search");
    }
    if (e.awareness < 0.2 || e.stateTime > 14) e.enter(e.memory ? "search" : "patrol");
  },
  search(e, dt) {
    if (e.target && e.visible) {
      e.enter("combat");
      return;
    }
    e.search(dt);
    if (e.stateTime > (e.hunter ? 30 : 11)) {
      e.target = null;
      e.awareness = 0;
      e.memory = null;
      e.enter("patrol");
    }
  },
  chase(e, dt) {
    if (e.visible && e.target && e.dist(e.target) < e.def.band[1] * 1.35) {
      e.enter("combat");
      return;
    }
    if (e.hunter && e.target && e.sinceSeen > 2) e.memory = { x: e.target.x, y: e.target.y, z: e.target.z };
    if (!e.memory) {
      e.enter("search");
      return;
    }
    e.drive(e.memory.x, e.memory.z, e.def.run, dt);
    if (e.dist(e.memory) < 3.5 && !e.visible) e.enter("search");
    if (e.stateTime > 22 && !e.hunter) e.enter("search");
  },
  combat(e, dt) {
    if (!e.target) {
      e.enter("search");
      return;
    }
    if (e.sinceSeen > 1.6 || e.dist(e.target) > e.def.band[1] * 1.8) {
      e.enter("chase");
      return;
    }
    if (e.type === "stalker" && e.dist(e.target) > 7.5) e.drive(e.target.x, e.target.z, e.def.run, dt);
    else e.fight(dt);
    if (e.ready()) {
      e.enter("windup");
      e.windup(0);
    }
  },
  windup(e, dt) {
    if (!e.target) e.enter("search");
    else e.windup(dt);
  },
  strike(e, dt) {
    e.strike(dt);
  },
  recover(e, dt) {
    if (e.target) e.fight(dt);
    else e.brake(dt);
    if (e.stateTime > e.recoverTime) e.enter(e.target ? "combat" : "search");
  },
  stunned(e, dt) {
    e.tickStun(dt);
    if (e.stunned <= 0) e.enter(e.target ? "combat" : "search");
  },
};

export type { Team };
