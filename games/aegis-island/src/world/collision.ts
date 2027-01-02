import { clamp } from "@demos/core";
import { caveSample, terrainHeight, terrainNormal, type CaveSample } from "./sample.ts";
import { CELL, GRID, HALF, SEA_LEVEL, type World } from "./types.ts";

const HASH_CELL = 12;
const HASH_DIM = Math.ceil(2200 / HASH_CELL);
const ORIGIN = -1100;

export interface Collider {
  x: number;
  z: number;
  y0: number;
  y1: number;
  /** Box half extents; `hx` is 0 for cylinders. */
  hx: number;
  hz: number;
  cos: number;
  sin: number;
  /** Cylinder radius, or the box's bounding radius. */
  r: number;
  enabled: boolean;
  stamp: number;
  /** What a bullet chips, sparks or splinters. */
  mat: "concrete" | "metal" | "wood" | "stone" | "canvas" | "flesh";
}

export interface RayHit {
  t: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  kind: "terrain" | "box" | "cylinder" | "water" | "cave";
  mat: "sand" | "jungle" | "wood" | "concrete" | "stone" | "metal" | "canvas" | "water" | "flesh";
}

export interface MoveBody {
  x: number;
  y: number;
  z: number;
}

/**
 * Static world collision: heightfield, a second walkable layer for the caves, yawed boxes and
 * cylinders in a uniform grid. Everything here is allocation-light because players, bots, AI
 * sight checks, vehicles and bullets all query it every tick.
 */
export class CollisionWorld {
  readonly colliders: Collider[] = [];
  private readonly grid: (number[] | undefined)[] = new Array(HASH_DIM * HASH_DIM);
  private stamp = 0;
  private readonly cave: CaveSample = { sd: 0, floor: 0, ceil: 0 };
  readonly world: World;

  constructor(world: World) {
    this.world = world;
    for (const b of world.boxes) if (b.solid) this.addBox(b.x, b.y, b.z, b.w, b.h, b.d, b.yaw, boxMat(b.mat));
    for (const t of world.trees) {
      if (t.kind === 3) continue;
      this.addCylinder(t.x, t.y - 1, t.z, (t.kind === 0 ? 0.62 : t.kind === 4 ? 0.3 : 0.36) * t.s, 14, "wood");
    }
    for (const r of world.rocks) if (r.s > 0.9) this.addCylinder(r.x, r.y - 2, r.z, r.s * 0.92, 2 + r.s * 0.95, "stone");
    for (const c of world.crystals) if (c.s > 0.9) this.addCylinder(c.x, c.y - 0.5, c.z, c.s * 0.55, c.s * 2.4, "stone");
    for (const p of world.pylons) this.addCylinder(p.x, p.y - 1, p.z, 1.1, p.h, "metal");
  }

  addBox(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, mat: Collider["mat"] = "concrete"): Collider {
    return this.insert({ x, z, y0: y, y1: y + h, hx: w / 2, hz: d / 2, cos: Math.cos(yaw), sin: Math.sin(yaw), r: Math.hypot(w, d) / 2, enabled: true, stamp: 0, mat });
  }

  addCylinder(x: number, y: number, z: number, r: number, h: number, mat: Collider["mat"] = "metal"): Collider {
    return this.insert({ x, z, y0: y, y1: y + h, hx: 0, hz: 0, cos: 1, sin: 0, r, enabled: true, stamp: 0, mat });
  }

  /** Sand, leaf litter or packed dirt under a terrain hit, from the same splat the ground is painted with. */
  terrainMat(x: number, z: number): RayHit["mat"] {
    const i = clamp(Math.round((x + HALF) / CELL), 0, GRID - 1);
    const j = clamp(Math.round((z + HALF) / CELL), 0, GRID - 1);
    const k = (j * GRID + i) * 4;
    const sand = (this.world.splatA[k + 1] ?? 0) / 255;
    const rock = (this.world.splatA[k + 2] ?? 0) / 255;
    const conc = (this.world.splatA[k + 3] ?? 0) / 255;
    if (conc > 0.45) return "concrete";
    if (rock > 0.42) return "stone";
    if (sand > 0.4) return "sand";
    return "jungle";
  }

  private insert(c: Collider): Collider {
    const id = this.colliders.push(c) - 1;
    const x0 = clamp(Math.floor((c.x - c.r - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    const x1 = clamp(Math.floor((c.x + c.r - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    const z0 = clamp(Math.floor((c.z - c.r - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    const z1 = clamp(Math.floor((c.z + c.r - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) (this.grid[j * HASH_DIM + i] ??= []).push(id);
    }
    return c;
  }

  /** True when the point is inside a cave's air volume (and therefore under the terrain surface). */
  inCave(x: number, y: number, z: number): boolean {
    const c = caveSample(this.world, x, z, this.cave);
    return c.sd < 0 && y > c.floor - 1.2 && y < c.ceil;
  }

  /** 0 at the surface, rising to 1 once well inside a tunnel. Drives light, fog and audio. */
  caveDepth(x: number, y: number, z: number): number {
    if (!this.inCave(x, y, z)) return 0;
    let nearest = 1e9;
    for (const m of this.world.mouths) {
      const s = (x - m.x) * m.dx + (z - m.z) * m.dz;
      const l = Math.abs(-(x - m.x) * m.dz + (z - m.z) * m.dx);
      if (l < 9) nearest = Math.min(nearest, s);
    }
    return clamp((nearest - 2) / 24, 0, 1);
  }

  /** Walkable height under an entity whose feet are at `feetY`. */
  groundAt(x: number, z: number, feetY: number, step = 0.55): number {
    let g: number;
    const c = caveSample(this.world, x, z, this.cave);
    if (c.sd < 0 && feetY > c.floor - 2.5 && feetY < c.ceil - 0.5) g = c.floor;
    else g = terrainHeight(this.world.height, x, z);
    const cell = this.grid[this.cellOf(x, z)];
    if (cell) {
      for (const id of cell) {
        const b = this.colliders[id]!;
        if (!b.enabled || b.y1 <= g || b.y1 > feetY + step) continue;
        if (b.hx > 0) {
          const dx = x - b.x;
          const dz = z - b.z;
          if (Math.abs(dx * b.cos - dz * b.sin) <= b.hx && Math.abs(dx * b.sin + dz * b.cos) <= b.hz) g = b.y1;
        } else if (Math.hypot(x - b.x, z - b.z) <= b.r) g = b.y1;
      }
    }
    return g;
  }

  private cellOf(x: number, z: number): number {
    const i = clamp(Math.floor((x - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    const j = clamp(Math.floor((z - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    return j * HASH_DIM + i;
  }

  /** Pushes a vertical cylinder out of walls. Returns the largest push so callers can detect impacts. */
  resolve(p: MoveBody, radius: number, height: number, step = 0.5): number {
    let push = 0;
    const x0 = clamp(Math.floor((p.x - radius - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    const x1 = clamp(Math.floor((p.x + radius - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    const z0 = clamp(Math.floor((p.z - radius - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    const z1 = clamp(Math.floor((p.z + radius - ORIGIN) / HASH_CELL), 0, HASH_DIM - 1);
    const stamp = ++this.stamp;
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const cell = this.grid[j * HASH_DIM + i];
        if (!cell) continue;
        for (const id of cell) {
          const b = this.colliders[id]!;
          if (b.stamp === stamp || !b.enabled) continue;
          b.stamp = stamp;
          if (p.y + step >= b.y1 || p.y + height <= b.y0) continue;
          const dx = p.x - b.x;
          const dz = p.z - b.z;
          if (b.hx > 0) {
            const lx = dx * b.cos - dz * b.sin;
            const lz = dx * b.sin + dz * b.cos;
            const cx = clamp(lx, -b.hx, b.hx);
            const cz = clamp(lz, -b.hz, b.hz);
            let ox = lx - cx;
            let oz = lz - cz;
            const d2 = ox * ox + oz * oz;
            if (d2 >= radius * radius) continue;
            let amount: number;
            if (d2 > 1e-8) {
              const d = Math.sqrt(d2);
              ox /= d;
              oz /= d;
              amount = radius - d;
            } else {
              const px = b.hx - Math.abs(lx);
              const pz = b.hz - Math.abs(lz);
              if (px < pz) {
                ox = lx < 0 ? -1 : 1;
                oz = 0;
                amount = px + radius;
              } else {
                ox = 0;
                oz = lz < 0 ? -1 : 1;
                amount = pz + radius;
              }
            }
            p.x += (ox * b.cos + oz * b.sin) * amount;
            p.z += (-ox * b.sin + oz * b.cos) * amount;
            push = Math.max(push, amount);
          } else {
            const d = Math.hypot(dx, dz);
            const min = radius + b.r;
            if (d >= min) continue;
            const amount = min - d;
            p.x += d > 1e-4 ? (dx / d) * amount : amount;
            p.z += d > 1e-4 ? (dz / d) * amount : 0;
            push = Math.max(push, amount);
          }
        }
      }
    }
    return Math.max(push, this.resolveCave(p, radius));
  }

  /** Keeps bodies that are underground inside the cave footprint. */
  private resolveCave(p: MoveBody, radius: number): number {
    const c = caveSample(this.world, p.x, p.z, this.cave);
    const inset = radius + 0.7;
    if (c.sd > 3 || c.sd < -inset || p.y > c.ceil - 0.5 || p.y < c.floor - 2.5) return 0;
    if (terrainHeight(this.world.height, p.x, p.z) < p.y + 1.6) return 0;
    const sd = c.sd;
    const e = 0.25;
    const gx = caveSample(this.world, p.x + e, p.z, this.cave).sd - caveSample(this.world, p.x - e, p.z, this.cave).sd;
    const gz = caveSample(this.world, p.x, p.z + e, this.cave).sd - caveSample(this.world, p.x, p.z - e, this.cave).sd;
    const len = Math.hypot(gx, gz);
    if (len < 1e-5 || len > 100) return 0;
    const amount = sd + inset;
    p.x -= (gx / len) * amount;
    p.z -= (gz / len) * amount;
    return amount;
  }

  private solidAt(x: number, y: number, z: number): 0 | 1 | 2 {
    if (y > terrainHeight(this.world.height, x, z)) return 0;
    const c = caveSample(this.world, x, z, this.cave);
    if (c.sd > 6) return 1;
    if (c.sd < 0 && y > c.floor && y < c.ceil) return 0;
    return 2;
  }

  /** Direction must be normalised. Returns null when nothing is hit within `max`. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, water = false): RayHit | null {
    let best = this.rayTerrain(ox, oy, oz, dx, dy, dz, max);
    if (water && dy < -1e-4 && oy > SEA_LEVEL) {
      const t = (SEA_LEVEL - oy) / dy;
      if (t < (best?.t ?? max)) best = { t, x: ox + dx * t, y: SEA_LEVEL, z: oz + dz * t, nx: 0, ny: 1, nz: 0, kind: "water", mat: "water" };
    }
    return this.rayColliders(ox, oy, oz, dx, dy, dz, best?.t ?? max) ?? best;
  }

  lineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return true;
    return this.raycast(ax, ay, az, dx / len, dy / len, dz / len, len - 0.2) === null;
  }

  private rayTerrain(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): RayHit | null {
    if (this.solidAt(ox, oy, oz) !== 0) return null;
    let t = 0;
    let prev = 0;
    while (t < max) {
      const gap = oy + dy * t - terrainHeight(this.world.height, ox + dx * t, oz + dz * t);
      // Slopes rarely exceed 60 degrees, so half the vertical gap is a safe stride outdoors.
      prev = t;
      t = Math.min(max, t + clamp(gap * 0.5, 0.45, 14));
      if (this.solidAt(ox + dx * t, oy + dy * t, oz + dz * t) !== 0) {
        let lo = prev;
        let hi = t;
        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) / 2;
          if (this.solidAt(ox + dx * mid, oy + dy * mid, oz + dz * mid) !== 0) hi = mid;
          else lo = mid;
        }
        const x = ox + dx * lo;
        const y = oy + dy * lo;
        const z = oz + dz * lo;
        if (this.solidAt(ox + dx * hi, oy + dy * hi, oz + dz * hi) === 2 && y < terrainHeight(this.world.height, x, z) - 0.3) {
          return { t: lo, x, y, z, nx: -dx, ny: -dy, nz: -dz, kind: "cave", mat: "stone" };
        }
        const n = terrainNormal(this.world.height, x, z);
        return { t: lo, x, y, z, nx: n.x, ny: n.y, nz: n.z, kind: "terrain", mat: this.terrainMat(x, z) };
      }
    }
    return null;
  }

  private rayColliders(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): RayHit | null {
    const stamp = ++this.stamp;
    let i = Math.floor((ox - ORIGIN) / HASH_CELL);
    let j = Math.floor((oz - ORIGIN) / HASH_CELL);
    const stepX = dx > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const dtx = Math.abs(dx) > 1e-9 ? HASH_CELL / Math.abs(dx) : Infinity;
    const dtz = Math.abs(dz) > 1e-9 ? HASH_CELL / Math.abs(dz) : Infinity;
    let tx = Math.abs(dx) > 1e-9 ? ((i + (dx > 0 ? 1 : 0)) * HASH_CELL + ORIGIN - ox) / dx : Infinity;
    let tz = Math.abs(dz) > 1e-9 ? ((j + (dz > 0 ? 1 : 0)) * HASH_CELL + ORIGIN - oz) / dz : Infinity;
    let best: RayHit | null = null;
    let limit = max;
    let enter = 0;
    while (enter <= limit && i >= 0 && j >= 0 && i < HASH_DIM && j < HASH_DIM) {
      const cell = this.grid[j * HASH_DIM + i];
      if (cell) {
        for (const id of cell) {
          const b = this.colliders[id]!;
          if (b.stamp === stamp || !b.enabled) continue;
          b.stamp = stamp;
          const hit = b.hx > 0 ? rayBox(b, ox, oy, oz, dx, dy, dz, limit) : rayCylinder(b, ox, oy, oz, dx, dy, dz, limit);
          if (hit) {
            hit.mat = b.mat === "flesh" ? "flesh" : b.mat;
            best = hit;
            limit = hit.t;
          }
        }
      }
      if (tx < tz) {
        enter = tx;
        tx += dtx;
        i += stepX;
      } else {
        enter = tz;
        tz += dtz;
        j += stepZ;
      }
    }
    return best;
  }
}

function rayBox(b: Collider, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): RayHit | null {
  const rx = ox - b.x;
  const rz = oz - b.z;
  const lo = [rx * b.cos - rz * b.sin, oy - (b.y0 + b.y1) / 2, rx * b.sin + rz * b.cos];
  const ld = [dx * b.cos - dz * b.sin, dy, dx * b.sin + dz * b.cos];
  const he = [b.hx, (b.y1 - b.y0) / 2, b.hz];
  let t0 = 0;
  let t1 = max;
  let axis = -1;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(ld[a]!) < 1e-9) {
      if (Math.abs(lo[a]!) > he[a]!) return null;
      continue;
    }
    const inv = 1 / ld[a]!;
    let near = (-he[a]! - lo[a]!) * inv;
    let far = (he[a]! - lo[a]!) * inv;
    if (near > far) [near, far] = [far, near];
    if (near > t0) {
      t0 = near;
      axis = a;
    }
    if (far < t1) t1 = far;
    if (t0 > t1) return null;
  }
  if (axis < 0) return null;
  const s = ld[axis]! > 0 ? -1 : 1;
  const n = [axis === 0 ? s : 0, axis === 1 ? s : 0, axis === 2 ? s : 0];
  return {
    t: t0,
    x: ox + dx * t0,
    y: oy + dy * t0,
    z: oz + dz * t0,
    nx: n[0]! * b.cos + n[2]! * b.sin,
    ny: n[1]!,
    nz: -n[0]! * b.sin + n[2]! * b.cos,
    kind: "box",
    mat: b.mat === "flesh" ? "flesh" : b.mat,
  };
}

function rayCylinder(b: Collider, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): RayHit | null {
  const rx = ox - b.x;
  const rz = oz - b.z;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return null;
  const half = rx * dx + rz * dz;
  const c = rx * rx + rz * rz - b.r * b.r;
  const disc = half * half - a * c;
  if (disc < 0 || c < 0) return null;
  const t = (-half - Math.sqrt(disc)) / a;
  if (t < 0 || t > max) return null;
  const y = oy + dy * t;
  if (y < b.y0 || y > b.y1) return null;
  const x = ox + dx * t;
  const z = oz + dz * t;
  return { t, x, y, z, nx: (x - b.x) / b.r, ny: 0, nz: (z - b.z) / b.r, kind: "cylinder", mat: b.mat === "flesh" ? "flesh" : b.mat };
}

function boxMat(mat: string): Collider["mat"] {
  if (mat === "metal" || mat === "hazard" || mat.startsWith("glow")) return "metal";
  if (mat === "canvas") return "canvas";
  if (mat === "stone") return "stone";
  return "concrete";
}
