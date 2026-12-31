import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;

/** Day-1 Breaker Scattergun, restored from 9ac504a4. */
export const scatter: WeaponModel = {
  muzzle: [0, 0.034, -0.57],
  sight: [0, 0.092, 0.2],
  support: [0, -0.035, -0.32],
  grip: 0.058,
  build(w, { add, slide, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.2, -0.03], [-0.2, 0.05], [0.12, 0.054], [0.16, 0.03], [0.34, 0.0], [0.34, -0.1], [0.3, -0.1], [0.15, -0.03], [0.1, -0.03], [0.07, -0.13], [0.025, -0.13], [0.03, -0.036]], 0.056, 0x3a2f28, [0, 0, 0], turn, 0.007);
      k.box(0.064, 0.05, 0.24, G, [0, 0.022, -0.06], undefined, 0.01);
      k.cyl(0.017, 0.017, 0.42, D, [0.0165, 0.034, -0.36], [Math.PI / 2, 0, 0], 12).cyl(0.017, 0.017, 0.42, D, [-0.0165, 0.034, -0.36], [Math.PI / 2, 0, 0], 12).box(0.076, 0.044, 0.03, S, [0, 0.034, -0.53], undefined, 0.006).box(0.072, 0.012, 0.3, S, [0, 0.058, -0.33], undefined, 0.003);
      for (let i = 0; i < 7; i++) k.box(0.07, 0.016, 0.01, D, [0, 0.058, -0.22 - i * 0.035], undefined, 0.002);
      k.box(0.008, 0.016, 0.01, PAL.ember, [0, 0.074, -0.51]).box(0.024, 0.016, 0.012, D, [0, 0.066, 0.06], undefined, 0.002);
      for (let i = 0; i < 4; i++) k.cyl(0.0105, 0.0105, 0.05, 0x9c4a2a, [0.041, 0.02 - i * 0.0, -0.02 + i * 0.026], [0, 0, 0], 10);
    });
    add(w.day1Gun, "slide", (k) => {
      k.box(0.066, 0.05, 0.15, 0x3a2f28, [0, -0.012, -0.32], undefined, 0.014);
      for (let i = 0; i < 6; i++) k.box(0.07, 0.04, 0.006, D, [0, -0.012, -0.265 - i * 0.022], undefined, 0.002);
    }, slide);
    add(w.glow.loot, "lit", (k) => k.box(0.002, 0.02, 0.004, 0xffffff, [-0.033, 0.024, 0.03]).box(0.002, 0.02, 0.004, 0xffffff, [-0.033, 0.024, 0.02]).box(0.002, 0.02, 0.004, 0xffffff, [-0.033, 0.024, 0.01]));
  },
};
