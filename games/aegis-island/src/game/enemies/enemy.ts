import * as THREE from "three";
import { clamp, damp, dampAngle, lerp, wrapAngle } from "@demos/core";
import { ENEMIES, type EnemyDef, type EnemyKind } from "../../content/enemies.ts";
import type { DamageKind } from "../../content/weapons.ts";
import type { Rig } from "../../render/models/index.ts";
import type { Stage } from "../../render/stage.ts";
import { SEA_LEVEL } from "../../world/types.ts";
import type { Combat, P3, Target } from "../combat.ts";
import { createAttack, type Attack } from "./attacks/index.ts";
import { BRAIN, type AiState } from "./brain.ts";
import { createChassis, type Chassis } from "./chassis/index.ts";
import type { AttackTokens } from "./tokens.ts";

export interface EnemyEvents {
  sound(name: string, p: P3, gain?: number): void;
  killed(e: Enemy, by: Target | null, kind: DamageKind): void;
  spotted(e: Enemy, t: Target): void;
  bolt(o: P3, e: P3): void;
}

const ARC = new THREE.Color(0x9fe8ff).multiplyScalar(6);
const SOOT = new THREE.Color(0.05, 0.045, 0.045);

/** One AEGIS machine: senses, memory, a small state table, with a chassis that moves it and an attack. */
export class Enemy implements Target {
  readonly id: string;
  readonly kind = "enemy";
  readonly type: EnemyKind;
  readonly def: EnemyDef;
  readonly label: string;
  readonly chassis: Chassis;
  readonly attack: Attack;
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
  private recoverFor = 1;
  /** Seconds left of a jump. */
  leap = 0;
  /** Decaying impact-flinch recoil [0..1] and side sign [-1|+1]. */
  flinch = 0;
  flinchDir = 1;
  private stuck = 0;
  private aimPitch = 0;
  private stunLeft = 0;
  private plates: number;
  private smoke = 0;
  /** Steps through repeatable variations of where to go and how long to wait. */
  wander = 0;
  /** Where it is aiming. */
  readonly lockPoint: P3 = { x: 0, y: 0, z: 0 };
  readonly stage: Stage;
  readonly combat: Combat;
  readonly ev: EnemyEvents;
  private readonly tokens: AttackTokens;

  constructor(o: { id: string; type: EnemyKind; x: number; y: number; z: number; radius: number; garrison: string | null; slot: number }, stage: Stage, combat: Combat, tokens: AttackTokens, ev: EnemyEvents) {
    this.id = o.id;
    this.type = o.type;
    this.def = ENEMIES[o.type];
    this.label = this.def.noun;
    this.plates = this.def.plates?.count ?? 0;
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
    this.chassis = createChassis(this);
    this.attack = createAttack(this);
    const a = this.seed * 2.4;
    this.x = o.x + Math.cos(a) * o.radius * 0.55;
    this.z = o.z + Math.sin(a) * o.radius * 0.55;
    this.y = o.y;
    this.stage.collision.resolve(this, this.r, this.h);
    this.y = this.stage.collision.groundAt(this.x, this.z, o.y + 1.5, 1.5) + this.chassis.lift;
    this.yaw = a;
    this.rig = stage.models.enemy(o.type);
    stage.scene.add(this.rig.root);
    this.animate(0.016);
  }

  // ---- Damage ------------------------------------------------------------

  hit(dmg: number, by: Target | null, kind: DamageKind, at: P3): void {
    if (!this.alive) return;
    const hitSide = (at.x - this.x) * Math.cos(this.yaw) - (at.z - this.z) * Math.sin(this.yaw);
    this.flinchDir = hitSide >= 0 ? 1 : -1;
    this.flinch = Math.min(1, this.flinch + clamp(dmg / Math.max(1, this.maxHp * 0.18), 0.42, 1));
    if (this.puppet) {
      this.puppet(dmg);
      return;
    }
    if (kind === "emp") {
      this.stunLeft = 5;
      this.enter("stunned");
    }
    this.hp -= dmg * (this.state === "stunned" ? 1.35 : 1);
    if (by && by.team !== "aegis") {
      this.awareness = 1;
      this.memory = { x: by.x, y: by.y, z: by.z };
      if (!this.target?.alive) this.target = by;
      if (this.state === "patrol" || this.state === "suspicious" || this.state === "search") this.enter("chase");
    }
    const { plates } = this.def;
    if (plates && this.plates > 0 && this.hp / this.maxHp < this.plates / (plates.count + 1)) {
      this.plates--;
      this.stage.fx.wreckage.fling({ x: this.x, y: this.y + plates.at, z: this.z }, this.combat.shotDir, 5, [0x6a5a42, 0x3a4044, 0x8a7a62, 0x4a4034], 3.6, false, "machine");
      this.stage.fx.impact(at, { x: 0, y: 1, z: 0 }, "metal", 3);
      this.ev.sound("plate", this);
      if (this.state === "windup") this.enter("recover");
    }
    if (dmg >= this.maxHp * 0.45 && this.hp > 0) this.stage.fx.sever(at, this.combat.shotDir, true);
    if (this.hp <= 0) this.die(by, kind);
  }

  /** Heat stalls a machine for a moment. */
  overheat(seconds: number): void {
    if (!this.alive || this.puppet || this.state === "stunned") return;
    this.stunLeft = seconds;
    this.enter("stunned");
  }

  private die(by: Target | null, kind: DamageKind): void {
    this.alive = false;
    this.tokens.release(this);
    const { wreck } = this.def;
    const p = { x: this.x, y: this.y + this.h * 0.5, z: this.z };
    this.stage.fx.breakMachine(p, this.combat.shotDir, true);
    this.ev.sound("scrap", this, 0.8);
    this.rig.root.removeFromParent();
    this.ev.killed(this, by, kind);
    // Machines burst when they fail. The wreck only threatens what is standing right beside it.
    this.combat.explode(p, wreck.blast, wreck.damage, by, "wreck");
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
    this.stage.fx.breakMachine({ x: this.x, y: this.y + this.h * 0.5, z: this.z }, { x: 0, y: 0.2, z: 1 }, true);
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
    const y = this.y + this.chassis.probe;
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
    if (!this.chassis.flies) {
      const g = c.groundAt(this.x + dx * 2.5, this.z + dz * 2.5, this.y + 0.5, 1.2);
      if ((g < SEA_LEVEL - 0.8 && !c.inCave(this.x, this.y + 0.5, this.z)) || g < this.y - 5) {
        this.brake(dt);
        this.goal = null;
        return;
      }
    }
    const k = 1 - Math.exp(-dt * this.def.thrust);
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
    const speed = this.def.steady ? this.def.speed : this.def.run * (d > far ? 0.95 : 0.55);
    this.drive(this.x + mx * 6, this.z + mz * 6, speed, dt, false);
    this.face(t.x, t.z, dt);
  }

  ready(): boolean {
    const t = this.target;
    if (!t || !this.visible) return false;
    const d = this.dist(t);
    if (d > this.def.reach) return false;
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
    this.attack.windup(dt);
    if (this.stateTime < this.def.windup) return;
    this.enter("strike");
    this.attack.begin();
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
    this.chassis.move(dt);
    if (c.resolve(this, this.r, this.h, this.def.step) > 0) {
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
    this.flinch = damp(this.flinch, 0, 6.2, dt);
    const { root, eyes, skin } = this.rig;
    root.position.set(this.x, this.y, this.z);
    root.rotation.y = this.yaw;
    const m = this.stage.models;
    const eye = this.state === "windup" || this.state === "strike" ? m.glow.hot : this.state === "patrol" ? m.glow.calm : this.state === "stunned" ? m.glow.off : m.glow.aegis;
    for (const e of eyes) e.material = eye;
    for (const s of skin) s.material = (s.userData.baseMat as THREE.Material | undefined) ?? m.hard;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const fwd = -(this.vx * sin + this.vz * cos);
    const side = this.vx * cos - this.vz * sin;
    const aim = this.target ?? null;
    const ty = aim ? Math.atan2(aim.y + aim.h * 0.6 - (this.y + this.h * 0.7), Math.max(1, this.dist(aim))) : 0;
    this.aimPitch = damp(this.aimPitch, clamp(ty, -0.7, 0.8), 8, dt);
    this.chassis.pose(dt, fwd, side, this.aimPitch);
  }
}
