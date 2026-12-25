import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;
const T = PAL.humanDeep;

/**
 * Heron Skiff: sleek aerospace twin-outrigger hovercraft with cockpit HUD & dual flight sticks,
 * gimballed vectoring plasma thrusters (`thruster0`/`thruster1`) + dynamic boost plumes,
 * glowing repulsor lift pads, volumetric headlight cones, and under-nose pulse cannon.
 */
export function skiff(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0, 0);

  const hull = w.mesh("skiff-hull", w.hard, (k) => {
    const turn: [number, number, number] = [0, Math.PI / 2, 0];
    // Sculpted aerospace central fuselage.
    k.profile(
      [
        [-2.38, 0.0], [-1.72, 0.28], [-0.55, 0.43], [1.22, 0.45],
        [1.76, 0.31], [1.84, 0.02], [1.24, -0.17], [-1.46, -0.17],
      ],
      0.9,
      B,
      [0, 0, 0],
      turn,
      0.06,
    );
    // Cockpit tub, sculpted pilot seat, dorsal trim, and twin forward canard fins.
    k.box(0.54, 0.1, 1.54, D, [0, 0.43, 0.2], undefined, 0.04)
      .box(0.46, 0.16, 0.82, 0x26211e, [0, 0.53, 0.42], undefined, 0.06)
      .box(0.42, 0.34, 0.12, 0x26211e, [0, 0.68, 0.86], [0.24, 0, 0], 0.05)
      .box(0.24, 0.16, 0.1, G, [0, 0.9, 0.92], [0.16, 0, 0], 0.03)
      .box(0.72, 0.045, 0.96, T, [0, 0.36, -1.14], [-0.14, 0, 0], 0.012)
      // Rear dorsal stabilizer fin with comms probe.
      .profile([[-0.52, 0], [0.54, 0], [0.58, 0.66], [0.22, 0.68]], 0.055, T, [0, 0.42, 1.38], turn, 0.012)
      .cyl(0.012, 0.018, 0.45, S, [0, 1.06, 1.66], [-0.35, 0, 0], 8);
    // Twin outrigger sponsons, cross-wings, intake grilles & flight-stick controls.
    for (const s of [-1, 1]) {
      k.profile(
        [[-1.16, 0], [-0.74, 0.18], [0.84, 0.18], [1.26, 0.02], [0.92, -0.16], [-0.74, -0.15]],
        0.44,
        B,
        [s * 1.02, 0.04, 0.24],
        turn,
        0.05,
      );
      k.box(0.56, 0.08, 0.38, D, [s * 0.62, 0.08, -0.32], [0, s * 0.22, 0], 0.02)
        .box(0.56, 0.08, 0.38, D, [s * 0.62, 0.08, 0.82], [0, -s * 0.12, 0], 0.02)
        // Forward aerodynamic canards + side intake shrouds.
        .box(0.42, 0.035, 0.24, T, [s * 0.64, 0.14, -1.48], [0, s * 0.34, s * -0.12], 0.01)
        .box(0.24, 0.14, 0.2, 0x111316, [s * 1.02, 0.04, -0.78], undefined, 0.02)
        .box(0.22, 0.055, 0.94, T, [s * 1.02, 0.22, 0.2], undefined, 0.015)
        .box(0.11, 0.09, 0.54, D, [s * 0.38, 0.22, 0.3], undefined, 0.02)
        // Cockpit curved flight sticks & armrests.
        .cyl(0.026, 0.026, 0.5, D, [s * 0.22, 0.66, -0.36], [0.5, 0, s * -0.3], 8)
        .cyl(0.032, 0.032, 0.18, 0x151719, [s * 0.34, 0.84, -0.26], [0, 0, Math.PI / 2], 8);
    }
    // Under-nose sensor turret housing & twin pulse barrels.
    k.box(0.24, 0.22, 0.44, G, [0, -0.13, -1.56], undefined, 0.05)
      .cyl(0.028, 0.028, 0.56, D, [-0.05, -0.14, -1.98], [Math.PI / 2, 0, 0], 10)
      .cyl(0.028, 0.028, 0.56, D, [0.05, -0.14, -1.98], [Math.PI / 2, 0, 0], 10);
  });
  body.add(hull);

  // Aerodynamic tinted canopy visor + holographic cockpit HUD console.
  body.add(
    w.mesh("skiff-screen", w.pane, (k) => k.box(0.62, 0.024, 0.52, 0xffffff, [0, 0.74, -0.62], [0.78, 0, 0], 0.012), false),
    w.mesh("skiff-hud", w.glow.human, (k) => k.box(0.32, 0.09, 0.008, 0xffffff, [0, 0.66, -0.44], [-0.4, 0, 0]), false),
  );

  // Gimballed twin vectoring thruster nacelles + volumetric cyan plasma plumes.
  const joints: Rig["joints"] = { body };
  [-1, 1].forEach((s, i) => {
    const thruster = w.joint(body, s * 1.02, 0.04, 1.38);
    thruster.add(
      w.mesh("skiff-thruster", w.hard, (k) => {
        k.cyl(0.21, 0.16, 0.54, G, [0, 0, 0.14], [Math.PI / 2, 0, 0], 20)
          .torus(0.2, 0.032, S, [0, 0, 0.4], undefined, 20)
          .cyl(0.11, 0.14, 0.24, D, [0, 0, 0.24], [Math.PI / 2, 0, 0], 14);
        // 4 vectoring exhaust petals.
        for (let p = 0; p < 4; p++) {
          const a = (p / 4) * Math.PI * 2 + Math.PI / 4;
          k.box(0.08, 0.03, 0.18, D, [Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.44], [0, 0, a], 0.008);
        }
      }),
    );
    const ring = w.mesh("skiff-ring", w.glow.human, (k) => k.cyl(0.145, 0.145, 0.025, 0xffffff, [0, 0, 0.41], [Math.PI / 2, 0, 0], 16), false);
    const plume = w.joint(thruster, 0, 0, 0.44);
    plume.add(w.mesh("skiff-plume", w.beamBoost, (k) => k.add(new THREE.CylinderGeometry(0.14, 0.025, 1.55, 14, 1, true), 0xffffff, [0, 0, 0.78], [Math.PI / 2, 0, 0]), false));
    thruster.add(ring, plume);
    joints[`thruster${i}`] = thruster;
    joints[`plume${i}`] = plume;
    joints[`ring${i}`] = ring;
  });

  // Under-hull glowing repulsor lift pads.
  const pads = w.mesh(
    "skiff-pads",
    w.glow.human,
    (k) => {
      for (const s of [-1, 1]) k.box(0.26, 0.024, 1.48, 0xffffff, [s * 1.02, -0.145, 0.2]);
      k.box(0.52, 0.024, 1.86, 0xffffff, [0, -0.175, 0]);
    },
    false,
  );
  const lamps = w.mesh(
    "skiff-lamps",
    w.glow.off,
    (k) =>
      k.box(0.32, 0.045, 0.055, 0xffffff, [0.3, 0.1, -2.08], [0, 0.28, 0])
        .box(0.32, 0.045, 0.055, 0xffffff, [-0.3, 0.1, -2.08], [0, -0.28, 0]),
    false,
  );
  const beam = w.joint(body, 0, 0, 0);
  beam.visible = false;
  beam.add(
    w.mesh(
      "skiff-beam",
      w.beamHead,
      (k) => {
        for (const s of [-1, 1]) {
          k.add(new THREE.CylinderGeometry(0.12, 1.65, 11.5, 14, 1, true), 0xffffff, [s * 0.34, 0.0, -7.8], [Math.PI / 2 - 0.05, 0, 0]);
        }
      },
      false,
    ),
  );
  const tail = w.mesh(
    "skiff-tail",
    w.glow.tail,
    (k) => k.box(0.56, 0.036, 0.035, 0xffffff, [0, 0.31, 1.78]).ball(0.03, 0xffffff, [0, 1.08, 1.74]),
    false,
  );
  body.add(pads, lamps, beam, tail);
  const turret = w.joint(body, 0, -0.14, -1.72);
  const gun = w.joint(turret, 0, 0, 0);
  Object.assign(joints, { lamps, beam, tail, turret, gun, pads });
  return { root, joints, skin: [hull], eyes: [] };
}
