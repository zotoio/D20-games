import { step, type TerrainFn } from "./types.ts";

/** Fused glass flats by day, canyons along the dusk, ridged ice by night. */
export const twilight: TerrainFn = (x, y, z, { n, sun }, out) => {
  const day = step(0.12, 0.5, sun);
  const night = step(-0.1, -0.45, sun);
  const base = n.fbm(x, y, z, 11_000, 3);
  const canyon = Math.abs(n.fbm(x, y, z, 4200, 3));
  const ridge = n.ridged(x, y, z, 3600, 3);
  let h = base * 220 + 60 + ridge * ridge * 640 * (1 - day * 0.8) * step(-0.2, 0.4, base);
  h -= step(0.09, 0.02, canyon) * 120 * (1 - day);
  h += n.fbm(x, y, z, 470, 3) * 26 * (1 - day * 0.75);
  h += n.fbm(x, y, z, 40, 2) * 1.6 * (1 - day * 0.7);
  out.h = h;
  // Night ice and day glass share the accent colour, which the two lights tell apart.
  out.accent = Math.max(night, day * step(0.0, 0.5, n.fbm(x, y, z, 900, 2)) * 0.6);
  out.glow = day * step(0.05, 0.0, Math.abs(n.get(x / 240, y / 240, z / 240)));
};
