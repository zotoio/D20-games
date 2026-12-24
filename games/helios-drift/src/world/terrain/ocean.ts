import { step, type TerrainFn } from "./types.ts";

/** Flat sea ice broken into plates. The fissures between them go down to open water. */
export const ocean: TerrainFn = (x, y, z, { n }, out) => {
  const rock = step(0.3, 0.62, n.fbm(x, y, z, 12_000, 3));
  const ridge = n.ridged(x, y, z, 3900, 4);
  const plates = Math.abs(n.fbm(x, y, z, 2700, 2));
  const pressure = step(0.13, 0.045, plates) * step(0.02, 0.05, plates);
  let h = 3 + n.fbm(x, y, z, 1500, 2) * 7 + pressure * (9 + 7 * n.get(x / 90, y / 90, z / 90));
  h += rock * ridge * ridge * 820;
  const fissure = step(0.022, 0.012, plates) * (1 - rock);
  h -= fissure * 58;
  h += n.fbm(x, y, z, 34, 2) * 0.8 * (1 - fissure);
  out.h = h;
  out.accent = step(0.07, 0.02, plates) * (1 - rock);
  out.glow = step(0.03, 0.016, plates) * (1 - rock);
};
