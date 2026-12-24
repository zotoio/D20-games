import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;
const A = PAL.aegisDeep;

/**
 * AEGIS Stalker: predatory quadruped hunter with segmented dorsal armor, exposed mechanical ribs
 * over a glowing core, articulated hunter skull with mandibles & sensor ears, hydraulic legs
 * with razor claws, and an articulated swaying whip-antenna tail (`tail` joint).
 */
export function stalker(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0.98, 0);

  const hull = w.mesh("stalker-hull", w.hard, (k) => {
    k.profile(
      [
        [-0.94, 0.06], [-0.74, 0.24], [-0.1, 0.32], [0.62, 0.22],
        [0.9, 0.0], [0.62, -0.17], [-0.2, -0.22], [-0.78, -0.13],
      ],
      0.44,
      D,
      [0, 0, 0],
      [0, Math.PI / 2, 0],
      0.05,
    );
    // Segmented dorsal armor spine plates & crimson ridge.
    for (let i = 0; i < 4; i++) {
      const z = -0.45 + i * 0.3;
      k.box(0.36 - i * 0.03, 0.09, 0.24, B, [0, 0.3 - i * 0.012, z], [0.08, 0, 0], 0.03)
        .box(0.12, 0.05, 0.2, A, [0, 0.36 - i * 0.012, z + 0.02], [0.1, 0, 0], 0.015);
    }
    // Mechanical rib slats along flanks + articulated shoulder/hip sockets.
    for (let i = 0; i < 5; i++) k.box(0.52 - i * 0.035, 0.055, 0.1, S, [0, 0.12, -0.32 + i * 0.22], undefined, 0.02);
    for (const s of [-1, 1]) {
      k.cyl(0.14, 0.14, 0.16, S, [s * 0.28, 0, -0.48], [0, 0, Math.PI / 2], 12)
        .cyl(0.14, 0.14, 0.16, S, [s * 0.28, 0, 0.5], [0, 0, Math.PI / 2], 12)
        .box(0.08, 0.16, 0.32, G, [s * 0.24, 0.16, -0.44], [0, 0, s * 0.2], 0.02);
    }
  });
  body.add(hull);

  // Glowing side core strips on torso.
  const coreGlow = w.mesh(
    "stalker-core",
    w.glow.calm,
    (k) =>
      k.box(0.03, 0.035, 0.84, 0xffffff, [0.245, 0.16, 0.02])
        .box(0.03, 0.035, 0.84, 0xffffff, [-0.245, 0.16, 0.02]),
    false,
  );
  body.add(coreGlow);

  // Articulated predatory whip-antenna tail (`tail` joint).
  const tail = w.joint(body, 0, 0.1, 0.84);
  const tailMesh = w.mesh("stalker-tail", w.hard, (k) => {
    k.box(0.075, 0.075, 0.36, G, [0, 0.05, 0.16], [0.28, 0, 0], 0.02)
      .box(0.05, 0.05, 0.42, D, [0, 0.18, 0.5], [0.42, 0, 0], 0.015)
      .cyl(0.016, 0.024, 0.36, S, [0, 0.34, 0.8], [1.05, 0, 0], 8);
  });
  const tailTip = w.mesh("stalker-tail-tip", w.glow.calm, (k) => k.ball(0.034, 0xffffff, [0, 0.44, 0.96]), false);
  tail.add(tailMesh, tailTip);

  // Sculpted angular hunter skull with sensor fins & articulated mandibles.
  const head = w.joint(body, 0, 0.11, -0.88);
  const skull = w.mesh("stalker-head", w.hard, (k) => {
    k.profile(
      [[-0.38, -0.02], [-0.22, 0.16], [0.14, 0.18], [0.22, 0], [0.06, -0.15], [-0.24, -0.11]],
      0.32,
      B,
      [0, 0, 0],
      [0, Math.PI / 2, 0],
      0.03,
    );
    k.box(0.38, 0.055, 0.2, D, [0, 0.02, 0.02], undefined, 0.015);
    for (const s of [-1, 1]) {
      // Predatory mandibles + swept sensor ears.
      k.box(0.045, 0.17, 0.36, D, [s * 0.125, -0.12, -0.17], [0.42, s * -0.12, 0], 0.01)
        .box(0.03, 0.09, 0.18, S, [s * 0.14, -0.19, -0.34], [0.7, s * -0.22, 0], 0.008)
        .box(0.035, 0.18, 0.14, A, [s * 0.15, 0.2, 0.08], [-0.45, 0, s * -0.25], 0.01);
    }
  });
  head.add(skull);
  const eye = w.mesh(
    "stalker-eye",
    w.glow.calm,
    (k) =>
      k.box(0.28, 0.038, 0.05, 0xffffff, [0, 0.058, -0.31])
        .box(0.04, 0.028, 0.04, 0xffffff, [0.14, 0.03, -0.28])
        .box(0.04, 0.028, 0.04, 0xffffff, [-0.14, 0.03, -0.28]),
    false,
  );
  head.add(eye);

  const joints: Rig["joints"] = { body, head, tail };
  const skin = [hull, skull, tailMesh];
  [
    [-1, -0.48],
    [1, -0.48],
    [-1, 0.5],
    [1, 0.5],
  ].forEach(([s, z], i) => {
    const hip = w.joint(body, s! * 0.39, 0, z!);
    const up = w.mesh("stalker-upper", w.hard, (k) =>
      k.box(0.14, 0.58, 0.22, B, [0, -0.26, 0], undefined, 0.04)
        .cyl(0.028, 0.028, 0.44, S, [0, -0.26, 0.12], [0.12, 0, 0], 8)
        .cyl(0.085, 0.085, 0.19, S, [0, -0.55, 0], [0, 0, Math.PI / 2], 12),
    );
    hip.add(up);
    const knee = w.joint(hip, 0, -0.55, 0);
    const low = w.mesh("stalker-lower", w.hard, (k) =>
      k.box(0.095, 0.57, 0.13, D, [0, -0.27, 0], undefined, 0.03)
        .box(0.12, 0.09, 0.24, S, [0, -0.55, -0.05], undefined, 0.025)
        .box(0.04, 0.05, 0.14, B, [0, -0.56, -0.18], [0.25, 0, 0], 0.008),
    );
    knee.add(low);
    joints[`hip${i}`] = hip;
    joints[`knee${i}`] = knee;
    skin.push(up, low);
  });

  return { root, joints, skin, eyes: [eye, coreGlow, tailTip] };
}
