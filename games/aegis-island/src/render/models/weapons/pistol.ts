import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;
const Z: [number, number, number] = [Math.PI / 2, 0, 0];

/** Compact sidearm in the same day-1 kit language as the rifle. */
export const pistol: WeaponModel = {
  muzzle: [0, 0.016, -0.16],
  sight: [0, 0.05, 0.2],
  support: [-0.012, -0.125, 0.045],
  grip: 0.058,
  build(w, { add, mag, slide, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.14, -0.012], [-0.14, 0.004], [0.1, 0.004], [0.108, -0.012], [0.094, -0.03], [0.078, -0.135], [0.03, -0.135], [0.03, -0.03], [-0.03, -0.026], [-0.12, -0.022]], 0.03, D, [0, 0, 0], turn, 0.004);
      k.box(0.01, 0.006, 0.06, D, [0, -0.058, -0.002], undefined, 0.002).box(0.01, 0.034, 0.007, D, [0, -0.042, -0.032], [0.2, 0, 0], 0.002).box(0.006, 0.02, 0.006, S, [0, -0.038, 0.008], [-0.3, 0, 0], 0.001);
      k.cyl(0.008, 0.008, 0.05, S, [0, 0.016, -0.135], Z, 12).cyl(0.005, 0.005, 0.004, 0x050505, [0, 0.016, -0.16], Z, 10);
      k.box(0.032, 0.012, 0.08, G, [0, -0.012, -0.09], undefined, 0.003);
    });
    add(w.day1Gun, "mag", (k) => k.box(0.024, 0.1, 0.04, PAL.steel, [0, -0.085, 0.055], [0.1, 0, 0], 0.004).box(0.032, 0.012, 0.054, D, [0, -0.14, 0.055], undefined, 0.003), mag);
    add(w.day1Gun, "slide", (k) => {
      k.box(0.034, 0.032, 0.25, PAL.bone, [0, 0.018, -0.02], undefined, 0.006);
      for (let i = 0; i < 5; i++) k.box(0.036, 0.022, 0.004, D, [0, 0.018, 0.06 + i * 0.009], undefined, 0.001);
      k.box(0.014, 0.004, 0.2, D, [0, 0.035, -0.02], undefined, 0.001);
      k.box(0.006, 0.01, 0.01, PAL.ember, [0, 0.04, -0.13], undefined, 0.001);
      for (const s of [-1, 1]) k.box(0.008, 0.01, 0.012, D, [s * 0.01, 0.04, 0.09], undefined, 0.001).box(0.002, 0.008, 0.05, PAL.humanDeep, [s * 0.0175, 0.02, -0.06], undefined, 0.0005);
    }, slide);
    add(w.glow.human, "lit", (k) => k.box(0.002, 0.003, 0.05, 0xffffff, [-0.0165, -0.012, -0.09], undefined, 0.0005));
  },
};
