import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;

/** Tank-fed flamethrower. Same day-1 kit language; existing hands and rifle stay as they are. */
export const flame: WeaponModel = {
  muzzle: [0, 0.016, -0.58],
  sight: [0, 0.09, 0.16],
  support: [0, -0.038, -0.22],
  grip: 0.06,
  build(w, { add, mag, slide, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.22, -0.016], [-0.22, 0.04], [0.1, 0.044], [0.18, 0.02], [0.3, 0.0], [0.3, -0.08], [0.24, -0.085], [0.14, -0.028], [0.09, -0.03], [0.07, -0.13], [0.028, -0.13], [0.03, -0.034]], 0.05, PAL.graphite, [0, 0, 0], turn, 0.006);
      k.cyl(0.028, 0.028, 0.22, 0x6a4030, [0.05, -0.02, 0.12], [Math.PI / 2, 0, 0], 12);
      k.cyl(0.012, 0.012, 0.32, S, [0, 0.016, -0.4], [Math.PI / 2, 0, 0], 10);
      k.cyl(0.018, 0.014, 0.06, D, [0, 0.016, -0.55], [Math.PI / 2, 0, 0], 10);
      k.box(0.04, 0.02, 0.1, G, [0, 0.05, -0.08], undefined, 0.003);
      k.box(0.01, 0.014, 0.01, PAL.ember, [0, 0.062, -0.48]);
      k.cyl(0.016, 0.016, 0.08, D, [0.05, -0.02, 0.22], [Math.PI / 2, 0, 0], 10);
      k.box(0.018, 0.01, 0.22, G, [0, 0.052, -0.12], undefined, 0.002);
      for (let i = 0; i < 6; i++) k.box(0.022, 0.005, 0.01, D, [0, 0.058, -0.2 + i * 0.028], undefined, 0.001);
      k.cyl(0.01, 0.008, 0.04, S, [0, 0.016, -0.52], [Math.PI / 2, 0, 0], 8);
    });
    add(w.day1Gun, "mag", (k) => k.cyl(0.03, 0.03, 0.16, 0x8a5236, [0.055, -0.04, 0.08], [0, 0, Math.PI / 2], 12), mag);
    add(w.day1Gun, "slide", (k) => k.box(0.012, 0.012, 0.04, S, [0.03, 0.034, 0.04], undefined, 0.002), slide);
    add(w.glow.loot, "lit", (k) => k.box(0.002, 0.016, 0.004, 0xffffff, [-0.028, 0.02, 0.02]));
  },
};
