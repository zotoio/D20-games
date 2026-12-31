import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;

/** Day-1 Kiln Arc Launcher, restored from 9ac504a4. */
export const arc: WeaponModel = {
  muzzle: [0, 0.02, -0.52],
  sight: [0, 0.105, 0.2],
  support: [0, -0.09, -0.34],
  grip: 0.058,
  build(w, { add, mag, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.16, -0.05], [-0.18, 0.05], [0.14, 0.06], [0.3, 0.02], [0.3, -0.08], [0.26, -0.08], [0.15, -0.02], [0.1, -0.03], [0.075, -0.135], [0.03, -0.135], [0.03, -0.05]], 0.06, PAL.olive, [0, 0, 0], turn, 0.008);
      k.cyl(0.046, 0.05, 0.3, D, [0, 0.02, -0.33], [Math.PI / 2, 0, 0], 20).cyl(0.054, 0.054, 0.05, S, [0, 0.02, -0.47], [Math.PI / 2, 0, 0], 20).cyl(0.056, 0.056, 0.03, PAL.olive, [0, 0.02, -0.24], [Math.PI / 2, 0, 0], 20).cyl(0.036, 0.036, 0.012, 0x050505, [0, 0.02, -0.497], [Math.PI / 2, 0, 0], 18);
      k.box(0.03, 0.05, 0.09, D, [-0.05, 0.06, -0.06], undefined, 0.006).box(0.012, 0.03, 0.01, D, [0, 0.085, -0.44]).box(0.05, 0.02, 0.1, G, [0, -0.045, -0.33], undefined, 0.006).cyl(0.017, 0.019, 0.1, D, [0, -0.09, -0.34], undefined, 12);
    });
    add(w.day1Gun, "mag", (k) => {
      k.cyl(0.066, 0.066, 0.1, G, [0, -0.02, -0.08], [Math.PI / 2, 0, 0], 20);
      for (let i = 0; i < 6; i++) k.cyl(0.017, 0.017, 0.108, PAL.steel, [Math.cos(i * 1.047) * 0.045, -0.02 + Math.sin(i * 1.047) * 0.045, -0.08], [Math.PI / 2, 0, 0], 10);
    }, mag);
    add(w.glow.loot, "lit", (k) => {
      for (let i = 0; i < 6; i++) k.cyl(0.006, 0.006, 0.112, 0xffffff, [Math.cos(i * 1.047) * 0.045, -0.02 + Math.sin(i * 1.047) * 0.045, -0.08], [Math.PI / 2, 0, 0], 8);
    }, mag);
  },
};
