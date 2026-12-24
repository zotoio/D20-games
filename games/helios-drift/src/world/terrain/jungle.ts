import { step, type TerrainFn } from "./types.ts";

/** Rolling lowland cut by black rivers, with karst towers standing out of the canopy. */
export const jungle: TerrainFn = (x, y, z, { n }, out) => {
  const base = n.fbm(x, y, z, 9000, 3);
  const karst = step(0.3, 0.46, n.fbm(x, y, z, 1150, 2)) * step(-0.2, 0.25, base);
  const river = Math.abs(n.fbm(x, y + 3000, z, 3400, 3));
  let h = base * 190 + 34 + n.fbm(x, y, z, 520, 3) * 26;
  h -= step(0.075, 0.0, river) * (h + 46);
  h += karst * (170 + 90 * n.get(x / 260, y / 260, z / 260));
  h += n.fbm(x, y, z, 40, 2) * 1.5;
  const patch = n.fbm(x, y, z - 700, 130, 2);
  out.h = h;
  out.accent = step(0.2, 0.65, patch);
  out.glow = step(0.45, 0.95, patch) * step(0.6, 0.1, karst);
};
