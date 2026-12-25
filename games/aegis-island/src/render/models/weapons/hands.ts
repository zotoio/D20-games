import type * as THREE from "three";
import type { Kit } from "../../kit.ts";
import { PAL } from "../../palette.ts";
import type { Workshop } from "../workshop.ts";

const glove = 0x1b1e20;
const armor = 0x2b3033;
const suit = 0x484e44;

function hand(k: Kit, side: 1 | -1): void {
  // Palm & articulated fingers with moulded carbon knuckle guards.
  k.box(0.064, 0.036, 0.092, glove, [0, 0, 0], undefined, 0.015);
  k.box(0.066, 0.012, 0.034, armor, [0, -0.016, -0.016], undefined, 0.005);
  for (let i = 0; i < 4; i++) {
    k.capsule(0.0096, 0.038, glove, [side * -0.032, 0.022, -0.034 + i * 0.022], [0, 0, side * 0.5])
      .box(0.015, 0.013, 0.017, PAL.olive, [side * -0.022, -0.012, -0.034 + i * 0.022], undefined, 0.004)
      .box(0.012, 0.01, 0.014, armor, [side * -0.032, 0.01, -0.034 + i * 0.022], undefined, 0.003);
  }
  k.capsule(0.011, 0.035, glove, [side * 0.034, 0.018, -0.022], [0.7, 0, side * -0.3]);
  // Armored wrist cuff, strap & forensic bracer plate.
  k.cyl(0.038, 0.035, 0.056, PAL.olive, [side * 0.012, -0.022, 0.072], [Math.PI / 2 - 0.45, side * 0.2, 0], 16)
    .torus(0.038, 0.005, armor, [side * 0.01, -0.016, 0.058], [0.45, 0, 0], 16);
  k.cyl(0.038, 0.058, 0.32, suit, [side * 0.052, -0.098, 0.238], [Math.PI / 2 - 0.45, 0, side * 0.24], 16);
  k.box(0.064, 0.032, 0.135, PAL.humanDeep, [side * 0.04, -0.048, 0.19], [-0.45, side * 0.24, 0], 0.01)
    .box(0.048, 0.008, 0.06, armor, [side * 0.036, -0.032, 0.165], [-0.45, side * 0.24, 0], 0.003);
}

/** The supporting hand. It rides on its own joint for reloads. */
export const leftHand = (w: Workshop): THREE.Mesh => w.mesh("glove-l", w.cloth, (k) => hand(k, -1), false);

/** The hand on the grip, finger along the trigger. */
export const rightHand = (w: Workshop): THREE.Mesh =>
  w.mesh(
    "glove-r",
    w.cloth,
    (k) => {
      for (let i = 0; i < 4; i++) {
        k.capsule(0.0098, 0.043, glove, [-0.006, 0.034 - i * 0.021, -0.03], [0, 0, Math.PI / 2]).box(0.012, 0.015, 0.016, armor, [0.02, 0.034 - i * 0.021, -0.016], undefined, 0.004);
      }
      k.box(0.035, 0.088, 0.054, glove, [0.026, 0.0, 0.012], undefined, 0.014).capsule(0.011, 0.034, glove, [-0.024, 0.045, 0.0], [1.2, 0, 0.2]);
      k.cyl(0.035, 0.037, 0.054, PAL.olive, [0.034, -0.03, 0.066], [Math.PI / 2 - 0.35, 0, 0], 16)
        .torus(0.036, 0.005, armor, [0.032, -0.022, 0.052], [0.35, 0, 0], 16)
        .cyl(0.038, 0.06, 0.32, suit, [0.07, -0.09, 0.238], [Math.PI / 2 - 0.4, 0, 0.22], 16)
        .box(0.062, 0.03, 0.125, PAL.humanDeep, [0.06, -0.05, 0.2], [-0.4, 0.22, 0], 0.01);
    },
    false,
  );
