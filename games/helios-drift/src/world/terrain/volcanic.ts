import { step, type TerrainFn } from "./types.ts";

/** Basalt ranges between lava plains, stepped where old flows froze over each other. */
export const volcanic: TerrainFn = (x, y, z, { n }, out) => {
  const base = n.fbm(x, y, z, 13_000, 3);
  const range = step(-0.05, 0.5, base);
  const ridge = n.ridged(x, y, z, 5200, 4);
  const hills = n.fbm(x + 900, y, z, 760, 3);
  let h = base * 210 + 26 + ridge * ridge * 1150 * range + hills * (16 + 46 * range);
  const terrace = 22;
  const k = h / terrace;
  const f = k - Math.floor(k);
  h = (Math.floor(k) + step(0.25, 0.95, f)) * terrace * 0.55 + h * 0.45;
  h += n.fbm(x, y, z, 58, 2) * 2.2;
  const crack = Math.abs(n.get(x / 190, y / 190, z / 190)) + Math.max(0, h + 14) * 0.004;
  out.h = h;
  out.glow = step(0.05, 0.005, crack) * 0.9 + step(-22, -35, h);
  out.accent = step(0.15, 0.6, n.fbm(x, y - 400, z, 420, 2));
};
