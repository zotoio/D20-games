import { step, type TerrainFn } from "./types.ts";

/** Levelled city plates, broken by craters that still glow. */
export const wasteland: TerrainFn = (x, y, z, { n }, out) => {
  const base = n.fbm(x, y, z, 12_000, 3);
  const block = n.fbm(x, y, z, 1700, 2);
  let h = base * 130 + 20 + n.ridged(x, y, z, 5400, 3) ** 3 * 520 * step(0.05, 0.6, base);
  h += Math.round(block * 5) * 5 + n.fbm(x, y, z, 240, 2) * 5;
  const c = n.cell(x, y, z, 1500);
  const rim = 0.12 + c.id * 0.16;
  let glow = 0;
  if (c.d < rim * 1.6) {
    const t = c.d / rim;
    const depth = 210 * rim;
    h += t < 1 ? (t * t - 1) * depth + depth * 0.4 * step(0.7, 1, t) : depth * 0.4 * step(1.6, 1, t);
    glow = step(0.75, 0.1, t) * step(0.3, 0.55, c.id);
  }
  h += n.fbm(x, y, z, 30, 2) * 1.2;
  out.h = h;
  out.accent = Math.max(glow * 0.8, step(0.3, 0.7, n.fbm(x, y, z + 500, 260, 2)) * 0.6);
  out.glow = glow * (0.55 + 0.6 * n.get(x / 26, y / 26, z / 26));
};
