import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;

/** Day-1 VK-9 Pulse Rifle, restored from 9ac504a4. */
export const rifle: WeaponModel = {
  muzzle: [0, 0.014, -0.52],
  sight: [0, 0.116, 0.16],
  support: [0, -0.035, -0.2],
  grip: 0.058,
  build(w, { add, mag, slide, turn }) {
    add(w.day1Gun, "body", (k) => {
      k.profile([[-0.3, -0.012], [-0.3, 0.036], [-0.22, 0.052], [0.1, 0.052], [0.14, 0.03], [0.3, 0.024], [0.31, -0.07], [0.27, -0.075], [0.16, -0.02], [0.1, -0.028], [0.075, -0.135], [0.03, -0.135], [0.03, -0.034], [-0.03, -0.036], [-0.05, -0.048], [-0.12, -0.044]], 0.046, PAL.graphite, [0, 0, 0], turn, 0.006);
      k.box(0.054, 0.05, 0.2, PAL.bone, [0, 0.022, -0.16], undefined, 0.008).box(0.056, 0.022, 0.12, PAL.bone, [0, 0.03, 0.05], undefined, 0.006).box(0.05, 0.06, 0.09, PAL.bone, [0, -0.025, 0.25], undefined, 0.012);
      k.cyl(0.0105, 0.0105, 0.2, S, [0, 0.014, -0.39], [Math.PI / 2, 0, 0]).cyl(0.018, 0.018, 0.075, D, [0, 0.014, -0.47], [Math.PI / 2, 0, 0], 12);
      for (let i = 0; i < 5; i++) k.box(0.06, 0.006, 0.014, D, [0, 0.024, -0.235 + i * 0.03], undefined, 0.002);
      k.box(0.022, 0.012, 0.3, G, [0, 0.06, -0.1], undefined, 0.003);
      for (let i = 0; i < 12; i++) k.box(0.026, 0.006, 0.01, D, [0, 0.068, -0.235 + i * 0.024], undefined, 0.001);
      // Iron-sight rings and their mount are swapped for the Blender electronic sight.
      for (const s of [-1, 1]) k.cyl(0.004, 0.004, 0.008, S, [s * 0.026, -0.005, 0.08], [0, 0, Math.PI / 2], 6).cyl(0.004, 0.004, 0.008, S, [s * 0.026, 0.0, -0.05], [0, 0, Math.PI / 2], 6).box(0.004, 0.012, 0.06, PAL.humanDeep, [s * 0.028, 0.03, -0.08], undefined, 0.001);
    });
    add(w.day1Gun, "mag", (k) => k.box(0.03, 0.12, 0.056, PAL.steel, [0, -0.1, -0.035], [0.12, 0, 0], 0.006).box(0.034, 0.014, 0.06, D, [0, -0.162, -0.028], [0.12, 0, 0], 0.004), mag);
    add(w.day1Gun, "slide", (k) => k.box(0.012, 0.012, 0.05, S, [0.032, 0.036, 0.05], undefined, 0.003), slide);
    add(w.glow.human, "lit", (k) => k.box(0.002, 0.004, 0.11, 0xffffff, [0.0285, 0.012, -0.15]).box(0.002, 0.004, 0.11, 0xffffff, [-0.0285, 0.012, -0.15]));
  },
};
