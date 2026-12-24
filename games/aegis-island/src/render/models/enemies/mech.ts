import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;
const A = PAL.aegisDeep;

/**
 * AEGIS Mech: heavy multi-jointed bipedal war-machine with layered armor plates, exposed hydraulic
 * spine/pistons, shoulder sensor & missile pods, rotating optic skull, spinning 4-barrel rotary
 * plasma cannon (`barrel` joint), articulated hydraulic siege claw (`foreL`), and reverse-jointed legs.
 */
export function mech(w: Workshop): Rig {
  const root = new THREE.Group();
  const hips = w.joint(root, 0, 1.75, 0);

  const pelvis = w.mesh("mech-pelvis", w.hard, (k) => {
    k.box(0.98, 0.38, 0.64, D, [0, 0, 0], undefined, 0.06)
      .box(0.46, 0.54, 0.56, G, [0, -0.08, -0.08], undefined, 0.05)
      .box(0.32, 0.36, 0.14, B, [0, -0.12, -0.34], [0.12, 0, 0], 0.04)
      .cyl(0.28, 0.32, 0.34, S, [0, 0.28, 0], undefined, 16);
    for (const s of [-1, 1]) {
      k.cyl(0.21, 0.21, 0.26, S, [s * 0.58, -0.05, 0], [0, 0, Math.PI / 2], 14)
        .cyl(0.055, 0.055, 0.42, S, [s * 0.34, 0.22, 0.24], [0.18, 0, s * -0.2], 8);
    }
  });
  hips.add(pelvis);

  const torso = w.joint(hips, 0, 0.42, 0);
  const chest = w.mesh("mech-chest", w.hard, (k) => {
    // Layered composite upper torso hull + angled collar gorget.
    k.profile(
      [
        [-0.75, 0.14], [-0.65, 0.75], [-0.22, 1.05], [0.52, 1.03],
        [0.72, 0.72], [0.64, 0.1], [0.22, -0.06], [-0.42, -0.02],
      ],
      1.34,
      B,
      [0, 0, 0],
      [0, Math.PI / 2, 0],
      0.07,
    );
    // Recessed chest intake frame, reactor grate ribs, and rear generator block.
    k.box(1.06, 0.38, 0.54, D, [0, 0.42, -0.52], [0.18, 0, 0], 0.05)
      .box(0.68, 0.56, 0.54, G, [0, 0.56, 0.74], undefined, 0.05)
      .box(0.84, 0.12, 0.28, G, [0, 1.02, -0.44], [0.25, 0, 0], 0.03);
    for (let i = 0; i < 4; i++) {
      k.box(0.64, 0.04, 0.08, S, [0, 0.26 + i * 0.11, -0.77], undefined, 0.01)
        .box(0.48, 0.035, 0.07, S, [0, 0.36 + i * 0.11, 1.02]);
    }
    // Layered shoulder pauldrons, left missile/sensor pod, dorsal exhaust stacks.
    for (const s of [-1, 1]) {
      k.box(0.46, 0.66, 0.92, B, [s * 0.9, 0.78, 0], [0, 0, s * 0.14], 0.08)
        .box(0.48, 0.12, 0.94, A, [s * 0.92, 0.99, 0], [0, 0, s * 0.14], 0.02)
        .cyl(0.115, 0.135, 0.68, D, [s * 0.26, 1.04, 0.64], [-0.32, 0, 0], 12)
        .torus(0.12, 0.025, S, [s * 0.26, 1.34, 0.53], [Math.PI / 2 - 0.32, 0, 0], 12)
        .box(0.18, 0.06, 0.44, D, [s * 0.38, 0.16, -0.68], [0.3, 0, 0]);
    }
    // Dorsal left shoulder micro-missile pod.
    k.box(0.36, 0.32, 0.46, G, [-0.56, 1.24, 0.18], [-0.1, 0, 0], 0.04);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        k.cyl(0.055, 0.055, 0.12, A, [-0.64 + c * 0.16, 1.18 + r * 0.13, -0.05], [Math.PI / 2, 0, 0], 8);
      }
    }
  });
  torso.add(chest);

  // Armored sensor skull with brow shield, side targeting laser pod, and whip antenna.
  const head = w.joint(torso, 0, 1.08, -0.24);
  const skull = w.mesh("mech-head", w.hard, (k) =>
    k.box(0.48, 0.32, 0.54, G, [0, 0.12, 0], undefined, 0.06)
      .box(0.54, 0.09, 0.6, B, [0, 0.29, 0.02], [0.06, 0, 0], 0.03)
      .box(0.14, 0.16, 0.28, D, [0.28, 0.14, -0.04], undefined, 0.025)
      .cyl(0.045, 0.045, 0.08, S, [0.28, 0.14, -0.2], [Math.PI / 2, 0, 0], 10)
      .cyl(0.014, 0.018, 0.68, D, [0.22, 0.56, 0.22], [0.1, 0, 0], 8),
  );
  head.add(skull);
  const eye = w.mesh(
    "mech-eye",
    w.glow.calm,
    (k) =>
      k.box(0.36, 0.075, 0.045, 0xffffff, [0, 0.13, -0.28])
        .box(0.055, 0.32, 0.035, 0xffffff, [0.44, -0.64, -0.49])
        .box(0.055, 0.32, 0.035, 0xffffff, [-0.44, -0.64, -0.49])
        .box(0.48, 0.14, 0.03, 0xffffff, [0, -0.64, -0.56]),
    false,
  );
  head.add(eye);

  // Right arm: heavy rotary plasma cannon housing + independently spinning 4-barrel cluster!
  const armR = w.joint(torso, 1.14, 0.6, 0);
  const cannon = w.mesh("mech-cannon", w.hard, (k) => {
    k.cyl(0.18, 0.18, 0.34, S, [0, 0, 0], [0, 0, Math.PI / 2], 14)
      .box(0.34, 0.38, 1.06, G, [0.08, -0.26, -0.32], undefined, 0.05)
      .box(0.4, 0.2, 0.74, B, [0.08, -0.07, -0.34], undefined, 0.04)
      .box(0.12, 0.22, 0.36, A, [0.28, -0.26, -0.26], undefined, 0.03);
  });
  armR.add(cannon);
  const barrel = w.joint(armR, 0.08, -0.26, -0.85);
  const barrelMesh = w.mesh("mech-barrel", w.hard, (k) => {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.cyl(0.048, 0.052, 1.02, D, [Math.cos(a) * 0.1, Math.sin(a) * 0.1, -0.34], [Math.PI / 2, 0, 0], 10);
    }
    k.torus(0.145, 0.034, S, [0, 0, -0.64], undefined, 16)
      .torus(0.145, 0.026, G, [0, 0, -0.22], undefined, 16)
      .cyl(0.04, 0.04, 0.9, S, [0, 0, -0.32], [Math.PI / 2, 0, 0], 10);
  });
  barrel.add(barrelMesh);

  // Left arm: upper armored shoulder + articulated elbow & 3-finger hydraulic siege claw.
  const armL = w.joint(torso, -1.14, 0.6, 0);
  const upperL = w.mesh("mech-upper-l", w.hard, (k) => {
    k.cyl(0.18, 0.18, 0.34, S, [0, 0, 0], [0, 0, Math.PI / 2], 14)
      .box(0.28, 0.72, 0.32, G, [-0.06, -0.38, 0], undefined, 0.05)
      .cyl(0.14, 0.14, 0.3, S, [-0.06, -0.74, 0], [0, 0, Math.PI / 2], 12);
  });
  armL.add(upperL);
  const foreL = w.joint(armL, -0.06, -0.74, 0);
  const claw = w.mesh("mech-claw", w.hard, (k) => {
    k.box(0.36, 0.68, 0.44, B, [0, -0.24, -0.14], [0.35, 0, 0], 0.06)
      .box(0.38, 0.1, 0.46, A, [0, -0.06, -0.1], [0.35, 0, 0], 0.02);
    for (let i = -1; i <= 1; i++) {
      k.box(0.085, 0.48, 0.11, D, [i * 0.125, -0.7, -0.34], [0.52, 0, i * 0.14], 0.02)
        .box(0.05, 0.16, 0.06, S, [i * 0.15, -0.92, -0.44], [0.85, 0, i * 0.16], 0.01);
    }
  });
  foreL.add(claw);

  const joints: Rig["joints"] = { hips, torso, head, armR, barrel, armL, foreL };
  const skin = [pelvis, chest, skull, cannon, barrelMesh, upperL, claw];
  for (const [name, s] of [["L", -1], ["R", 1]] as const) {
    const hip = w.joint(hips, s * 0.62, -0.05, 0);
    const thigh = w.mesh("mech-thigh", w.hard, (k) =>
      k.box(0.34, 0.86, 0.44, B, [0, -0.42, 0], undefined, 0.07)
        .box(0.22, 0.72, 0.52, D, [0, -0.42, 0.04], undefined, 0.04)
        .box(0.38, 0.14, 0.24, A, [0, -0.16, -0.16], undefined, 0.03)
        .cyl(0.19, 0.19, 0.4, S, [0, -0.86, 0], [0, 0, Math.PI / 2], 14),
    );
    hip.add(thigh);
    const knee = w.joint(hip, 0, -0.86, 0);
    const shin = w.mesh("mech-shin", w.hard, (k) => {
      k.box(0.28, 0.82, 0.32, G, [0, -0.42, 0.02], undefined, 0.05)
        .box(0.38, 0.74, 0.22, B, [0, -0.36, -0.17], [-0.08, 0, 0], 0.06)
        .box(0.32, 0.22, 0.14, D, [0, -0.04, -0.22], [-0.2, 0, 0], 0.04)
        // Hydraulic rear damper piston + 3-toed heavy armored foot.
        .cyl(0.046, 0.046, 0.64, S, [0, -0.4, 0.23], [0.1, 0, 0], 10)
        .box(0.44, 0.15, 0.8, D, [0, -0.86, -0.08], undefined, 0.04)
        .box(0.14, 0.1, 0.3, S, [-0.17, -0.88, -0.45], [0, 0.12, 0], 0.03)
        .box(0.14, 0.1, 0.32, S, [0, -0.88, -0.48], undefined, 0.03)
        .box(0.14, 0.1, 0.3, S, [0.17, -0.88, -0.45], [0, -0.12, 0], 0.03);
    });
    knee.add(shin);
    joints[`hip${name}`] = hip;
    joints[`knee${name}`] = knee;
    skin.push(thigh, shin);
  }
  return { root, joints, skin, eyes: [eye] };
}
