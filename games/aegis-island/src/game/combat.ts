import * as THREE from "three";
import { clamp01 } from "@demos/core";
import type { Settings } from "../content/settings/index.ts";
import type { Team } from "../content/units.ts";
import type { BlastKind, DamageKind } from "../content/weapons.ts";
import type { Fx } from "../render/fx.ts";
import { PAL } from "../render/palette.ts";
import type { CollisionWorld } from "../world/collision.ts";

const SHIELD = new THREE.Color(PAL.human).multiplyScalar(3);
const PLASMA = new THREE.Color(PAL.aegis).multiplyScalar(5);
const TRAIL = new THREE.Color(0.5, 0.42, 0.36);

export interface P3 {
  x: number;
  y: number;
  z: number;
}

/** Anything that can be shot. `y` is the underside of its hit cylinder. */
export interface Target extends P3 {
  id: string;
  /** What the feed and the death screen call it. AEGIS takes the credit for anything without one. */
  label?: string;
  team: Team | "neutral";
  kind: "player" | "bot" | "enemy" | "remote" | "remoteEnemy" | "vehicle" | "canister" | "creature" | "crate" | "pane";
  r: number;
  h: number;
  /** Hits above this height count as critical. Null when there is no weak point. */
  headY: number | null;
  vx: number;
  vy: number;
  vz: number;
  alive: boolean;
  /** Machines and vehicles spark; people do not. */
  metal: boolean;
  /** Allied Chaos Bot that turned on the player after friendly fire. Gore and AI treat this as a hostile. */
  betrayed?: boolean;
  hit(dmg: number, by: Target | null, kind: DamageKind, at: P3): void;
}

export interface TraceHit extends P3 {
  t: number;
  nx: number;
  ny: number;
  nz: number;
  target: Target | null;
  head: boolean;
  surface: "sand" | "jungle" | "wood" | "concrete" | "stone" | "metal" | "canvas" | "water" | "flesh" | "terrain" | "none";
  dx: number;
  dy: number;
  dz: number;
}

interface Shot extends P3 {
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  size: number;
  color: number;
  dmg: number;
  splash: number;
  life: number;
  by: Target | null;
  team: Team;
  kind: DamageKind;
  trail: boolean;
  /** Mirrors of other players' shots: they look right but hurt nobody here. */
  ghost: boolean;
  bounce: boolean;
  fuse: number;
}

export interface CombatEvents {
  explosion(p: P3, r: number, kind: BlastKind, local: boolean): void;
  sound(name: string, p: P3, gain?: number): void;
  landed(target: Target, dmg: number, head: boolean, by: Target | null, kind: DamageKind): void;
}

/** Ray, projectile and blast resolution shared by the player, bots, machines and vehicles. */
export class Combat {
  targets: Target[] = [];
  readonly shots: Shot[] = [];
  rules: Settings;
  /** What the weather leaves of normal hearing, sight and tyre grip. */
  carry = 1;
  sight = 1;
  grip = 1;
  readonly noises: { x: number; z: number; r: number; team: Team; t: number }[] = [];
  /** Direction of the last strike, used by death effects. */
  shotDir = { x: 0, y: 0, z: -1 };
  private readonly col: CollisionWorld;
  private readonly fx: Fx;
  private readonly ev: CombatEvents;

  constructor(col: CollisionWorld, fx: Fx, rules: Settings, ev: CombatEvents) {
    this.col = col;
    this.fx = fx;
    this.rules = rules;
    this.ev = ev;
  }

  noise(p: P3, r: number, team: Team): void {
    this.noises.push({ x: p.x, z: p.z, r: r * this.carry, team, t: 0.3 });
  }

  hostile(a: Team, b: Target): boolean {
    if (b.betrayed) return a === "resistance" || a === "aegis";
    return b.team !== "neutral" && b.team !== a;
  }

  /** True when gore, aim assist, and hunt AI should treat `b` as an enemy of the player. */
  hostileToPlayer(b: Target): boolean {
    return !!b.betrayed || this.hostile("resistance", b);
  }

  trace(o: P3, d: P3, max: number, ignore: (t: Target) => boolean): TraceHit {
    const w = this.col.raycast(o.x, o.y, o.z, d.x, d.y, d.z, max, true);
    let t = w?.t ?? max;
    let target: Target | null = null;
    let nx = w?.nx ?? -d.x;
    let ny = w?.ny ?? -d.y;
    let nz = w?.nz ?? -d.z;
    for (const c of this.targets) {
      if (!c.alive || ignore(c)) continue;
      const h = rayCapsule(o, d, c, t);
      if (h === null) continue;
      t = h;
      target = c;
      const px = o.x + d.x * h - c.x;
      const pz = o.z + d.z * h - c.z;
      const l = Math.hypot(px, pz) || 1;
      nx = px / l;
      ny = 0;
      nz = pz / l;
    }
    const y = o.y + d.y * t;
    return {
      t,
      x: o.x + d.x * t,
      y,
      z: o.z + d.z * t,
      nx,
      ny,
      nz,
      target,
      head: !!target && target.headY !== null && y > target.y + target.headY,
      surface: target ? (target.kind === "pane" ? (target.metal ? "metal" : "canvas") : target.metal ? "metal" : target.kind === "creature" || target.kind === "bot" ? "flesh" : target.kind === "crate" ? "wood" : "none") : !w ? "none" : w.mat,
      dx: d.x,
      dy: d.y,
      dz: d.z,
    };
  }

  impactFx(h: TraceHit, k = 1): void {
    if (h.surface === "none") {
      if (h.target) this.fx.particle({ x: h.x, y: h.y, z: h.z, life: 0.12, s0: 0.2, s1: 0.5, color: SHIELD, add: 1, cell: 0 });
      return;
    }
    if (h.surface === "flesh") {
      this.fx.wound(h, { x: h.dx, y: h.dy, z: h.dz });
      this.ev.sound(this.fx.gore ? "gore" : "hit", h, 0.45);
      return;
    }
    if (h.surface === "wood" || h.surface === "canvas") this.fx.shatter(h, { x: h.dx, y: h.dy, z: h.dz }, "wood");
    this.fx.impact(h, { x: h.nx, y: h.ny, z: h.nz }, h.surface, k, { x: h.dx, y: h.dy, z: h.dz });
  }

  strike(h: TraceHit, dmg: number, by: Target | null, kind: DamageKind): void {
    if (!h.target) return;
    this.shotDir = { x: h.dx, y: h.dy, z: h.dz };
    const amount = h.head ? dmg * 2 : dmg;
    h.target.hit(amount, by, kind, h);
    this.knock(h, amount);
    this.ev.landed(h.target, amount, h.head, by, kind);
  }

  /** Fire damage: no shove and no weak points. */
  scald(t: Target, dmg: number, by: Target | null, kind: DamageKind, at: P3): void {
    if (!t.alive || dmg <= 0) return;
    t.hit(dmg, by, kind, at);
    this.ev.landed(t, dmg, false, by, kind);
  }

  /** Directional shove from the shot, scaled by damage. Static props stay put. */
  private knock(h: TraceHit, dmg: number): void {
    const t = h.target;
    if (!t || t.kind === "canister" || t.kind === "vehicle" || t.kind === "crate" || t.kind === "pane") return;
    const mass = t.kind === "enemy" ? (t.metal ? 1.15 : 1) : 1;
    const push = Math.min(14, (5.4 + dmg * 0.12) / mass);
    t.vx += h.dx * push;
    t.vz += h.dz * push;
    if (t.kind !== "player") t.vy += Math.max(0.4, h.dy * push * 0.35 + 0.55);
  }

  launch(s: Omit<Shot, "life" | "trail" | "ghost" | "bounce" | "fuse"> & Partial<Shot>): void {
    this.shots.push({ life: 5, trail: false, ghost: false, bounce: false, fuse: 99, ...s });
  }

  explode(p: P3, r: number, dmg: number, by: Target | null, kind: BlastKind, ghost = false): void {
    this.fx.explosion(p, r, kind);
    this.ev.explosion(p, r, kind, !ghost);
    const g = this.col.groundAt(p.x, p.z, p.y + 0.5);
    if (kind !== "emp" && p.y - g < 2) this.fx.decal({ x: p.x, y: g, z: p.z }, { x: 0, y: 1, z: 0 }, r * 1.1);
    if (ghost) return;
    this.noise(p, 120, by?.team === "aegis" ? "aegis" : (by?.team as Team) ?? "resistance");
    for (const c of [...this.targets]) {
      if (!c.alive) continue;
      if (kind === "emp" && !c.metal) continue;
      const cy = c.y + Math.min(c.h * 0.5, 1.4);
      const d = Math.max(0, Math.hypot(c.x - p.x, cy - p.y, c.z - p.z) - c.r);
      if (d > r) continue;
      if (!this.col.lineOfSight(p.x, p.y + 0.4, p.z, c.x, cy, c.z)) continue;
      const k = kind === "emp" ? 1 : 1 - clamp01((d - r * 0.25) / (r * 0.75)) * 0.75;
      // Friendly blasts still hurt whoever set them off. Allies ignore light splash, but a heavy blast counts.
      const raw = dmg * k;
      const ally = !!(by && c !== by && c.team === by.team && !c.betrayed);
      const scale = by && c === by ? 0.45 : ally && raw <= 8 ? 0 : 1;
      if (scale === 0) continue;
      c.hit(dmg * k * scale, by, kind === "emp" ? "emp" : "blast", { x: p.x, y: p.y, z: p.z });
      this.ev.landed(c, dmg * k * scale, false, by, kind === "emp" ? "emp" : "blast");
    }
  }

  update(dt: number): void {
    for (let i = this.noises.length - 1; i >= 0; i--) if ((this.noises[i]!.t -= dt) <= 0) this.noises.splice(i, 1);
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]!;
      s.life -= dt;
      s.fuse -= dt;
      s.vy -= s.gravity * dt;
      const speed = Math.hypot(s.vx, s.vy, s.vz);
      const step = speed * dt;
      const d = { x: s.vx / speed, y: s.vy / speed, z: s.vz / speed };
      const h = this.trace(s, d, step, (t) => t === s.by || t.team === s.team || (s.team === "aegis" && t.team === "neutral" && t.kind !== "canister" && t.kind !== "crate" && t.kind !== "pane"));
      const struck = h.t < step - 1e-6;
      if (struck && s.bounce && !h.target && s.fuse > 0) {
        const k = 2 * (s.vx * h.nx + s.vy * h.ny + s.vz * h.nz);
        s.vx = (s.vx - k * h.nx) * 0.42;
        s.vy = (s.vy - k * h.ny) * 0.42;
        s.vz = (s.vz - k * h.nz) * 0.42;
        s.x = h.x + h.nx * 0.05;
        s.y = h.y + h.ny * 0.05;
        s.z = h.z + h.nz * 0.05;
        if (Math.hypot(s.vx, s.vy, s.vz) < 0.8) s.vx = s.vy = s.vz = 0.01;
        continue;
      }
      if (struck || s.life <= 0 || s.fuse <= 0) {
        const at = struck ? { x: h.x + h.nx * 0.15, y: h.y + h.ny * 0.15, z: h.z + h.nz * 0.15 } : s;
        if (s.splash > 0) this.explode(at, s.splash, s.dmg, s.by, s.kind === "emp" ? "emp" : "arc", s.ghost);
        else if (struck) {
          this.impactFx(h, 1);
          this.fx.particle({ x: h.x, y: h.y, z: h.z, life: 0.14, s0: 0.3, s1: 0.9, color: PLASMA, add: 1, cell: 0 });
          if (!s.ghost) this.strike({ ...h, head: false }, s.dmg, s.by, s.kind);
        }
        this.shots.splice(i, 1);
        continue;
      }
      s.x = h.x;
      s.y = h.y;
      s.z = h.z;
      if (s.trail && Math.random() < 0.8) this.fx.particle({ x: s.x, y: s.y, z: s.z, life: 0.7, s0: 0.12, s1: 0.5, color: TRAIL, add: 0.2, alpha: 0.35, cell: 1 });
    }
    this.fx.setBolts(this.shots.map((s) => {
      const l = Math.hypot(s.vx, s.vy, s.vz) || 1;
      return { x: s.x, y: s.y, z: s.z, dx: s.vx / l, dy: s.vy / l, dz: s.vz / l, size: s.size, color: s.color };
    }));
  }
}

/** Ray against a vertical capsule standing on (c.x, c.y, c.z). Returns distance or null. */
export function rayCapsule(o: P3, d: P3, c: { x: number; y: number; z: number; r: number; h: number }, max: number): number | null {
  const cx = o.x - c.x;
  const cz = o.z - c.z;
  const a = d.x * d.x + d.z * d.z;
  const y0 = c.y + Math.min(c.r, c.h / 2);
  const y1 = c.y + c.h - Math.min(c.r, c.h / 2);
  let best: number | null = null;
  const consider = (t: number) => {
    if (t >= 0 && t <= max && (best === null || t < best)) best = t;
  };
  if (a > 1e-8) {
    const b = cx * d.x + cz * d.z;
    const k = cx * cx + cz * cz - c.r * c.r;
    const disc = b * b - a * k;
    if (disc < 0) return null;
    const s = Math.sqrt(disc);
    const t = (-b - s) / a;
    const y = o.y + d.y * t;
    if (y >= y0 && y <= y1) consider(t);
    if (k < 0 && o.y >= y0 && o.y <= y1) consider(0);
  }
  for (const y of [y0, y1]) {
    const cy = o.y - y;
    const b = cx * d.x + cy * d.y + cz * d.z;
    const k = cx * cx + cy * cy + cz * cz - c.r * c.r;
    const disc = b * b - k;
    if (disc >= 0) consider(-b - Math.sqrt(disc));
  }
  return best;
}
