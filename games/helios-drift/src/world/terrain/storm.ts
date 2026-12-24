import { step, type TerrainFn } from "./types.ts";

/** Wind-cut mesas over dune seas. Glass runs where lightning keeps landing. */
export const storm: TerrainFn = (x, y, z, { n }, out) => {
  const base = n.fbm(x, y, z, 10_000, 3);
  const block = n.fbm(x, y, z, 2300, 3);
  const mesa = step(0.12, 0.2, block) * 130 + step(0.34, 0.41, block) * 110 + step(0.56, 0.62, block) * 90;
  const warp = n.get(x / 900, y / 900, z / 900) * 260;
  const dune = Math.abs(Math.sin((x * 0.7 + z * 0.5 + y * 0.45 + warp) / 58));
  let h = base * 150 + 20 + mesa + n.fbm(x, y, z, 380, 2) * 10;
  h += (1 - dune) * 7 * (1 - step(20, 120, mesa));
  h += n.fbm(x, y, z, 36, 2) * 0.9;
  const vein = Math.abs(n.fbm(x + 77, y, z, 310, 2));
  out.h = h;
  out.accent = step(0.07, 0.02, vein);
  out.glow = step(0.035, 0.004, vein) * 0.7;
};
