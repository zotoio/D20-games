import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;

export function stalker(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0.98, 0);
  const hull = w.mesh("stalker-hull", w.hard, (k) => {
    k.profile([[-0.9, 0.06], [-0.72, 0.22], [-0.1, 0.3], [0.6, 0.2], [0.86, 0], [0.6, -0.16], [-0.2, -0.2], [-0.76, -0.12]], 0.42, PAL.graphite, [0, 0, 0], [0, Math.PI / 2, 0], 0.05);
    k.box(0.34, 0.08, 1.0, PAL.bone, [0, 0.29, 0.04], [0.02, 0, 0], 0.03).box(0.12, 0.06, 1.1, PAL.aegisDeep, [0, 0.34, 0.08]);
    for (let i = 0; i < 5; i++) k.box(0.5 - i * 0.04, 0.05, 0.1, S, [0, 0.12, -0.3 + i * 0.22], undefined, 0.02);
    for (const s of [-1, 1]) k.cyl(0.13, 0.13, 0.14, S, [s * 0.27, 0, -0.48], [0, 0, Math.PI / 2]).cyl(0.13, 0.13, 0.14, S, [s * 0.27, 0, 0.5], [0, 0, Math.PI / 2]);
    k.box(0.05, 0.05, 0.7, D, [0, 0.12, 1.1], [0.35, 0, 0]);
  });
  body.add(hull);
  const head = w.joint(body, 0, 0.1, -0.86);
  const skull = w.mesh("stalker-head", w.hard, (k) => k.profile([[-0.36, -0.02], [-0.2, 0.15], [0.12, 0.17], [0.2, 0], [0.06, -0.14], [-0.22, -0.1]], 0.3, PAL.bone, [0, 0, 0], [0, Math.PI / 2, 0], 0.03).box(0.36, 0.05, 0.18, D, [0, 0.02, 0.02]).box(0.04, 0.16, 0.34, D, [0.12, -0.12, -0.16], [0.4, 0, 0]).box(0.04, 0.16, 0.34, D, [-0.12, -0.12, -0.16], [0.4, 0, 0]));
  head.add(skull);
  const eye = w.mesh("stalker-eye", w.glow.calm, (k) => k.box(0.26, 0.035, 0.05, 0xffffff, [0, 0.055, -0.29]).box(0.03, 0.03, 0.8, 0xffffff, [0.24, 0.16, 0.86]).box(0.03, 0.03, 0.8, 0xffffff, [-0.24, 0.16, 0.86]), false);
  head.add(eye);
  const joints: Rig["joints"] = { body, head };
  const skin = [hull, skull];
  [[-1, -0.48], [1, -0.48], [-1, 0.5], [1, 0.5]].forEach(([s, z], i) => {
    const hip = w.joint(body, s! * 0.38, 0, z!);
    const up = w.mesh("stalker-upper", w.hard, (k) => k.box(0.13, 0.56, 0.2, PAL.bone, [0, -0.26, 0], undefined, 0.04).cyl(0.08, 0.08, 0.18, S, [0, -0.55, 0], [0, 0, Math.PI / 2]));
    hip.add(up);
    const knee = w.joint(hip, 0, -0.55, 0);
    const low = w.mesh("stalker-lower", w.hard, (k) => k.box(0.09, 0.56, 0.12, D, [0, -0.27, 0], undefined, 0.03).box(0.11, 0.08, 0.2, S, [0, -0.55, -0.03], undefined, 0.03));
    knee.add(low);
    joints[`hip${i}`] = hip;
    joints[`knee${i}`] = knee;
    skin.push(up, low);
  });
  return { root, joints, skin, eyes: [eye] };
}
