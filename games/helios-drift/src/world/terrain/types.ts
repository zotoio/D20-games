import type { Noise3 } from "../noise3.ts";

export interface TerrainOut {
  /** Metres above the body's radius. */
  h: number;
  /** 0 to 1. How much of the biome's emissive ground colour shows. */
  glow: number;
  /** 0 to 1. How much of the accent colour shows. */
  accent: number;
}

export interface TerrainIn {
  n: Noise3;
  /** Cosine of the angle to the star at noon, for worlds that never turn. */
  sun: number;
}

/** Shapes one biome. The point is on the sphere, in metres from the body's centre. */
export type TerrainFn = (x: number, y: number, z: number, i: TerrainIn, out: TerrainOut) => void;

/** Eases from 0 at `a` to 1 at `b`, whichever of them is larger. */
export const step = (a: number, b: number, x: number): number => {
  const k = (x - a) / (b - a);
  const t = k <= 0 ? 0 : k >= 1 ? 1 : k;
  return t * t * (3 - 2 * t);
};
