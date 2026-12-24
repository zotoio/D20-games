import { clamp, clamp01, damp, lerp } from "@demos/core";
import type { Settings } from "../content/settings/index.ts";
import type { DamageKind } from "../content/weapons.ts";
import type { CollisionWorld } from "../world/collision.ts";
import { terrainNormal } from "../world/sample.ts";
import { CELL, GRID, HALF, LAVA_LEVEL, SEA_LEVEL, type World } from "../world/types.ts";
import type { P3, Target } from "./combat.ts";

export interface MoveInput {
  x: number;
  z: number;
  sprint: boolean;
  crouch: boolean;
  jump: boolean;
  aim: boolean;
}

export const RADIUS = 0.38;
const GRAVITY = 18;
const WALK = 5.1;
const SPRINT = 8.4;
const CROUCH = 2.7;
const AIM = 3.1;

/** The local player: movement, vitals, and the target other fighters shoot at. */
export class Player implements Target {
  readonly id = "me";
  team = "resistance" as const;
  readonly kind = "player";
  readonly metal = false;
  readonly headY = null;
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  r = 0.42;
  h = 1.8;
  yaw = 0;
  pitch = 0;
  rules: Settings;
  hp = 100;
  shield = 50;
  maxShield = 100;
  alive = true;
  grounded = true;
  swimming = false;
  crouching = false;
  sprinting = false;
  invulnerable = 0;
  sinceHit = 99;
  /** Smoothed camera height above the feet. */
  eye = 1.66;
  /** Absorbs step-ups and landings so the camera glides. */
  stepOffset = 0;
  land = 0;
  stride = 0;
  healing = 0;
  private coyote = 0;
  private buffer = 0;
  private jumps = 0;
  private fallTop = 0;
  private lavaTick = 0;
  onDamage: (dmg: number, by: Target | null, kind: DamageKind, at: P3 | null) => void = () => undefined;
  onEvent: (e: "jump" | "jet" | "land" | "step" | "splash" | "burn", k: number) => void = () => undefined;
  private readonly col: CollisionWorld;
  private readonly world: World;

  constructor(world: World, col: CollisionWorld, rules: Settings) {
    this.world = world;
    this.col = col;
    this.rules = rules;
  }

  place(x: number, y: number, z: number, yaw: number): void {
    this.x = x;
    this.z = z;
    this.y = Math.max(y, this.col.groundAt(x, z, y + 1));
    this.yaw = yaw;
    this.vx = this.vy = this.vz = 0;
    this.fallTop = this.y;
    this.stepOffset = 0;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  hit(dmg: number, by: Target | null, kind: DamageKind, at: P3): void {
    this.damage(dmg, by, kind, at);
  }

  damage(dmg: number, by: Target | null, kind: DamageKind, at: P3 | null): void {
    const r = this.rules;
    dmg *= kind === "fall" ? r.fallDamage : kind === "lava" ? r.lavaDamage : r.damageTaken;
    if (!this.alive || this.invulnerable > 0 || r.godMode || dmg <= 0) return;
    this.sinceHit = 0;
    const absorbed = kind === "fall" || kind === "lava" ? 0 : Math.min(this.shield, dmg);
    this.shield -= absorbed;
    this.hp = Math.max(0, this.hp - (dmg - absorbed));
    this.onDamage(dmg, by, kind, at);
  }

  /** Shield recharge, stims and health regeneration, on foot or in a seat. */
  recover(dt: number): void {
    const r = this.rules;
    if (this.sinceHit > r.shieldDelay) {
      if (this.shield < 50) this.shield = Math.min(50, this.shield + r.shieldRate * dt);
      if (r.healthRegen > 0 && this.hp < 100) this.hp = Math.min(100, this.hp + r.healthRegen * dt);
    }
    if (this.healing <= 0) return;
    const k = Math.min(this.healing, 30 * dt);
    this.healing -= k;
    this.hp = Math.min(100, this.hp + k);
  }

  step(dt: number, i: MoveInput): void {
    this.sinceHit += dt;
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.recover(dt);

    const depth = this.col.inCave(this.x, this.y + 0.5, this.z) ? 0 : SEA_LEVEL - this.y;
    const wasSwimming = this.swimming;
    this.swimming = depth > 1.25;
    if (this.swimming && !wasSwimming && this.vy < -3) this.onEvent("splash", clamp01(-this.vy / 12));

    const want = i.crouch && !this.swimming;
    if (!want && this.crouching && this.blockedAbove()) this.crouching = true;
    else this.crouching = want;
    this.h = this.crouching ? 1.25 : 1.8;
    this.eye = damp(this.eye, this.crouching ? 1.08 : 1.66, 12, dt);

    const len = Math.hypot(i.x, i.z);
    const mx = len > 0 ? i.x / Math.max(1, len) : 0;
    const mz = len > 0 ? i.z / Math.max(1, len) : 0;
    this.sprinting = i.sprint && i.z < -0.3 && !this.crouching && !i.aim;
    let max = this.crouching ? CROUCH : i.aim ? AIM : this.sprinting ? SPRINT : WALK;
    if (this.swimming) max = i.sprint ? 4.4 : 3.2;
    else if (depth > 0.4) max *= lerp(1, 0.55, clamp01(depth / 1.2));
    max *= this.rules.moveSpeed;
    const spring = Math.sqrt(this.rules.jumpPower);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const wx = (mx * cos + mz * sin) * max;
    const wz = (-mx * sin + mz * cos) * max;
    const accel = this.swimming ? 4 : this.grounded ? (len > 0 ? 13 : 15) : 2.6;
    this.vx = damp(this.vx, wx, accel, dt);
    this.vz = damp(this.vz, wz, accel, dt);

    this.buffer = i.jump ? 0.13 : Math.max(0, this.buffer - dt);
    this.coyote = this.grounded ? 0.12 : Math.max(0, this.coyote - dt);
    if (this.swimming) {
      const target = i.jump ? 2.2 : i.crouch ? -2 : clamp((depth - 1.45) * 2, -1, 1.6);
      this.vy = damp(this.vy, target, 4, dt);
      this.jumps = 0;
      this.fallTop = this.y;
    } else {
      if (this.buffer > 0 && this.coyote > 0) {
        this.vy = 6.7 * spring;
        this.grounded = false;
        this.coyote = this.buffer = 0;
        this.jumps = 1;
        this.onEvent("jump", 1);
      } else if (this.buffer > 0 && !this.grounded && Math.max(1, this.jumps) <= this.rules.airJumps) {
        this.vy = 7.2 * spring;
        this.vx += (wx - this.vx) * 0.55;
        this.vz += (wz - this.vz) * 0.55;
        this.jumps = Math.max(1, this.jumps) + 1;
        this.buffer = 0;
        this.fallTop = this.y;
        this.onEvent("jet", 1);
      }
      this.vy = Math.max(-46, this.vy - GRAVITY * dt);
    }

    const ox = this.x;
    const oz = this.z;
    this.x = clamp(this.x + this.vx * dt, -HALF + 20, HALF - 20);
    this.z = clamp(this.z + this.vz * dt, -HALF + 20, HALF - 20);
    if (this.col.resolve(this, RADIUS, this.h) > 0) {
      const k = 1 / dt;
      this.vx = lerp(this.vx, (this.x - ox) * k, 0.6);
      this.vz = lerp(this.vz, (this.z - oz) * k, 0.6);
    }

    let g = this.col.groundAt(this.x, this.z, this.y, 0.55);
    // Faces steeper than about 52 degrees push you back down instead of letting you climb.
    if (g > this.y + 0.02 && !this.onStructure(g)) {
      const n = terrainNormal(this.world.height, this.x, this.z);
      const climbs = (this.x - ox) * n.x + (this.z - oz) * n.z < 0;
      if (n.y < 0.61 && climbs && !this.col.inCave(this.x, this.y + 0.5, this.z)) {
        this.x = ox + n.x * 0.02;
        this.z = oz + n.z * 0.02;
        g = this.col.groundAt(this.x, this.z, this.y, 0.55);
      }
    }
    this.y += this.vy * dt;
    if (!this.grounded) this.fallTop = Math.max(this.fallTop, this.y);
    const snap = this.grounded && this.vy <= 0 && !this.swimming ? 0.42 : 0;
    if (this.y <= g + snap) {
      if (!this.grounded && !this.swimming) {
        const drop = this.fallTop - g;
        const v = -this.vy;
        this.land = Math.min(1, v / 14);
        this.onEvent("land", clamp01(v / 14));
        if (drop > 11 && v > 15) this.damage((v - 15) * 7, null, "fall", null);
      }
      this.stepOffset = clamp(this.stepOffset + this.y - g, -0.6, 0.6);
      this.y = g;
      this.vy = Math.min(0, this.vy);
      if (this.vy < 0) this.vy = -1;
      this.grounded = true;
      this.jumps = 0;
      this.fallTop = g;
    } else this.grounded = false;
    this.stepOffset = damp(this.stepOffset, 0, 14, dt);
    this.land = damp(this.land, 0, 7, dt);

    if (this.grounded && this.speed > 0.6) {
      const before = Math.floor(this.stride);
      this.stride += (this.speed * dt) / (this.sprinting ? 2.5 : this.crouching ? 1.5 : 1.95);
      if (Math.floor(this.stride) !== before) this.onEvent("step", this.crouching ? 0.35 : this.sprinting ? 1 : 0.7);
    }
    this.burn(dt);
  }

  private onStructure(g: number): boolean {
    const u = (this.x + HALF) / CELL;
    const v = (this.z + HALF) / CELL;
    const h = this.world.height[Math.round(clamp(v, 0, GRID - 1)) * GRID + Math.round(clamp(u, 0, GRID - 1))] ?? 0;
    return g > h + 1.4;
  }

  private blockedAbove(): boolean {
    return this.col.raycast(this.x, this.y + 0.9, this.z, 0, 1, 0, 0.95) !== null;
  }

  private burn(dt: number): void {
    this.lavaTick -= dt;
    if (this.lavaTick > 0) return;
    this.lavaTick = 0.25;
    const v = this.world.volcano;
    const lake = this.y < LAVA_LEVEL + 0.4 && Math.hypot(this.x - v.x, this.z - v.z) < v.rim;
    const heat = this.grounded ? this.lavaAt(this.x, this.z) : 0;
    if (lake) this.damage(22, null, "lava", null);
    else if (heat > 0.5) this.damage(4, null, "lava", null);
    else return;
    this.onEvent("burn", 1);
  }

  /** Molten flow strength underfoot, 0..1. */
  lavaAt(x: number, z: number): number {
    const i = Math.round(clamp((x + HALF) / CELL, 0, GRID - 1));
    const j = Math.round(clamp((z + HALF) / CELL, 0, GRID - 1));
    return (this.world.splatB[(j * GRID + i) * 4] ?? 0) / 255;
  }
}
