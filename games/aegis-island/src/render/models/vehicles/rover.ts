import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;

export function rover(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0, 0);
  const paint = 0x7a7f63;
  const hull = w.mesh("rover-hull", w.hard, (k) => {
    const turn: [number, number, number] = [0, Math.PI / 2, 0];
    k.profile([[-2.05, 0.62], [-2.0, 0.92], [-0.95, 1.08], [-0.75, 0.98], [0.9, 0.98], [1.05, 1.2], [1.95, 1.16], [2.05, 0.68], [1.6, 0.5], [-1.6, 0.48]], 1.36, paint, [0, 0, 0], turn, 0.05);
    k.box(1.2, 0.2, 3.7, D, [0, 0.46, 0], undefined, 0.05).box(1.5, 0.22, 0.2, D, [0, 0.6, -2.1], undefined, 0.05).box(1.5, 0.22, 0.2, D, [0, 0.66, 2.1], undefined, 0.05);
    k.box(0.9, 0.05, 0.7, PAL.bone, [0, 1.09, -1.45], [-0.12, 0, 0], 0.02).box(0.5, 0.08, 0.5, D, [0, 1.1, -1.4], [-0.12, 0, 0], 0.02);
    for (const s of [-1, 1]) {
      k.box(0.5, 0.09, 1.16, paint, [s * 0.98, 1.09, -1.28], undefined, 0.04).box(0.5, 0.09, 1.16, paint, [s * 0.98, 1.12, 1.3], undefined, 0.04);
      k.box(0.5, 0.26, 0.08, paint, [s * 0.98, 0.98, -1.84], [-0.4, 0, 0], 0.03).box(0.5, 0.26, 0.08, paint, [s * 0.98, 1.02, 1.86], [0.4, 0, 0], 0.03);
      k.box(0.24, 0.1, 1.5, D, [s * 0.86, 0.5, 0], undefined, 0.03).box(0.06, 0.4, 1.2, PAL.bone, [s * 0.71, 0.86, 0.06], undefined, 0.02);
      // Roll cage
      const bar = (x: number, y: number, z: number, len: number, rx: number, rz = 0) => k.cyl(0.042, 0.042, len, D, [x, y, z], [rx, 0, rz], 8);
      bar(s * 0.66, 1.42, -0.72, 1.04, 0.42);
      bar(s * 0.66, 1.5, 0.92, 1.02, -0.12);
      bar(s * 0.66, 1.9, 0.14, 1.5, Math.PI / 2);
      bar(s * 0.66, 1.44, 1.3, 1.0, -0.86);
      k.box(0.42, 0.14, 0.5, D, [s * 0.34, 0.92, 0.12], undefined, 0.05).box(0.42, 0.62, 0.13, D, [s * 0.34, 1.24, 0.44], [0.18, 0, 0], 0.05);
      k.box(0.34, 0.28, 0.46, PAL.olive, [s * 0.38, 1.34, 1.55], undefined, 0.05);
      k.cyl(0.16, 0.16, 0.08, S, [s * 0.52, 0.88, -2.03], [Math.PI / 2, 0, 0]);
    }
    for (const z of [-0.6, 0.86]) k.cyl(0.042, 0.042, 1.36, D, [0, 1.9, z], [0, 0, Math.PI / 2], 8);
    k.box(1.1, 0.04, 0.8, G, [0, 1.93, 0.3], undefined, 0.01).box(1.2, 0.2, 0.3, D, [0, 1.06, -0.66], [0.3, 0, 0], 0.05);
    k.cyl(0.012, 0.012, 1.3, D, [0.6, 2.5, 0.9], [0.06, 0, 0], 6);
  });
  body.add(hull);
  body.add(w.mesh("rover-screen", w.pane, (k) => k.box(1.18, 0.03, 0.72, 0xffffff, [0, 1.46, -0.8], [0.42 + Math.PI / 2, 0, 0], 0.01), false));
  const wheelRing = w.joint(body, -0.34, 1.16, -0.42);
  wheelRing.add(w.mesh("rover-steer", w.hard, (k) => k.torus(0.17, 0.02, D, [0, 0, 0], [-0.5, 0, 0]).box(0.3, 0.02, 0.03, S, [0, 0, 0], [-0.5, 0, 0]), false));
  const lamps = w.mesh("rover-lamps", w.glow.off, (k) => k.cyl(0.12, 0.12, 0.03, 0xffffff, [0.52, 0.88, -2.08], [Math.PI / 2, 0, 0]).cyl(0.12, 0.12, 0.03, 0xffffff, [-0.52, 0.88, -2.08], [Math.PI / 2, 0, 0]).box(0.9, 0.06, 0.04, 0xffffff, [0, 1.96, -0.66]), false);
  const tail = w.mesh("rover-tail", w.glow.tail, (k) => k.box(0.24, 0.06, 0.03, 0xffffff, [0.5, 0.9, 2.07]).box(0.24, 0.06, 0.03, 0xffffff, [-0.5, 0.9, 2.07]), false);
  body.add(lamps, tail);
  const turret = w.joint(body, 0, 2.02, 0.3);
  turret.add(w.mesh("rover-ring", w.hard, (k) => k.cyl(0.24, 0.3, 0.12, S, [0, 0, 0], undefined, 18).box(0.1, 0.34, 0.16, G, [0.17, 0.2, 0]).box(0.1, 0.34, 0.16, G, [-0.17, 0.2, 0])));
  const gun = w.joint(turret, 0, 0.3, 0);
  gun.add(w.mesh("rover-gun", w.hard, (k) => {
    k.box(0.2, 0.2, 0.7, D, [0, 0, 0.06], undefined, 0.03).box(0.26, 0.24, 0.3, paint, [0.2, -0.02, 0.1], undefined, 0.03).box(0.5, 0.4, 0.04, paint, [0, 0.03, -0.28], [-0.12, 0, 0], 0.015);
    for (const x of [-0.055, 0.055]) k.cyl(0.03, 0.034, 1.0, G, [x, 0, -0.72], [Math.PI / 2, 0, 0]).cyl(0.045, 0.045, 0.14, D, [x, 0, -1.18], [Math.PI / 2, 0, 0]);
  }));
  const joints: Rig["joints"] = { body, turret, gun, lamps, tail, steer: wheelRing };
  const skin = [hull];
  [[-0.98, -1.28], [0.98, -1.28], [-0.98, 1.3], [0.98, 1.3]].forEach(([x, z], i) => {
    const steer = w.joint(root, x!, 0.48, z!);
    const wheel = w.mesh("rover-wheel", w.hard, (k) => {
      k.add(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 26), 0x17181a, [0, 0, 0], [0, 0, Math.PI / 2]).cyl(0.27, 0.27, 0.385, S, [0, 0, 0], [0, 0, Math.PI / 2], 16).cyl(0.09, 0.09, 0.42, paint, [0, 0, 0], [0, 0, Math.PI / 2], 8);
      for (let t = 0; t < 18; t++) {
        const a = (t / 18) * Math.PI * 2;
        k.box(0.17, 0.05, 0.1, 0x101112, [t % 2 ? 0.095 : -0.095, Math.cos(a) * 0.485, Math.sin(a) * 0.485], [a, 0, 0], 0.01);
      }
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * Math.PI * 2;
        k.box(0.4, 0.05, 0.08, D, [0, Math.cos(a) * 0.17, Math.sin(a) * 0.17], [a, 0, 0], 0.01);
      }
    });
    steer.add(wheel);
    joints[`wheel${i}`] = steer;
    joints[`spin${i}`] = wheel;
  });
  return { root, joints, skin, eyes: [] };
}
