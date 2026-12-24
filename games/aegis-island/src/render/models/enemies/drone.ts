import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;

export function drone(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0, 0);
  const hull = w.mesh("drone-hull", w.hard, (k) => {
    k.profile([[-0.62, 0.02], [-0.5, 0.2], [-0.1, 0.3], [0.42, 0.24], [0.62, 0.06], [0.5, -0.16], [0.1, -0.24], [-0.4, -0.18]], 0.46, PAL.bone, [0, 0, 0], [0, Math.PI / 2, 0], 0.05);
    k.box(0.6, 0.12, 0.5, D, [0, 0.02, 0.1]).box(0.24, 0.1, 0.7, PAL.aegisDeep, [0, 0.27, 0.05]);
    for (const s of [-1, 1]) {
      k.box(0.62, 0.07, 0.14, G, [s * 0.5, 0.06, -0.28], [0, s * 0.35, 0]).box(0.62, 0.07, 0.14, G, [s * 0.5, 0.06, 0.36], [0, -s * 0.35, 0]);
      k.torus(0.31, 0.045, S, [s * 0.86, 0.08, -0.42], [Math.PI / 2, 0, 0]).torus(0.31, 0.045, S, [s * 0.86, 0.08, 0.5], [Math.PI / 2, 0, 0]);
      k.cyl(0.07, 0.09, 0.14, D, [s * 0.86, 0.06, -0.42]).cyl(0.07, 0.09, 0.14, D, [s * 0.86, 0.06, 0.5]);
      k.cyl(0.035, 0.035, 0.62, D, [s * 0.13, -0.26, -0.34], [Math.PI / 2, 0, 0]).box(0.12, 0.12, 0.3, G, [s * 0.13, -0.25, -0.05]);
    }
    k.cyl(0.012, 0.012, 0.42, D, [0.12, 0.46, 0.34], [0.25, 0, 0]).ball(0.17, D, [0, -0.04, -0.52]);
  });
  body.add(hull);
  const eye = w.mesh("drone-eye", w.glow.calm, (k) => k.ball(0.105, 0xffffff, [0, -0.04, -0.64]).box(0.03, 0.03, 0.36, 0xffffff, [0.29, 0.13, 0.05]).box(0.03, 0.03, 0.36, 0xffffff, [-0.29, 0.13, 0.05]), false);
  body.add(eye);
  const joints: Rig["joints"] = { body };
  [[-0.86, -0.42], [0.86, -0.42], [-0.86, 0.5], [0.86, 0.5]].forEach(([x, z], i) => {
    const r = w.joint(body, x!, 0.1, z!);
    r.add(w.mesh("drone-rotor", w.hard, (k) => k.box(0.52, 0.012, 0.05, D, [0, 0, 0], [0.2, 0, 0]).box(0.05, 0.012, 0.52, D, [0, 0, 0], [0, 0, 0.2]), false));
    joints[`rotor${i}`] = r;
  });
  return { root, joints, skin: [hull], eyes: [eye] };
}
