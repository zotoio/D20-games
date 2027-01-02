import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;
const Z: [number, number, number] = [Math.PI / 2, 0, 0];

/** Belt-fed heavy gun. Same day-1 materials and grip spacing as the rifle. */
export const hmg: WeaponModel = {
  muzzle: [0, 0.02, -0.66],
  sight: [0, 0.11, 0.2],
  support: [0, -0.045, -0.24],
  grip: 0.06,
  build(w, { add, mag, slide, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.3, -0.03], [-0.3, 0.05], [-0.26, 0.066], [0.14, 0.066], [0.18, 0.035], [0.3, 0.02], [0.31, -0.09], [0.27, -0.09], [0.17, -0.035], [0.1, -0.03], [0.078, -0.135], [0.03, -0.135], [0.03, -0.04]], 0.066, D, [0, 0, 0], turn, 0.008);
      k.box(0.078, 0.03, 0.24, PAL.olive, [0, 0.058, -0.04], undefined, 0.008).box(0.076, 0.07, 0.16, PAL.bone, [0, 0.016, -0.23], undefined, 0.01);
      for (let i = 0; i < 5; i++) k.box(0.08, 0.012, 0.014, D, [0, 0.024, -0.29 + i * 0.028], undefined, 0.002);
      k.cyl(0.026, 0.026, 0.2, G, [0, 0.02, -0.41], Z, 16);
      for (let i = 0; i < 6; i++) k.cyl(0.03, 0.03, 0.012, D, [0, 0.02, -0.33 - i * 0.032], Z, 16);
      k.cyl(0.014, 0.014, 0.14, S, [0, 0.02, -0.56], Z, 12).cyl(0.022, 0.02, 0.06, D, [0, 0.02, -0.63], Z, 12).cyl(0.012, 0.012, 0.004, 0x050505, [0, 0.02, -0.661], Z, 10);
      k.cyl(0.01, 0.01, 0.18, D, [0, -0.016, -0.4], Z, 10);
      k.box(0.016, 0.012, 0.12, D, [0.0, 0.082, -0.22], undefined, 0.004).box(0.012, 0.03, 0.012, D, [0, 0.066, -0.27], undefined, 0.002).box(0.012, 0.03, 0.012, D, [0, 0.066, -0.17], undefined, 0.002);
      k.box(0.008, 0.04, 0.01, D, [0, 0.06, -0.52], undefined, 0.002).box(0.008, 0.008, 0.01, PAL.ember, [0, 0.084, -0.52], undefined, 0.001);
      for (const s of [-1, 1]) k.box(0.008, 0.024, 0.012, D, [s * 0.014, 0.085, 0.06], undefined, 0.002);
    });
    add(w.day1Gun, "mag", (k) => {
      k.box(0.07, 0.1, 0.12, PAL.olive, [-0.06, -0.07, -0.07], undefined, 0.008).box(0.074, 0.014, 0.124, D, [-0.06, -0.03, -0.07], undefined, 0.003);
      for (let i = 0; i < 6; i++) k.cyl(0.006, 0.006, 0.07, 0xc9a04e, [-0.042 - i * 0.006, 0.036 - i * 0.011, -0.07], Z, 8);
    }, mag);
    add(w.day1Gun, "slide", (k) => k.box(0.014, 0.014, 0.06, S, [0.04, 0.03, 0.04], undefined, 0.003), slide);
    add(w.glow.human, "lit", (k) => k.box(0.002, 0.004, 0.1, 0xffffff, [-0.0385, -0.004, -0.23], undefined, 0.0005));
  },
};
