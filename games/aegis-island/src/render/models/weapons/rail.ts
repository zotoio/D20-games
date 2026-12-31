import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const G = 0x5d6770;

/** Day-1 Longshore Rail Lance, restored from 9ac504a4. */
export const rail: WeaponModel = {
  muzzle: [0, 0.019, -0.84],
  sight: [0, 0.1, 0.24],
  support: [0, -0.05, -0.2],
  grip: 0.075,
  build(w, { add, mag, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.24, -0.02], [-0.24, 0.05], [0.18, 0.056], [0.36, 0.03], [0.36, -0.08], [0.32, -0.08], [0.18, -0.02], [0.12, -0.03], [0.09, -0.14], [0.045, -0.14], [0.045, -0.036], [-0.1, -0.05]], 0.05, 0x384047, [0, 0, 0], turn, 0.007);
      for (const y of [0.044, -0.006]) k.box(0.03, 0.016, 0.62, PAL.bone, [0, y, -0.5], undefined, 0.004).box(0.02, 0.008, 0.6, D, [0, y + (y > 0 ? -0.012 : 0.012), -0.5], undefined, 0.002);
      for (let i = 0; i < 6; i++) k.box(0.052, 0.076, 0.022, G, [0, 0.019, -0.26 - i * 0.095], undefined, 0.006).torus(0.034, 0.005, PAL.rust, [0, 0.019, -0.305 - i * 0.095], undefined, 14);
      k.cyl(0.021, 0.021, 0.2, D, [0, 0.1, 0.02], [Math.PI / 2, 0, 0], 16).cyl(0.028, 0.022, 0.05, D, [0, 0.1, -0.09], [Math.PI / 2, 0, 0], 16).cyl(0.025, 0.021, 0.04, D, [0, 0.1, 0.13], [Math.PI / 2, 0, 0], 16).box(0.02, 0.04, 0.03, G, [0, 0.07, 0.06], undefined, 0.004).box(0.02, 0.04, 0.03, G, [0, 0.07, -0.03], undefined, 0.004);
    });
    add(w.day1Gun, "mag", (k) => k.cyl(0.026, 0.026, 0.09, PAL.steel, [0, -0.062, -0.12], [Math.PI / 2, 0, 0], 14), mag);
    add(w.glow.human, "lit", (k) => k.box(0.012, 0.014, 0.56, 0xffffff, [0, 0.019, -0.5]).box(0.002, 0.012, 0.1, 0xffffff, [-0.028, 0.03, 0.02]));
    add(w.day1Glass, "lens", (k) => k.cyl(0.019, 0.019, 0.004, 0xffffff, [0, 0.1, 0.151], [Math.PI / 2, 0, 0], 16));
  },
};
