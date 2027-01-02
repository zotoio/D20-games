import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;

/** Belt-fed heavy gun. Same day-1 materials and grip spacing as the rifle. */
export const hmg: WeaponModel = {
  muzzle: [0, 0.02, -0.62],
  sight: [0, 0.108, 0.18],
  support: [0, -0.04, -0.26],
  grip: 0.062,
  build(w, { add, mag, slide, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.28, -0.02], [-0.28, 0.05], [0.12, 0.056], [0.2, 0.03], [0.34, 0.01], [0.34, -0.08], [0.28, -0.09], [0.16, -0.03], [0.1, -0.03], [0.08, -0.14], [0.03, -0.14], [0.03, -0.036]], 0.058, PAL.graphite, [0, 0, 0], turn, 0.007);
      k.box(0.07, 0.055, 0.28, PAL.bone, [0, 0.024, -0.12], undefined, 0.008);
      k.cyl(0.016, 0.016, 0.28, S, [0, 0.02, -0.46], [Math.PI / 2, 0, 0], 12);
      k.cyl(0.024, 0.024, 0.08, D, [0, 0.02, -0.58], [Math.PI / 2, 0, 0], 12);
      for (let i = 0; i < 6; i++) k.box(0.064, 0.008, 0.012, D, [0, 0.058, -0.22 + i * 0.028], undefined, 0.002);
      k.box(0.05, 0.018, 0.16, G, [0.04, -0.01, 0.02], undefined, 0.003);
      k.box(0.008, 0.016, 0.01, PAL.ember, [0, 0.07, -0.5]);
      k.box(0.022, 0.014, 0.34, G, [0, 0.068, -0.12], undefined, 0.003);
      for (let i = 0; i < 10; i++) k.box(0.028, 0.006, 0.01, D, [0, 0.076, -0.26 + i * 0.026], undefined, 0.001);
      k.cyl(0.02, 0.02, 0.05, D, [0, 0.02, -0.34], [Math.PI / 2, 0, 0], 10);
      for (const s of [-1, 1]) k.box(0.006, 0.014, 0.08, PAL.humanDeep, [s * 0.03, 0.034, -0.06], undefined, 0.001);
    });
    add(w.day1Gun, "mag", (k) => {
      k.box(0.05, 0.08, 0.1, PAL.steel, [0.02, -0.08, 0.02], undefined, 0.005);
      for (let i = 0; i < 5; i++) k.box(0.012, 0.01, 0.018, 0xc4a15a, [0.04, -0.05, -0.02 + i * 0.02], undefined, 0.002);
    }, mag);
    add(w.day1Gun, "slide", (k) => k.box(0.014, 0.014, 0.06, S, [0.036, 0.04, 0.06], undefined, 0.003), slide);
    add(w.glow.human, "lit", (k) => k.box(0.002, 0.004, 0.12, 0xffffff, [0.032, 0.014, -0.12]).box(0.002, 0.004, 0.12, 0xffffff, [-0.032, 0.014, -0.12]));
  },
};
