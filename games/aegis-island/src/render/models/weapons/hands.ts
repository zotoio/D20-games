import type * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Kit } from "../../kit.ts";
import type { Workshop } from "../workshop.ts";

const glove = 0x1d1f20;
const suit = 0x4b5046;

/** Day-1 support glove and forearm. */
export function leftHand(w: Workshop): THREE.Mesh {
  const mesh = w.mesh("glove-l", w.day1Cloth, (k) => hand(k, -1), false);
  mesh.name = "glove-l";
  return mesh;
}

/** Day-1 firing glove, authored on the pistol-grip joint. */
export function rightHand(w: Workshop): THREE.Mesh {
  const mesh = w.mesh(
    "glove-r",
    w.day1Cloth,
    (k) => {
      for (let i = 0; i < 4; i++) k.capsule(0.0098, 0.042, glove, [-0.006, 0.034 - i * 0.021, -0.03], [0, 0, Math.PI / 2]);
      k.box(0.034, 0.086, 0.052, glove, [0.026, 0.0, 0.012], undefined, 0.014).capsule(0.011, 0.034, glove, [-0.024, 0.045, 0.0], [1.2, 0, 0.2]);
      k.cyl(0.034, 0.036, 0.05, PAL.olive, [0.034, -0.03, 0.066], [Math.PI / 2 - 0.35, 0, 0], 14).cyl(0.037, 0.058, 0.32, suit, [0.07, -0.09, 0.238], [Math.PI / 2 - 0.4, 0, 0.22], 14).box(0.06, 0.028, 0.12, PAL.humanDeep, [0.06, -0.05, 0.2], [-0.4, 0.22, 0], 0.01);
    },
    false,
  );
  mesh.name = "glove-r";
  return mesh;
}

function hand(k: Kit, side: 1 | -1): void {
  k.box(0.062, 0.036, 0.09, glove, [0, 0, 0], undefined, 0.016);
  for (let i = 0; i < 4; i++) k.capsule(0.0095, 0.036, glove, [side * -0.032, 0.022, -0.034 + i * 0.022], [0, 0, side * 0.5]).box(0.014, 0.012, 0.016, PAL.olive, [side * -0.022, -0.012, -0.034 + i * 0.022], undefined, 0.004);
  k.capsule(0.011, 0.034, glove, [side * 0.034, 0.018, -0.022], [0.7, 0, side * -0.3]);
  k.cyl(0.036, 0.034, 0.05, PAL.olive, [side * 0.012, -0.022, 0.07], [Math.PI / 2 - 0.45, side * 0.2, 0], 14);
  k.cyl(0.037, 0.056, 0.32, suit, [side * 0.052, -0.098, 0.238], [Math.PI / 2 - 0.45, 0, side * 0.24], 14);
  k.box(0.062, 0.03, 0.13, PAL.humanDeep, [side * 0.04, -0.048, 0.19], [-0.45, side * 0.24, 0], 0.01);
}
