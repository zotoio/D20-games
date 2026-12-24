import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;

export function mech(w: Workshop): Rig {
  const root = new THREE.Group();
  const hips = w.joint(root, 0, 1.75, 0);
  const pelvis = w.mesh("mech-pelvis", w.hard, (k) => {
    k.box(0.95, 0.36, 0.6, D, [0, 0, 0], undefined, 0.06).box(0.4, 0.5, 0.5, G, [0, -0.08, -0.06], undefined, 0.05).cyl(0.26, 0.3, 0.3, S, [0, 0.26, 0]);
    for (const s of [-1, 1]) k.cyl(0.2, 0.2, 0.24, S, [s * 0.56, -0.05, 0], [0, 0, Math.PI / 2]);
  });
  hips.add(pelvis);
  const torso = w.joint(hips, 0, 0.42, 0);
  const chest = w.mesh("mech-chest", w.hard, (k) => {
    k.profile([[-0.72, 0.15], [-0.62, 0.72], [-0.2, 1.02], [0.5, 1.0], [0.68, 0.7], [0.6, 0.1], [0.2, -0.05], [-0.4, 0]], 1.3, PAL.bone, [0, 0, 0], [0, Math.PI / 2, 0], 0.07);
    k.box(1.02, 0.34, 0.5, D, [0, 0.42, -0.5], [0.18, 0, 0], 0.05).box(0.6, 0.5, 0.5, G, [0, 0.55, 0.72], undefined, 0.05);
    for (const s of [-1, 1]) {
      k.box(0.42, 0.62, 0.86, PAL.bone, [s * 0.88, 0.78, 0], [0, 0, s * 0.12], 0.08).box(0.44, 0.1, 0.88, PAL.aegisDeep, [s * 0.9, 0.98, 0], [0, 0, s * 0.12]);
      k.cyl(0.11, 0.13, 0.6, D, [s * 0.24, 0.98, 0.62], [-0.3, 0, 0]).box(0.16, 0.05, 0.4, D, [s * 0.36, 0.16, -0.66], [0.3, 0, 0]);
    }
    for (let i = 0; i < 4; i++) k.box(0.42, 0.03, 0.06, S, [0, 0.38 + i * 0.1, 0.98]);
  });
  torso.add(chest);
  const head = w.joint(torso, 0, 1.06, -0.24);
  const skull = w.mesh("mech-head", w.hard, (k) => k.box(0.46, 0.3, 0.5, G, [0, 0.12, 0], undefined, 0.06).box(0.52, 0.08, 0.56, PAL.bone, [0, 0.28, 0.02], undefined, 0.03).cyl(0.014, 0.014, 0.6, D, [0.2, 0.52, 0.2]));
  head.add(skull);
  const eye = w.mesh("mech-eye", w.glow.calm, (k) => k.box(0.34, 0.07, 0.04, 0xffffff, [0, 0.13, -0.26]).box(0.05, 0.3, 0.03, 0xffffff, [0.42, -0.62, -0.47]).box(0.05, 0.3, 0.03, 0xffffff, [-0.42, -0.62, -0.47]), false);
  head.add(eye);
  const armR = w.joint(torso, 1.12, 0.6, 0);
  const cannon = w.mesh("mech-cannon", w.hard, (k) => {
    k.cyl(0.17, 0.17, 0.3, S, [0, 0, 0], [0, 0, Math.PI / 2]).box(0.32, 0.36, 1.0, G, [0.08, -0.26, -0.3], undefined, 0.05).box(0.38, 0.18, 0.7, PAL.bone, [0.08, -0.08, -0.32], undefined, 0.04);
    for (const [x, y] of [[-0.02, -0.2], [0.18, -0.2], [0.08, -0.36]]) k.cyl(0.055, 0.06, 0.95, D, [x!, y!, -1.1], [Math.PI / 2, 0, 0]);
    k.torus(0.16, 0.035, S, [0.08, -0.26, -1.42]);
  });
  armR.add(cannon);
  const armL = w.joint(torso, -1.12, 0.6, 0);
  const claw = w.mesh("mech-claw", w.hard, (k) => {
    k.cyl(0.17, 0.17, 0.3, S, [0, 0, 0], [0, 0, Math.PI / 2]).box(0.26, 0.7, 0.3, G, [-0.06, -0.38, 0], undefined, 0.05).box(0.34, 0.66, 0.42, PAL.bone, [-0.06, -0.92, -0.14], [0.35, 0, 0], 0.06);
    for (let i = -1; i <= 1; i++) k.box(0.08, 0.44, 0.1, D, [-0.06 + i * 0.12, -1.38, -0.34], [0.5, 0, i * 0.12]);
  });
  armL.add(claw);
  const joints: Rig["joints"] = { hips, torso, head, armR, armL };
  const skin = [pelvis, chest, skull, cannon, claw];
  for (const [name, s] of [["L", -1], ["R", 1]] as const) {
    const hip = w.joint(hips, s * 0.62, -0.05, 0);
    const thigh = w.mesh("mech-thigh", w.hard, (k) => k.box(0.32, 0.84, 0.42, PAL.bone, [0, -0.42, 0], undefined, 0.07).box(0.2, 0.7, 0.5, D, [0, -0.42, 0.04], undefined, 0.04).cyl(0.18, 0.18, 0.38, S, [0, -0.86, 0], [0, 0, Math.PI / 2]));
    hip.add(thigh);
    const knee = w.joint(hip, 0, -0.86, 0);
    const shin = w.mesh("mech-shin", w.hard, (k) => {
      k.box(0.26, 0.8, 0.3, G, [0, -0.42, 0.02], undefined, 0.05).box(0.36, 0.7, 0.2, PAL.bone, [0, -0.36, -0.16], [-0.08, 0, 0], 0.06);
      k.box(0.42, 0.14, 0.78, D, [0, -0.86, -0.08], undefined, 0.04).box(0.46, 0.1, 0.24, S, [0, -0.88, -0.42], undefined, 0.03).cyl(0.04, 0.04, 0.6, S, [0, -0.4, 0.22], [0.1, 0, 0]);
    });
    knee.add(shin);
    joints[`hip${name}`] = hip;
    joints[`knee${name}`] = knee;
    skin.push(thigh, shin);
  }
  return { root, joints, skin, eyes: [eye] };
}
