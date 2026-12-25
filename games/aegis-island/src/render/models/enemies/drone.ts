import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;
const A = PAL.aegisDeep;

/**
 * AEGIS Drone: armored quad-rotor hunter-killer with ducted shrouds, counter-rotating dual-blade
 * rotors (`rotor0..3`), gimballed optic turret (`eyeGimbal`), volumetric ground-sweeping scan cone
 * (`scanCone`), and twin under-slung pulse blasters.
 */
export function drone(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0, 0);

  const hull = w.mesh("drone-hull", w.hard, (k) => {
    // Sculpted aerodynamic armored carapace.
    k.profile(
      [
        [-0.66, 0.02], [-0.52, 0.22], [-0.1, 0.32], [0.44, 0.26],
        [0.66, 0.06], [0.52, -0.18], [0.1, -0.25], [-0.42, -0.2],
      ],
      0.48,
      B,
      [0, 0, 0],
      [0, Math.PI / 2, 0],
      0.05,
    );
    k.box(0.62, 0.14, 0.54, D, [0, 0.02, 0.1], undefined, 0.03)
      .box(0.26, 0.11, 0.74, A, [0, 0.28, 0.04], undefined, 0.03);
    // Dorsal heat-sink fins.
    for (let i = 0; i < 4; i++) k.box(0.32, 0.04, 0.04, G, [0, 0.26, -0.18 + i * 0.16], undefined, 0.008);
    // 4 swept rotor arms, ducted shrouds with crossbar guards, and twin under-slung pulse blasters.
    for (const s of [-1, 1]) {
      k.box(0.66, 0.08, 0.15, G, [s * 0.52, 0.06, -0.29], [0, s * 0.35, 0], 0.02)
        .box(0.66, 0.08, 0.15, G, [s * 0.52, 0.06, 0.37], [0, -s * 0.35, 0], 0.02)
        .torus(0.33, 0.048, S, [s * 0.88, 0.08, -0.43], [Math.PI / 2, 0, 0], 20)
        .torus(0.33, 0.048, S, [s * 0.88, 0.08, 0.51], [Math.PI / 2, 0, 0], 20)
        .cyl(0.075, 0.095, 0.16, D, [s * 0.88, 0.06, -0.43], undefined, 12)
        .cyl(0.075, 0.095, 0.16, D, [s * 0.88, 0.06, 0.51], undefined, 12)
        // Twin under-slung pulse cannons with muzzle shrouds.
        .cyl(0.038, 0.038, 0.66, D, [s * 0.14, -0.27, -0.35], [Math.PI / 2, 0, 0], 10)
        .cyl(0.048, 0.048, 0.12, S, [s * 0.14, -0.27, -0.64], [Math.PI / 2, 0, 0], 10)
        .box(0.13, 0.13, 0.34, G, [s * 0.14, -0.25, -0.04], undefined, 0.025);
    }
    // Twin comms antennas.
    k.cyl(0.012, 0.014, 0.48, D, [0.14, 0.48, 0.36], [0.25, 0, 0], 6)
      .cyl(0.01, 0.012, 0.34, D, [-0.14, 0.42, 0.32], [0.2, 0, 0], 6);
  });
  body.add(hull);

  // Side chassis accent lights.
  const sideGlow = w.mesh(
    "drone-side",
    w.glow.calm,
    (k) =>
      k.box(0.032, 0.032, 0.4, 0xffffff, [0.3, 0.14, 0.04])
        .box(0.032, 0.032, 0.4, 0xffffff, [-0.3, 0.14, 0.04]),
    false,
  );
  body.add(sideGlow);

  // Gimballed front optic turret + volumetric scan cone sweeping below/ahead!
  const eyeGimbal = w.joint(body, 0, -0.05, -0.56);
  const gimbalShell = w.mesh("drone-gimbal", w.hard, (k) => k.ball(0.175, D, [0, 0, 0]).torus(0.125, 0.022, S, [0, 0, -0.11], undefined, 16));
  const eye = w.mesh("drone-eye", w.glow.calm, (k) => k.ball(0.108, 0xffffff, [0, 0, -0.11]), false);
  const scanCone = w.mesh(
    "drone-scan",
    w.scanCalm,
    (k) => k.add(new THREE.CylinderGeometry(0.1, 1.55, 6.2, 16, 1, true), 0xffffff, [0, 0, -3.22], [Math.PI / 2, 0, 0]),
    false,
  );
  eyeGimbal.add(gimbalShell, eye, scanCone);

  const joints: Rig["joints"] = { body, eyeGimbal, scanCone };
  [
    [-0.88, -0.43],
    [0.88, -0.43],
    [-0.88, 0.51],
    [0.88, 0.51],
  ].forEach(([x, z], i) => {
    const r = w.joint(body, x!, 0.1, z!);
    r.add(
      w.mesh(
        "drone-rotor",
        w.hard,
        (k) =>
          k.box(0.56, 0.014, 0.055, D, [0, 0, 0], [0.22, 0, 0], 0.004)
            .box(0.055, 0.014, 0.56, D, [0, 0, 0], [0, 0, 0.22], 0.004)
            .cyl(0.04, 0.04, 0.04, S, [0, 0.01, 0], undefined, 8),
        false,
      ),
    );
    joints[`rotor${i}`] = r;
  });

  return { root, joints, skin: [hull, gimbalShell], eyes: [eye, sideGlow] };
}
