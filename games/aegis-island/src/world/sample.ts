import { clamp, segDist } from "@demos/core";
import { BIOME_IDS, type BiomeId } from "../content/biomes.ts";
import { CELL, GRID, HALF, ROAD_BIAS, ROAD_SPAN, type World } from "./types.ts";

/** Height of the rendered triangle at x,z, so physics and visuals agree exactly at LOD 0. */
export function terrainHeight(height: Float32Array, x: number, z: number): number {
  const gx = clamp((x + HALF) / CELL, 0, GRID - 1.001);
  const gz = clamp((z + HALF) / CELL, 0, GRID - 1.001);
  const ix = gx | 0;
  const iz = gz | 0;
  const fx = gx - ix;
  const fz = gz - iz;
  const i = iz * GRID + ix;
  const h10 = height[i + 1]!;
  const h01 = height[i + GRID]!;
  if (fx + fz <= 1) {
    const h00 = height[i]!;
    return h00 + fx * (h10 - h00) + fz * (h01 - h00);
  }
  const h11 = height[i + GRID + 1]!;
  return h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
}

export function terrainNormal(height: Float32Array, x: number, z: number): { x: number; y: number; z: number } {
  const e = CELL;
  const dx = terrainHeight(height, x + e, z) - terrainHeight(height, x - e, z);
  const dz = terrainHeight(height, x, z + e) - terrainHeight(height, x, z - e);
  const len = Math.hypot(dx, 2 * e, dz);
  return { x: -dx / len, y: (2 * e) / len, z: -dz / len };
}

function cellIndex(x: number, z: number): number {
  const ix = clamp(Math.round((x + HALF) / CELL), 0, GRID - 1);
  const iz = clamp(Math.round((z + HALF) / CELL), 0, GRID - 1);
  return iz * GRID + ix;
}

export function biomeAt(world: World, x: number, z: number): BiomeId {
  return BIOME_IDS[world.biome[cellIndex(x, z)]!]!;
}

/** Signed distance to the nearest road edge in metres. Negative means on the road. Saturates at 24. */
export function roadDistance(world: World, x: number, z: number): number {
  return (world.splatB[cellIndex(x, z) * 4 + 2]! / 255) * ROAD_SPAN - ROAD_BIAS;
}

/** True when a circle touches any road surface. Exact, so world generation can use it before the splat maps exist. */
export function touchesRoad(world: Pick<World, "roads">, x: number, z: number, radius: number): boolean {
  return world.roads.some((r) =>
    r.points.some((b, i) => {
      const a = r.points[i - 1];
      return !!a && segDist(x, z, a.x, a.z, b.x, b.z).d < radius + r.halfWidth;
    }),
  );
}

export interface CaveSample {
  sd: number;
  floor: number;
  ceil: number;
}

const TUNNEL_HEIGHT = 6.5;

/** Analytic 2D cave query. `sd` is negative inside the walkable footprint. */
export function caveSample(world: Pick<World, "caveNodes" | "caveEdges" | "highland">, x: number, z: number, out: CaveSample): CaveSample {
  out.sd = 1e9;
  out.floor = 0;
  out.ceil = 0;
  const { caveNodes: nodes, caveEdges: edges, highland } = world;
  if (Math.abs(x - highland.x) > 240 || Math.abs(z - highland.z) > 240) return out;
  for (const n of nodes) {
    if (n.r <= 0) continue;
    const d = Math.hypot(x - n.x, z - n.z);
    const sd = d - n.r;
    if (sd < out.sd) {
      out.sd = sd;
      out.floor = n.floor;
      const k = Math.min(1, d / n.r);
      out.ceil = n.floor + TUNNEL_HEIGHT + (n.height - TUNNEL_HEIGHT) * Math.sqrt(1 - k * k);
    }
  }
  for (const e of edges) {
    const a = nodes[e.a]!;
    const b = nodes[e.b]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    // The footprint starts just outside the mouth, before the 2 m terrain grid begins to climb.
    if (e.mouth && ((x - a.x) * dx + (z - a.z) * dz) / len < -3) continue;
    const { d, t } = segDist(x, z, a.x, a.z, b.x, b.z);
    const sd = d - e.r;
    if (sd < out.sd) {
      out.sd = sd;
      const run = Math.max(1, len - a.r - b.r);
      const k = clamp((t * len - a.r) / run, 0, 1);
      out.floor = a.floor + (b.floor - a.floor) * k;
      out.ceil = out.floor + TUNNEL_HEIGHT;
    }
  }
  return out;
}
