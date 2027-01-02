import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;

/** Compact sidearm in the same day-1 kit language as the rifle. Hands and the rifle mesh stay untouched. */
export const pistol: WeaponModel = {
  muzzle: [0, 0.018, -0.22],
  sight: [0, 0.072, 0.08],
  support: [0.012, -0.042, -0.04],
  grip: 0.042,
  build(w, { add, mag, slide, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.08, -0.01], [-0.08, 0.028], [0.06, 0.03], [0.1, 0.012], [0.12, -0.02], [0.1, -0.11], [0.055, -0.11], [0.05, -0.028], [0.02, -0.03]], 0.034, PAL.graphite, [0, 0, 0], turn, 0.005);
      k.box(0.038, 0.028, 0.12, PAL.bone, [0, 0.016, -0.04], undefined, 0.005);
      k.cyl(0.007, 0.007, 0.09, S, [0, 0.018, -0.16], [Math.PI / 2, 0, 0], 10);
      k.box(0.028, 0.01, 0.05, G, [0, 0.04, 0.02], undefined, 0.002);
      k.box(0.006, 0.012, 0.008, PAL.ember, [0, 0.048, -0.07]);
      k.box(0.03, 0.008, 0.04, D, [0, 0.046, 0.04], undefined, 0.002);
      for (const s of [-1, 1]) k.cyl(0.003, 0.003, 0.006, S, [s * 0.016, 0.05, 0.05], [0, 0, Math.PI / 2], 6);
      k.box(0.018, 0.006, 0.07, G, [0, -0.012, -0.08], undefined, 0.002);
    });
    add(w.day1Gun, "mag", (k) => k.box(0.022, 0.07, 0.032, PAL.steel, [0, -0.07, 0.03], [0.08, 0, 0], 0.004), mag);
    add(w.day1Gun, "slide", (k) => k.box(0.036, 0.022, 0.14, D, [0, 0.028, -0.02], undefined, 0.004).box(0.01, 0.01, 0.03, S, [0.02, 0.03, 0.04], undefined, 0.002), slide);
    add(w.glow.human, "lit", (k) => k.box(0.002, 0.003, 0.05, 0xffffff, [0.02, 0.01, -0.04]));
  },
};
