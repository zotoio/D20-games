import type { TerrainFn } from "./types.ts";

/** The Shards have no ground. Their rocks come from world/asteroids.ts. */
export const shards: TerrainFn = (_x, _y, _z, _i, out) => {
  out.h = out.glow = out.accent = 0;
};
