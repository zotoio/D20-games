import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;
const Z: [number, number, number] = [Math.PI / 2, 0, 0];

/** Tank-fed flamethrower in the same day-1 kit language. */
export const flame: WeaponModel = {
  muzzle: [0, 0.016, -0.6],
  sight: [0, 0.1, 0.2],
  support: [0, -0.04, -0.26],
  grip: 0.06,
  build(w, { add, mag, slide, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.2, -0.02], [-0.2, 0.04], [0.12, 0.048], [0.18, 0.03], [0.32, 0.02], [0.32, -0.07], [0.28, -0.075], [0.16, -0.02], [0.1, -0.03], [0.078, -0.135], [0.03, -0.135], [0.03, -0.034]], 0.05, D, [0, 0, 0], turn, 0.006);
      k.box(0.058, 0.05, 0.14, PAL.bone, [0, 0.016, 0.04], undefined, 0.008);
      k.cyl(0.016, 0.016, 0.4, S, [0, 0.016, -0.38], Z, 14).cyl(0.009, 0.009, 0.36, G, [0, -0.014, -0.38], Z, 10);
      k.box(0.04, 0.04, 0.12, D, [0, -0.02, -0.26], undefined, 0.008);
      k.cyl(0.03, 0.03, 0.16, D, [0, 0.016, -0.44], Z, 16);
      for (let i = 0; i < 5; i++) k.cyl(0.033, 0.033, 0.01, PAL.rust, [0, 0.016, -0.37 - i * 0.035], Z, 16);
      k.cyl(0.018, 0.03, 0.07, G, [0, 0.016, -0.565], Z, 16).cyl(0.022, 0.022, 0.004, 0x050505, [0, 0.016, -0.601], Z, 12);
      k.cyl(0.016, 0.016, 0.012, D, [-0.03, 0.03, -0.02], [0, 0, Math.PI / 2], 14);
      k.box(0.01, 0.03, 0.012, D, [0, 0.06, -0.5], undefined, 0.002).box(0.03, 0.02, 0.012, D, [0, 0.056, 0.08], undefined, 0.003);
    });
    add(w.day1Gun, "mag", (k) => {
      k.cyl(0.03, 0.03, 0.15, 0x8c3b28, [-0.045, -0.035, -0.12], Z, 18).ball(0.03, 0x8c3b28, [-0.045, -0.035, -0.195], [1, 1, 0.6]).ball(0.03, 0x8c3b28, [-0.045, -0.035, -0.045], [1, 1, 0.6]);
      for (const z of [-0.165, -0.075]) k.cyl(0.032, 0.032, 0.014, D, [-0.045, -0.035, z], Z, 18);
      k.cyl(0.012, 0.012, 0.04, 0xc9a04e, [-0.045, -0.035, -0.225], Z, 10);
    }, mag);
    add(w.day1Gun, "slide", (k) => k.box(0.012, 0.012, 0.04, S, [0.03, 0.034, 0.04], undefined, 0.002), slide);
    add(w.glow.calm, "lit", (k) => k.cyl(0.011, 0.011, 0.004, 0xffffff, [-0.037, 0.03, -0.02], [0, 0, Math.PI / 2], 12).ball(0.007, 0xffffff, [0, -0.016, -0.575], undefined, 8));
  },
};
