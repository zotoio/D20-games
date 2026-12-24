import { SeededRng } from "@demos/core";
import { BIOMES, type BiomeId } from "../content/biomes/index.ts";
import type { CommodityId } from "../content/commodities.ts";
import { dist, type V3 } from "./vec.ts";

export interface Rock {
  id: string;
  pos: V3;
  /** Metres. */
  r: number;
  /** Which of the rock shapes. */
  shape: number;
  spin: number;
  axis: V3;
  item: CommodityId | null;
  units: number;
}

export const ROCK_SHAPES = 5;

/** A field of rocks in a flat disc. `clear` keeps balls of space empty for stations and wrecks. */
export function rockField(seed: number, label: string, biome: BiomeId, count: number, reach: number, clear: readonly { pos: V3; r: number }[]): Rock[] {
  const rng = new SeededRng(seed).fork(label);
  const pool = BIOMES[biome].deposits.flatMap((d) => Array.from({ length: d.weight }, () => d));
  const out: Rock[] = [];
  // Rocks bunch up, which leaves lanes to fly through and corners to hide in.
  const knots = Array.from({ length: Math.ceil(count / 26) }, () => ({ x: rng.range(-1, 1) * reach, y: rng.range(-0.12, 0.12) * reach, z: rng.range(-1, 1) * reach }));
  for (let i = 0; i < count; i++) {
    const k = rng.pick(knots);
    const spread = reach * 0.16;
    const big = rng.chance(0.06);
    const r = big ? rng.range(70, 170) : 6 + rng.next() ** 2.4 * 44;
    const loose = rng.chance(0.3);
    const pos = loose ? { x: rng.range(-1, 1) * reach, y: rng.range(-0.14, 0.14) * reach, z: rng.range(-1, 1) * reach } : { x: k.x + gauss(rng) * spread, y: k.y + gauss(rng) * spread * 0.35, z: k.z + gauss(rng) * spread };
    if (clear.some((c) => dist(c.pos, pos) < c.r + r) || out.some((o) => dist(o.pos, pos) < (o.r + r) * 1.1)) continue;
    const ore = rng.chance(0.62) ? rng.pick(pool) : null;
    out.push({ id: `r${i}`, pos, r, shape: rng.int(0, ROCK_SHAPES - 1), spin: rng.range(-0.05, 0.05), axis: { x: rng.range(-1, 1), y: rng.range(-1, 1), z: rng.range(-1, 1) }, item: ore?.item ?? null, units: ore ? Math.round(rng.range(...ore.units) * Math.min(3, 0.6 + r / 26)) : 0 });
  }
  return out;
}

const gauss = (rng: SeededRng): number => (rng.next() + rng.next() + rng.next() - 1.5) / 1.5;
