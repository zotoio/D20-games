import { clamp, clamp01 } from "@demos/core";
import { terrainHeight } from "./sample.ts";
import { CELL, GRID, HALF, SEA_LEVEL, type World } from "./types.ts";

export interface ShoreSample {
  /** Metres to the nearest waterline. Zero on the line itself. */
  distance: number;
  /** Unit vector from the query point toward that waterline. */
  dirX: number;
  dirZ: number;
}

interface ShoreField {
  dist: Float32Array;
}

const fields = new WeakMap<World, ShoreField>();
const INF = 1e8;
const DIAG = Math.SQRT2;

function cellLand(height: Float32Array, i: number): boolean {
  return height[i]! >= SEA_LEVEL;
}

function buildShoreField(world: World): ShoreField {
  const { height } = world;
  const dist = new Float32Array(GRID * GRID);
  dist.fill(INF);

  for (let iz = 0; iz < GRID; iz++) {
    for (let ix = 0; ix < GRID; ix++) {
      const k = iz * GRID + ix;
      const land = cellLand(height, k);
      const left = ix > 0 ? cellLand(height, k - 1) : land;
      const right = ix < GRID - 1 ? cellLand(height, k + 1) : land;
      const down = iz > 0 ? cellLand(height, k - GRID) : land;
      const up = iz < GRID - 1 ? cellLand(height, k + GRID) : land;
      if (land !== left || land !== right || land !== down || land !== up) dist[k] = 0;
    }
  }

  const relax = (k: number, n: number, step: number) => {
    const cand = dist[n]! + step;
    if (cand < dist[k]!) dist[k] = cand;
  };

  for (let iz = 0; iz < GRID; iz++) {
    for (let ix = 0; ix < GRID; ix++) {
      const k = iz * GRID + ix;
      if (ix > 0) relax(k, k - 1, 1);
      if (iz > 0) relax(k, k - GRID, 1);
      if (ix > 0 && iz > 0) relax(k, k - GRID - 1, DIAG);
      if (ix < GRID - 1 && iz > 0) relax(k, k - GRID + 1, DIAG);
    }
  }
  for (let iz = GRID - 1; iz >= 0; iz--) {
    for (let ix = GRID - 1; ix >= 0; ix--) {
      const k = iz * GRID + ix;
      if (ix < GRID - 1) relax(k, k + 1, 1);
      if (iz < GRID - 1) relax(k, k + GRID, 1);
      if (ix < GRID - 1 && iz < GRID - 1) relax(k, k + GRID + 1, DIAG);
      if (ix > 0 && iz < GRID - 1) relax(k, k + GRID - 1, DIAG);
    }
  }

  for (let k = 0; k < dist.length; k++) dist[k] = dist[k]! * CELL;
  return { dist };
}

export function shoreField(world: World): ShoreField {
  const hit = fields.get(world);
  if (hit) return hit;
  const built = buildShoreField(world);
  fields.set(world, built);
  return built;
}

function sampleDist(dist: Float32Array, x: number, z: number): number {
  const gx = clamp((x + HALF) / CELL, 0, GRID - 1.001);
  const gz = clamp((z + HALF) / CELL, 0, GRID - 1.001);
  const ix = gx | 0;
  const iz = gz | 0;
  const fx = gx - ix;
  const fz = gz - iz;
  const i = iz * GRID + ix;
  const d00 = dist[i]!;
  const d10 = dist[i + 1]!;
  const d01 = dist[i + GRID]!;
  const d11 = dist[i + GRID + 1]!;
  return d00 + fx * (d10 - d00) + fz * (d01 - d00) + fx * fz * (d00 - d10 - d01 + d11);
}

/** Cheap bilinear lookup of the precomputed waterline distance field. */
export function sampleShore(world: World, x: number, z: number): ShoreSample {
  const { dist } = shoreField(world);
  const distance = sampleDist(dist, x, z);
  const e = CELL;
  const dx = sampleDist(dist, x + e, z) - sampleDist(dist, x - e, z);
  const dz = sampleDist(dist, x, z + e) - sampleDist(dist, x, z - e);
  const len = Math.hypot(dx, dz);
  if (len < 1e-5) return { distance, dirX: 0, dirZ: 0 };
  // Distance grows away from the waterline, so the shore lies down the gradient.
  return { distance, dirX: -dx / len, dirZ: -dz / len };
}

function boxContains(b: World["boxes"][number], x: number, y: number, z: number, pad: number): boolean {
  const dx = x - b.x;
  const dz = z - b.z;
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  const u = dx * c - dz * s;
  const v = dx * s + dz * c;
  return Math.abs(u) <= b.w * 0.5 + pad && Math.abs(v) <= b.d * 0.5 + pad && y >= b.y - 0.4 && y <= b.y + b.h + 0.4;
}

/**
 * How much city fabric sits between the listener and the nearest shore.
 * 0 is open air; 1 is fully blocked. Cheap: a short march, city boxes only.
 */
export function shoreOcclusion(world: World, x: number, y: number, z: number, shore: ShoreSample): number {
  const city = world.city;
  const fromCity = Math.hypot(x - city.x, z - city.z);
  if (fromCity > city.radius + 90) return 0;
  const reach = Math.min(80, Math.max(8, shore.distance));
  const steps = 10;
  let hits = 0;
  const solids = world.boxes;
  for (let i = 1; i <= steps; i++) {
    const t = (i / steps) * reach;
    const px = x + shore.dirX * t;
    const pz = z + shore.dirZ * t;
    const py = y + 1.4;
    for (const b of solids) {
      if (!b.solid || b.h < 2.2) continue;
      if (Math.hypot(b.x - city.x, b.z - city.z) > city.radius + 20) continue;
      if (boxContains(b, px, py, pz, 0.6)) {
        hits++;
        break;
      }
    }
  }
  const street = clamp01((city.radius + 40 - fromCity) / 80) * 0.28;
  return clamp01(hits / 4 + street);
}

/** Ground height used for cliff falloff, never the camera boom. */
export function shoreGroundHeight(world: World, x: number, z: number): number {
  return Math.max(SEA_LEVEL, terrainHeight(world.height, x, z));
}
