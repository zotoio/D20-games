import { step, type TerrainFn } from "./types.ts";

/** Smooth glaciers over a cratered crust, with blue ice showing where the snow has gone. */
export const crystal: TerrainFn = (x, y, z, { n }, out) => {
  const base = n.fbm(x, y, z, 11_000, 3);
  const ridge = n.ridged(x, y, z, 4300, 3);
  let h = base * 170 + ridge * ridge * ridge * 760 * step(-0.1, 0.5, base) + n.fbm(x, y, z, 620, 3) * 24;
  const c = n.cell(x, y, z, 2600);
  const rim = 0.16 + c.id * 0.17;
  if (c.d < rim * 1.7) {
    const t = c.d / rim;
    h += t < 1 ? (t * t - 1) * 120 * rim * 3 + 46 * rim * 3 * step(0.7, 1, t) : 46 * rim * 3 * step(1.7, 1, t);
  }
  const flow = n.get(x / 330 + base * 3, y / 330, z / 330);
  h += Math.abs(flow) * 6 + n.fbm(x, y, z, 44, 2) * 1.1;
  out.h = h;
  out.accent = step(0.22, 0.02, Math.abs(flow)) * 0.8;
  out.glow = step(0.05, 0, Math.abs(flow)) * 0.6;
};
