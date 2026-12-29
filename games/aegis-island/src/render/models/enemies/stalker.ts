import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = 0xd6dfe6;
const G = 0x525c65;
const B = PAL.bone;
const A = PAL.aegisDeep;
const C = 0x262b30;

/**
 * AEGIS Stalker: predatory quadruped hunter with woven carbon-fiber endoskeleton, clearcoat
 * ceramic-white & crimson segmented dorsal spine armor, gleaming brushed-chrome hydraulic leg
 * actuators & serrated mandibles, reflective glass optic shield over glowing eyes, and whip tail.
 */
export function stalker(w: Workshop): Rig {
  const root = new THREE.Group();
  w.contactShadow(root, 0.92, 1.25, 0.035);
  const body = w.joint(root, 0, 0.98, 0);
  const skin: THREE.Mesh[] = [];

  // ---- Torso: carbon-fiber spine + clearcoat dorsal armor + chrome rib slats & joint drums ----
  const hullCarbon = w.mesh("stalker-hull-k", w.carbon, (k) => {
    k.profile(
      [
        [-0.94, 0.06], [-0.74, 0.24], [-0.1, 0.32], [0.62, 0.22],
        [0.9, 0.0], [0.62, -0.17], [-0.2, -0.22], [-0.78, -0.13],
      ],
      0.44,
      C,
      [0, 0, 0],
      [0, Math.PI / 2, 0],
      0.05,
    );
    for (const s of [-1, 1]) {
      k.box(0.08, 0.16, 0.32, G, [s * 0.24, 0.16, -0.44], [0, 0, s * 0.2], 0.02);
    }
  });
  const hullArmor = w.mesh("stalker-hull-a", w.paint, (k) => {
    for (let i = 0; i < 4; i++) {
      const z = -0.45 + i * 0.3;
      k.box(0.37 - i * 0.03, 0.095, 0.245, B, [0, 0.3 - i * 0.012, z], [0.08, 0, 0], 0.032)
        .box(0.125, 0.052, 0.205, A, [0, 0.362 - i * 0.012, z + 0.02], [0.1, 0, 0], 0.016);
    }
  });
  const hullChrome = w.mesh("stalker-hull-c", w.chrome, (k) => {
    for (let i = 0; i < 5; i++) {
      k.box(0.53 - i * 0.035, 0.056, 0.102, S, [0, 0.12, -0.32 + i * 0.22], undefined, 0.02);
    }
    for (const s of [-1, 1]) {
      k.cyl(0.145, 0.145, 0.17, S, [s * 0.28, 0, -0.48], [0, 0, Math.PI / 2], 16)
        .cyl(0.145, 0.145, 0.17, S, [s * 0.28, 0, 0.5], [0, 0, Math.PI / 2], 16);
    }
  });
  const coreGlow = w.mesh(
    "stalker-core",
    w.glow.calm,
    (k) =>
      k.box(0.03, 0.035, 0.84, 0xffffff, [0.245, 0.16, 0.02])
        .box(0.03, 0.035, 0.84, 0xffffff, [-0.245, 0.16, 0.02]),
    false,
  );
  body.add(hullCarbon, hullArmor, hullChrome, coreGlow);
  skin.push(hullCarbon, hullArmor);

  // ---- Articulated predatory whip-antenna tail ----
  const tail = w.joint(body, 0, 0.1, 0.84);
  const tailMesh = w.mesh("stalker-tail-f", w.carbon, (k) => {
    k.box(0.078, 0.078, 0.36, C, [0, 0.05, 0.16], [0.28, 0, 0], 0.02)
      .box(0.052, 0.052, 0.42, D, [0, 0.18, 0.5], [0.42, 0, 0], 0.015);
  });
  const tailChrome = w.mesh("stalker-tail-c", w.chrome, (k) => {
    k.cyl(0.018, 0.026, 0.38, S, [0, 0.34, 0.8], [1.05, 0, 0], 10)
      .torus(0.042, 0.01, S, [0, 0.11, 0.33], [0.35, 0, 0], 12);
  });
  const tailTip = w.mesh("stalker-tail-tip", w.glow.calm, (k) => k.ball(0.034, 0xffffff, [0, 0.44, 0.96]), false);
  tail.add(tailMesh, tailChrome, tailTip);
  skin.push(tailMesh);

  // ---- Sculpted angular hunter skull with reflective optic glass & chrome mandibles ----
  const head = w.joint(body, 0, 0.11, -0.88);
  const skullArmor = w.mesh("stalker-head-a", w.paint, (k) => {
    k.profile(
      [[-0.38, -0.02], [-0.22, 0.16], [0.14, 0.18], [0.22, 0], [0.06, -0.15], [-0.24, -0.11]],
      0.32,
      B,
      [0, 0, 0],
      [0, Math.PI / 2, 0],
      0.03,
    );
    for (const s of [-1, 1]) {
      k.box(0.038, 0.185, 0.145, A, [s * 0.15, 0.2, 0.08], [-0.45, 0, s * -0.25], 0.012);
    }
  });
  const skullFrame = w.mesh("stalker-head-f", w.carbon, (k) => {
    k.box(0.365, 0.058, 0.205, C, [0, 0.02, 0.02], undefined, 0.015);
    for (const s of [-1, 1]) {
      k.box(0.044, 0.155, 0.32, D, [s * 0.105, -0.095, -0.15], [0.36, s * -0.16, 0], 0.012);
    }
  });
  const skullChrome = w.mesh("stalker-head-c", w.chrome, (k) => {
    for (const s of [-1, 1]) {
      k.box(0.030, 0.085, 0.17, S, [s * 0.118, -0.165, -0.31], [0.62, s * -0.24, 0], 0.008)
        .cyl(0.024, 0.024, 0.06, S, [s * 0.155, 0.03, -0.08], [0, 0, Math.PI / 2], 12);
    }
  });
  const skullLens = w.mesh("stalker-head-lens", w.sensorLens, (k) => k.box(0.32, 0.078, 0.07, 0xffffff, [0, 0.054, -0.315], undefined, 0.022), false);
  const eye = w.mesh(
    "stalker-eye",
    w.glow.calm,
    (k) =>
      k.box(0.275, 0.034, 0.045, 0xffffff, [0, 0.058, -0.302])
        .box(0.04, 0.028, 0.04, 0xffffff, [0.14, 0.03, -0.278])
        .box(0.04, 0.028, 0.04, 0xffffff, [-0.14, 0.03, -0.278]),
    false,
  );
  head.add(skullArmor, skullFrame, skullChrome, skullLens, eye);
  skin.push(skullArmor, skullFrame);

  // ---- Articulated quadruped hydraulic legs ----
  const joints: Rig["joints"] = { body, head, tail };
  [
    [-1, -0.48],
    [1, -0.48],
    [-1, 0.5],
    [1, 0.5],
  ].forEach(([s, z], i) => {
    const hip = w.joint(body, s! * 0.39, 0, z!);
    const upArmor = w.mesh("stalker-upper-a", w.paint, (k) => k.box(0.145, 0.58, 0.225, B, [0, -0.26, 0], undefined, 0.04));
    const upChrome = w.mesh("stalker-upper-c", w.chrome, (k) =>
      k.cyl(0.03, 0.03, 0.46, S, [0, -0.26, 0.125], [0.12, 0, 0], 10)
        .cyl(0.088, 0.088, 0.2, S, [0, -0.55, 0], [0, 0, Math.PI / 2], 14),
    );
    hip.add(upArmor, upChrome);

    const knee = w.joint(hip, 0, -0.55, 0);
    const lowFrame = w.mesh("stalker-lower-f", w.carbon, (k) => k.box(0.098, 0.57, 0.135, C, [0, -0.27, 0], undefined, 0.03));
    const lowChrome = w.mesh("stalker-lower-c", w.chrome, (k) =>
      k.box(0.125, 0.092, 0.245, S, [0, -0.55, -0.05], undefined, 0.025)
        .box(0.042, 0.052, 0.15, S, [0, -0.56, -0.185], [0.25, 0, 0], 0.009)
        .cyl(0.022, 0.022, 0.44, S, [0, -0.27, 0.09], [0.06, 0, 0], 10),
    );
    knee.add(lowFrame, lowChrome);
    joints[`hip${i}`] = hip;
    joints[`knee${i}`] = knee;
    skin.push(upArmor, lowFrame);
  });

  return { root, joints, skin, eyes: [eye, coreGlow, tailTip] };
}
