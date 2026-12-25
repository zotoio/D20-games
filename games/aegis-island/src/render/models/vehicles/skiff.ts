import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";
import { attachDashboardPanel } from "./dashboard.ts";

const D = PAL.graphite;
const S = PAL.steel;
const B = PAL.bone;
const T = PAL.humanDeep;
const LEATHER = 0x26201c;
const LEATHER_ACCENT = 0x383029;

/**
 * Heron Skiff: clearcoat aerospace twin-outrigger hovercraft/watercraft with curved 3-panel smoked
 * Fresnel canopy, stitched marine leather & woven carbon cockpit, live glass-cockpit flight deck MFD
 * (artificial horizon, airspeed/knots, compass tape, repulsor altimeter & boost bars behind reflective
 * cover glass), articulated dual HOTAS flight sticks, gimballed chrome plasma thrusters, glowing
 * repulsor lift pads, and twin under-nose pulse cannon.
 */
export function skiff(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0, 0);
  const turn: [number, number, number] = [0, Math.PI / 2, 0];

  // Clearcoat pearl-bone & teal aerospace fuselage, outrigger pontoons, canards & dorsal fin.
  const paintHull = w.mesh("skiff-paint", w.paint, (k) => {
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
    // Forward nose aero deck & swept dorsal stabilizer fin.
    k.box(0.72, 0.048, 0.96, T, [0, 0.36, -1.14], [-0.14, 0, 0], 0.014)
      .profile([[-0.52, 0], [0.54, 0], [0.58, 0.66], [0.22, 0.68]], 0.058, T, [0, 0.42, 1.38], turn, 0.012);
    // Twin outrigger sponsons, forward canard wings & teal sponson deck inlays.
    for (const s of [-1, 1]) {
      k.profile(
        [[-1.16, 0], [-0.74, 0.18], [0.84, 0.18], [1.26, 0.02], [0.92, -0.16], [-0.74, -0.15]],
        0.44,
        B,
        [s * 1.02, 0.04, 0.24],
        turn,
        0.05,
      );
      k.box(0.44, 0.036, 0.25, T, [s * 0.64, 0.14, -1.48], [0, s * 0.34, s * -0.12], 0.01)
        .box(0.22, 0.055, 0.94, T, [s * 1.02, 0.22, 0.2], undefined, 0.015);
    }
  });

  // Woven 2x2 aerospace carbon fiber: cockpit tub, cross-wing spars, intake cowls & recessed avionics fascia.
  const carbonTrim = w.mesh("skiff-carbon", w.carbon, (k) => {
    k.box(0.58, 0.1, 1.56, 0x22262b, [0, 0.43, 0.2], undefined, 0.04)
      // Sculpted avionics console backplate cleanly BEHIND the live glass-cockpit MFD (z = -0.43).
      .box(0.58, 0.23, 0.048, 0x202429, [0, 0.725, -0.478], [-0.44, 0, 0], 0.016)
      .box(0.46, 0.068, 0.14, 0x1c2025, [0, 0.565, -0.34], [-0.18, 0, 0], 0.014)
      // Under-nose sensor turret housing.
      .box(0.24, 0.22, 0.44, 0x252a30, [0, -0.13, -1.56], undefined, 0.05);
    for (const s of [-1, 1]) {
      k.box(0.56, 0.08, 0.38, 0x23272c, [s * 0.62, 0.08, -0.32], [0, s * 0.22, 0], 0.02)
        .box(0.56, 0.08, 0.38, 0x23272c, [s * 0.62, 0.08, 0.82], [0, -s * 0.12, 0], 0.02)
        .box(0.25, 0.15, 0.22, 0x14171b, [s * 1.02, 0.04, -0.78], undefined, 0.022)
        // Sculpted side cockpit coaming & armrest pods.
        .box(0.11, 0.14, 0.96, 0x22262b, [s * 0.34, 0.56, 0.06], undefined, 0.025);
    }
  });

  // Stitched marine cockpit leather: sleek glare-shield coaming hood & ergonomic bolster pilot seat.
  const leatherTrim = w.mesh("skiff-leather", w.leather, (k) => {
    // Low-profile glare-shield brow shading the MFD top without obstructing pilot sightlines.
    k.box(0.6, 0.036, 0.13, LEATHER, [0, 0.848, -0.505], [0.06, 0, 0], 0.016)
      .box(0.46, 0.16, 0.82, LEATHER, [0, 0.53, 0.42], undefined, 0.06)
      .box(0.42, 0.36, 0.12, LEATHER, [0, 0.69, 0.86], [0.24, 0, 0], 0.05)
      .box(0.24, 0.16, 0.1, LEATHER_ACCENT, [0, 0.91, 0.92], [0.16, 0, 0], 0.03);
    for (const s of [-1, 1]) {
      k.box(0.085, 0.2, 0.72, LEATHER_ACCENT, [s * 0.24, 0.58, 0.42], [0, 0, s * -0.15], 0.03)
        .box(0.09, 0.05, 0.42, LEATHER_ACCENT, [s * 0.34, 0.64, 0.12], undefined, 0.02);
    }
  });

  // Brushed aerospace titanium/chrome: flush canopy A-frame rails, MFD bezels, switches, marine rails, pitot & cannons.
  const chromeTrim = w.mesh("skiff-chrome", w.chrome, (k) => {
    // Dorsal pitot/comms probe.
    k.cyl(0.012, 0.018, 0.48, S, [0, 1.06, 1.66], [-0.35, 0, 0], 10)
      // Twin under-nose fluted pulse barrels.
      .cyl(0.028, 0.032, 0.58, S, [-0.055, -0.14, -1.98], [Math.PI / 2, 0, 0], 12)
      .cyl(0.028, 0.032, 0.58, S, [0.055, -0.14, -1.98], [Math.PI / 2, 0, 0], 12)
      // MFD machined upper/lower & side bezel rails cleanly framing the live flight screen.
      .box(0.525, 0.014, 0.016, S, [0, 0.822, -0.472], [-0.44, 0, 0], 0.003)
      .box(0.525, 0.014, 0.016, S, [0, 0.642, -0.388], [-0.44, 0, 0], 0.003)
      // Canopy lower sill & top header trim bar.
      .box(0.64, 0.022, 0.028, S, [0, 0.61, -0.84], [0.22, 0, 0], 0.008)
      .box(0.62, 0.016, 0.02, S, [0, 1.02, -0.45], [-0.6, 0, 0], 0.006);

    // Physical row of 6 aerospace toggle switches below the MFD.
    for (let i = 0; i < 6; i++) {
      const sx = -0.15 + i * 0.06;
      k.cyl(0.0045, 0.0055, 0.028, S, [sx, 0.6, -0.32], [0.4 + (i % 2) * 0.35, 0, 0], 8);
    }
    // Flush canopy A-pillar bow struts hugging the windshield edges, side marine grab rails & intake hubs.
    for (const s of [-1, 1]) {
      k.box(0.014, 0.195, 0.016, S, [s * 0.258, 0.732, -0.43], [-0.44, 0, 0], 0.003)
        // Flush swept canopy A-pillar rail aligned to the windshield rake (from [s*0.31,0.61,-0.84] up to [s*0.30,1.02,-0.45]).
        .cyl(0.016, 0.018, 0.57, S, [s * 0.308, 0.815, -0.645], [0.76, 0, 0], 10)
        // Sponson marine grab rail.
        .cyl(0.015, 0.015, 0.92, S, [s * 1.18, 0.25, 0.2], [Math.PI / 2, 0, 0], 10)
        .cyl(0.012, 0.012, 0.09, S, [s * 1.14, 0.21, -0.22], [0, 0, s * -0.4], 8)
        .cyl(0.012, 0.012, 0.09, S, [s * 1.14, 0.21, 0.62], [0, 0, s * -0.4], 8)
        // Intake turbine hub cone inside each sponson scoop.
        .cyl(0.015, 0.055, 0.14, S, [s * 1.02, 0.04, -0.83], [Math.PI / 2, 0, 0], 12);
    }
  });

  // Backlit avionics switch LEDs below MFD.
  const avionicsLeds = w.mesh(
    "skiff-avionics-leds",
    w.glow.amber,
    (k) => {
      for (let i = 0; i < 6; i++) {
        k.box(0.014, 0.006, 0.006, 0xffffff, [-0.15 + i * 0.06, 0.606, -0.345], [-0.18, 0, 0], 0.001);
      }
    },
    false,
  );

  // Sleek aerodynamic smoked canopy windscreen swept cleanly back between the chrome sill, A-pillars and header bar.
  const canopy = w.mesh(
    "skiff-screen",
    w.pane,
    (k) => {
      k.box(0.61, 0.018, 0.56, 0xffffff, [0, 0.815, -0.645], [-0.81, 0, 0], 0.008);
    },
    false,
  );

  // Compact reflective canopy wing mirrors mounted neatly on the A-pillar rails.
  const mirrors = w.mesh(
    "skiff-mirrors",
    w.mirror,
    (k) => {
      for (const s of [-1, 1]) {
        k.box(0.08, 0.042, 0.008, 0xffffff, [s * 0.355, 0.89, -0.57], [0.06, s * -0.24, 0], 0.002);
      }
    },
    false,
  );

  body.add(paintHull, carbonTrim, leatherTrim, chromeTrim, avionicsLeds, canopy, mirrors);

  // Live wide aerospace glass-cockpit MFD (artificial horizon, knots, heading tape, repulsor altitude, boost/hull).
  const dash = attachDashboardPanel(w, body, "skiff-mfd", [0, 0.732, -0.428], [-0.44, 0, 0], 0.5, 0.19);

  // Articulated dual HOTAS flight sticks (carbon stalk, stitched leather ergonomic grip, chrome trigger guard).
  const joints: Rig["joints"] = { body, dash };
  for (const [s, key] of [[-1, "stickL"], [1, "stickR"]] as const) {
    const stick = w.joint(body, s * 0.25, 0.56, -0.24);
    stick.add(
      w.mesh(`skiff-stick-stalk-${key}`, w.carbon, (k) =>
        k.cyl(0.022, 0.026, 0.24, 0x202429, [0, 0.12, -0.04], [0.28, 0, s * -0.18], 10),
      ),
      w.mesh(`skiff-stick-grip-${key}`, w.leather, (k) =>
        k.cyl(0.026, 0.024, 0.14, LEATHER, [s * 0.03, 0.24, -0.07], [0.22, 0, s * -0.12], 12),
      ),
      w.mesh(`skiff-stick-hw-${key}`, w.chrome, (k) =>
        k.ball(0.018, S, [s * 0.036, 0.31, -0.085], undefined, 10)
          .box(0.014, 0.042, 0.032, S, [s * 0.025, 0.25, -0.10], [0.22, 0, 0], 0.004),
      ),
    );
    joints[key] = stick;
  }

  // Gimballed twin vectoring thruster nacelles (brushed titanium bells + carbon vectoring petals + plasma plumes).
  [-1, 1].forEach((s, i) => {
    const thruster = w.joint(body, s * 1.02, 0.04, 1.38);
    thruster.add(
      w.mesh("skiff-thruster-bell", w.chrome, (k) =>
        k.cyl(0.21, 0.16, 0.54, S, [0, 0, 0.14], [Math.PI / 2, 0, 0], 22)
          .torus(0.2, 0.032, S, [0, 0, 0.4], undefined, 22),
      ),
      w.mesh("skiff-thruster-petals", w.carbon, (k) => {
        k.cyl(0.11, 0.14, 0.24, D, [0, 0, 0.24], [Math.PI / 2, 0, 0], 14);
        for (let p = 0; p < 4; p++) {
          const a = (p / 4) * Math.PI * 2 + Math.PI / 4;
          k.box(0.082, 0.032, 0.18, 0x22262b, [Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.44], [0, 0, a], 0.008);
        }
      }),
    );
    const ring = w.mesh("skiff-ring", w.glow.human, (k) => k.cyl(0.145, 0.145, 0.025, 0xffffff, [0, 0, 0.41], [Math.PI / 2, 0, 0], 18), false);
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
  return { root, joints, skin: [paintHull, carbonTrim], eyes: [] };
}
