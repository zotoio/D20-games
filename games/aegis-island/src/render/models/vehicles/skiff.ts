import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;

export function skiff(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0, 0);
  const hull = w.mesh("skiff-hull", w.hard, (k) => {
    const turn: [number, number, number] = [0, Math.PI / 2, 0];
    k.profile([[-2.3, 0.02], [-1.6, 0.26], [-0.5, 0.4], [1.2, 0.42], [1.7, 0.3], [1.8, 0.02], [1.2, -0.16], [-1.4, -0.16]], 0.86, PAL.bone, [0, 0, 0], turn, 0.06);
    k.box(0.5, 0.1, 1.5, D, [0, 0.42, 0.2], undefined, 0.04).box(0.44, 0.16, 0.8, 0x2b2420, [0, 0.52, 0.4], undefined, 0.06).box(0.4, 0.3, 0.12, 0x2b2420, [0, 0.66, 0.84], [0.25, 0, 0], 0.05);
    k.box(0.7, 0.04, 0.9, PAL.humanDeep, [0, 0.35, -1.1], [-0.13, 0, 0], 0.01);
    k.profile([[-0.5, 0], [0.5, 0], [0.55, 0.6], [0.2, 0.62]], 0.05, PAL.humanDeep, [0, 0.4, 1.35], turn, 0.01);
    for (const s of [-1, 1]) {
      k.profile([[-1.1, 0], [-0.7, 0.16], [0.8, 0.16], [1.25, 0], [0.9, -0.16], [-0.7, -0.14]], 0.42, PAL.bone, [s * 0.98, 0.04, 0.25], turn, 0.05);
      k.box(0.5, 0.07, 0.36, D, [s * 0.6, 0.08, -0.3], [0, s * 0.2, 0], 0.02).box(0.5, 0.07, 0.36, D, [s * 0.6, 0.08, 0.8], [0, -s * 0.1, 0], 0.02);
      k.cyl(0.19, 0.14, 0.5, G, [s * 0.98, 0.04, 1.52], [Math.PI / 2, 0, 0], 18).torus(0.18, 0.03, S, [s * 0.98, 0.04, 1.76]);
      k.box(0.2, 0.05, 0.9, PAL.humanDeep, [s * 0.98, 0.21, 0.2], undefined, 0.015).box(0.1, 0.08, 0.5, D, [s * 0.36, 0.2, 0.3], undefined, 0.02);
      k.cyl(0.028, 0.028, 0.5, D, [s * 0.2, 0.66, -0.36], [0.5, 0, s * -0.3], 8).cyl(0.032, 0.032, 0.18, 0x17181a, [s * 0.32, 0.84, -0.26], [0, 0, Math.PI / 2], 8);
    }
    k.box(0.22, 0.22, 0.4, G, [0, -0.12, -1.55], undefined, 0.05).cyl(0.03, 0.03, 0.5, D, [0, -0.14, -1.95], [Math.PI / 2, 0, 0]);
  });
  body.add(hull);
  body.add(w.mesh("skiff-screen", w.pane, (k) => k.box(0.56, 0.02, 0.44, 0xffffff, [0, 0.72, -0.62], [0.8, 0, 0], 0.01), false));
  const pads = w.mesh("skiff-pads", w.glow.human, (k) => {
    for (const s of [-1, 1]) k.box(0.24, 0.02, 1.4, 0xffffff, [s * 0.98, -0.14, 0.2]).cyl(0.13, 0.13, 0.02, 0xffffff, [s * 0.98, 0.04, 1.77], [Math.PI / 2, 0, 0]);
    k.box(0.5, 0.02, 1.8, 0xffffff, [0, -0.17, 0]);
  }, false);
  const lamps = w.mesh("skiff-lamps", w.glow.off, (k) => k.box(0.3, 0.04, 0.05, 0xffffff, [0.28, 0.1, -2.02], [0, 0.3, 0]).box(0.3, 0.04, 0.05, 0xffffff, [-0.28, 0.1, -2.02], [0, -0.3, 0]), false);
  const tail = w.mesh("skiff-tail", w.glow.tail, (k) => k.box(0.5, 0.03, 0.03, 0xffffff, [0, 0.3, 1.74]), false);
  body.add(pads, lamps, tail);
  const turret = w.joint(body, 0, -0.14, -1.7);
  const gun = w.joint(turret, 0, 0, 0);
  return { root, joints: { body, lamps, tail, turret, gun, pads }, skin: [hull], eyes: [] };
}
