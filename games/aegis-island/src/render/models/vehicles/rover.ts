import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;
const PAINT = 0x727a5d;

/**
 * Mule Rover: sculpted multi-part armored off-road chassis, articulated suspension A-arms & coilovers,
 * detailed cockpit interior with glowing telemetry dash, tubular roll cage & cargo bed, volumetric
 * headlight cones, dynamic brake lights, boost exhaust flames, and twin-barrel roof autocannon.
 */
export function rover(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0, 0);

  const hull = w.mesh("rover-hull", w.hard, (k) => {
    const turn: [number, number, number] = [0, Math.PI / 2, 0];
    // Sculpted armored monocoque profile.
    k.profile(
      [
        [-2.08, 0.6], [-2.02, 0.94], [-1.52, 1.04], [-0.94, 1.12], [-0.74, 0.98],
        [0.88, 0.98], [1.06, 1.24], [1.96, 1.2], [2.08, 0.68], [1.62, 0.48], [-1.62, 0.46],
      ],
      1.38,
      PAINT,
      [0, 0, 0],
      turn,
      0.05,
    );
    // Heavy steel underbody chassis rails, front skid plate, reinforced bullbar with winch & tow shackles.
    k.box(1.16, 0.22, 3.74, D, [0, 0.46, 0], undefined, 0.05)
      .box(1.06, 0.08, 0.64, S, [0, 0.42, -1.86], [0.46, 0, 0], 0.02)
      .box(1.58, 0.22, 0.22, D, [0, 0.6, -2.14], undefined, 0.05)
      .box(1.54, 0.22, 0.22, D, [0, 0.66, 2.12], undefined, 0.05)
      // Bullbar tubular brush guard + recovery winch drum.
      .cyl(0.036, 0.036, 1.22, D, [0, 1.0, -2.2], [0, 0, Math.PI / 2], 10)
      .cyl(0.09, 0.09, 0.34, S, [0, 0.72, -2.2], [0, 0, Math.PI / 2], 12);
    // Hood intake scoop, radiator grille slats, and armored cowl vents.
    k.box(0.94, 0.05, 0.76, B, [0, 1.11, -1.44], [-0.12, 0, 0], 0.02)
      .box(0.56, 0.1, 0.54, D, [0, 1.12, -1.4], [-0.12, 0, 0], 0.02)
      .box(0.82, 0.26, 0.08, 0x111315, [0, 0.82, -2.07], undefined, 0.015);
    for (let i = 0; i < 4; i++) k.box(0.76, 0.022, 0.05, G, [0, 0.74 + i * 0.055, -2.1], undefined, 0.005);
    for (let i = 0; i < 3; i++) k.box(0.46, 0.016, 0.05, G, [0, 1.165, -1.24 - i * 0.14], [-0.12, 0, 0], 0.004);

    // Dual rear exhaust / boost thruster nozzles.
    for (const s of [-1, 1]) {
      k.cyl(0.075, 0.09, 0.26, S, [s * 0.42, 0.52, 2.22], [Math.PI / 2, 0, 0], 12)
        .cyl(0.055, 0.055, 0.06, 0x090a0c, [s * 0.42, 0.52, 2.34], [Math.PI / 2, 0, 0], 10)
        // Bullbar vertical struts + red tow shackles.
        .cyl(0.034, 0.034, 0.42, D, [s * 0.48, 0.8, -2.18], [-0.16, 0, 0], 8)
        .torus(0.055, 0.016, PAL.aegisDeep, [s * 0.56, 0.56, -2.26], [0, Math.PI / 2, 0], 12);
      // Flared armored wheel arches, mudflaps, rock-sliders, side body armor & wing mirrors.
      k.box(0.54, 0.1, 1.2, PAINT, [s * 0.99, 1.11, -1.28], undefined, 0.04)
        .box(0.54, 0.1, 1.2, PAINT, [s * 0.99, 1.14, 1.3], undefined, 0.04)
        .box(0.52, 0.28, 0.08, PAINT, [s * 0.99, 0.99, -1.86], [-0.42, 0, 0], 0.03)
        .box(0.52, 0.28, 0.08, PAINT, [s * 0.99, 1.03, 1.88], [0.42, 0, 0], 0.03)
        .box(0.42, 0.28, 0.03, 0x141618, [s * 0.98, 0.42, 1.94], [0.1, 0, 0], 0.008)
        .box(0.28, 0.1, 1.54, D, [s * 0.88, 0.49, 0], undefined, 0.03)
        .cyl(0.034, 0.034, 1.48, S, [s * 0.98, 0.46, 0], [Math.PI / 2, 0, 0], 8)
        .box(0.07, 0.42, 1.26, B, [s * 0.72, 0.86, 0.06], undefined, 0.02)
        // Wing mirrors.
        .box(0.14, 0.12, 0.06, D, [s * 0.88, 1.22, -0.78], [0, s * -0.2, 0], 0.02)
        .box(0.18, 0.03, 0.03, D, [s * 0.76, 1.16, -0.76], undefined, 0.008);
      // Heavy tubular roll cage.
      const bar = (x: number, y: number, z: number, len: number, rx: number, rz = 0) => k.cyl(0.044, 0.044, len, D, [x, y, z], [rx, 0, rz], 10);
      bar(s * 0.67, 1.44, -0.72, 1.06, 0.42);
      bar(s * 0.67, 1.52, 0.92, 1.04, -0.12);
      bar(s * 0.67, 1.92, 0.14, 1.54, Math.PI / 2);
      bar(s * 0.67, 1.46, 1.32, 1.02, -0.86);
      // Sculpted racing bucket seats with side bolsters & shoulder harness straps.
      k.box(0.44, 0.14, 0.52, D, [s * 0.34, 0.92, 0.12], undefined, 0.05)
        .box(0.44, 0.66, 0.14, D, [s * 0.34, 1.26, 0.44], [0.18, 0, 0], 0.05)
        .box(0.24, 0.2, 0.12, G, [s * 0.34, 1.62, 0.5], [0.12, 0, 0], 0.04)
        .box(0.06, 0.44, 0.03, PAL.rust, [s * 0.24, 1.3, 0.36], [0.18, 0, 0], 0.008)
        .box(0.06, 0.44, 0.03, PAL.rust, [s * 0.44, 1.3, 0.36], [0.18, 0, 0], 0.008);
      // Rear cargo bed: tactical supply cases + red fuel jerrycan on left, comms battery on right.
      k.box(0.36, 0.3, 0.5, s < 0 ? PAL.rust : PAL.olive, [s * 0.38, 1.36, 1.54], undefined, 0.05)
        .box(0.38, 0.04, 0.1, D, [s * 0.38, 1.52, 1.54], undefined, 0.01);
      // Recessed armoured headlight bezels.
      k.cyl(0.17, 0.17, 0.09, S, [s * 0.53, 0.88, -2.04], [Math.PI / 2, 0, 0], 14);
    }
    // Roof crossbars, armored roof rack plate, dashboard console, and whip antenna.
    for (const z of [-0.62, 0.12, 0.88]) k.cyl(0.042, 0.042, 1.38, D, [0, 1.92, z], [0, 0, Math.PI / 2], 10);
    k.box(1.16, 0.05, 0.92, G, [0, 1.95, 0.3], undefined, 0.015)
      // Windshield frame & twin wipers.
      .box(1.26, 0.06, 0.08, D, [0, 1.88, -0.58], undefined, 0.015)
      .box(1.26, 0.06, 0.08, D, [0, 1.12, -0.92], undefined, 0.015)
      .box(0.02, 0.34, 0.02, D, [-0.28, 1.3, -0.84], [0.42, 0, -0.35], 0.004)
      .box(0.02, 0.34, 0.02, D, [0.24, 1.3, -0.84], [0.42, 0, -0.35], 0.004)
      // Cockpit instrument binnacle & gear shifter.
      .box(1.22, 0.24, 0.34, D, [0, 1.07, -0.66], [0.28, 0, 0], 0.05)
      .box(0.32, 0.14, 0.06, G, [0, 1.14, -0.5], [-0.3, 0, 0], 0.015)
      .cyl(0.018, 0.018, 0.26, S, [0, 0.98, -0.22], [-0.2, 0, 0], 8)
      .ball(0.036, D, [0, 1.11, -0.26])
      // Rear whip comms antenna.
      .cyl(0.012, 0.016, 1.4, D, [0.62, 2.55, 0.92], [0.06, 0, 0], 8);
  });
  body.add(hull);

  // Tinted windshield + glowing cockpit telemetry display.
  body.add(
    w.mesh("rover-screen", w.pane, (k) => k.box(1.2, 0.03, 0.76, 0xffffff, [0, 1.48, -0.78], [0.42 + Math.PI / 2, 0, 0], 0.01), false),
    w.mesh(
      "rover-dash",
      w.glow.human,
      (k) =>
        k.box(0.24, 0.08, 0.01, 0xffffff, [0, 1.15, -0.468], [-0.3, 0, 0])
          .box(0.18, 0.05, 0.01, 0xffffff, [-0.34, 1.16, -0.48], [-0.3, 0, 0]),
      false,
    ),
  );

  // Steering wheel on its own joint.
  const wheelRing = w.joint(body, -0.34, 1.17, -0.42);
  wheelRing.add(
    w.mesh(
      "rover-steer",
      w.hard,
      (k) =>
        k.torus(0.175, 0.022, D, [0, 0, 0], [-0.5, 0, 0])
          .box(0.3, 0.022, 0.032, S, [0, 0, 0], [-0.5, 0, 0])
          .box(0.026, 0.16, 0.024, S, [0, -0.07, 0.04], [-0.5, 0, 0]),
      false,
    ),
  );

  // Headlight bulbs + roof LED lightbar + volumetric headlight cones (toggled with `lights`).
  const lamps = w.mesh(
    "rover-lamps",
    w.glow.off,
    (k) =>
      k.cyl(0.13, 0.13, 0.035, 0xffffff, [0.53, 0.88, -2.1], [Math.PI / 2, 0, 0], 14)
        .cyl(0.13, 0.13, 0.035, 0xffffff, [-0.53, 0.88, -2.1], [Math.PI / 2, 0, 0], 14)
        .box(0.96, 0.065, 0.045, 0xffffff, [0, 1.98, -0.66]),
    false,
  );
  const beam = w.joint(body, 0, 0, 0);
  beam.visible = false;
  beam.add(
    w.mesh(
      "rover-beam",
      w.beamHead,
      (k) => {
        for (const s of [-1, 1]) {
          k.add(new THREE.CylinderGeometry(0.14, 1.75, 11, 14, 1, true), 0xffffff, [s * 0.53, 0.72, -7.5], [Math.PI / 2 - 0.04, 0, 0]);
        }
      },
      false,
    ),
  );

  // Rear tail/brake lights + dual exhaust boost flame cones.
  const tail = w.mesh(
    "rover-tail",
    w.glow.tail,
    (k) =>
      k.box(0.28, 0.075, 0.035, 0xffffff, [0.5, 0.9, 2.09])
        .box(0.28, 0.075, 0.035, 0xffffff, [-0.5, 0.9, 2.09])
        .box(0.36, 0.04, 0.03, 0xffffff, [0, 1.94, 0.92]),
    false,
  );
  const boostFx = w.joint(body, 0, 0, 0);
  boostFx.visible = false;
  boostFx.add(
    w.mesh(
      "rover-boost",
      w.beamBoostWarm,
      (k) => {
        for (const s of [-1, 1]) {
          k.add(new THREE.CylinderGeometry(0.065, 0.015, 1.25, 10, 1, true), 0xffffff, [s * 0.42, 0.52, 2.95], [Math.PI / 2, 0, 0]);
        }
      },
      false,
    ),
  );
  body.add(lamps, beam, tail, boostFx);

  // Upgraded twin-barrel armored autocannon turret.
  const turret = w.joint(body, 0, 2.04, 0.3);
  turret.add(
    w.mesh("rover-ring", w.hard, (k) =>
      k.cyl(0.26, 0.32, 0.14, S, [0, 0, 0], undefined, 18)
        .box(0.11, 0.36, 0.18, G, [0.18, 0.21, 0], undefined, 0.025)
        .box(0.11, 0.36, 0.18, G, [-0.18, 0.21, 0], undefined, 0.025),
    ),
  );
  const gun = w.joint(turret, 0, 0.31, 0);
  gun.add(
    w.mesh("rover-gun", w.hard, (k) => {
      k.box(0.22, 0.22, 0.74, D, [0, 0, 0.06], undefined, 0.03)
        .box(0.28, 0.26, 0.34, PAINT, [0.22, -0.02, 0.1], undefined, 0.03)
        .box(0.08, 0.09, 0.18, PAL.loot, [0.12, 0.02, 0.08], [0, 0, 0.3], 0.015)
        .box(0.56, 0.44, 0.045, PAINT, [0, 0.04, -0.3], [-0.14, 0, 0], 0.015)
        .box(0.1, 0.1, 0.16, D, [-0.16, 0.14, -0.08], undefined, 0.02);
      for (const x of [-0.06, 0.06]) {
        k.cyl(0.032, 0.036, 1.06, G, [x, 0, -0.75], [Math.PI / 2, 0, 0], 12)
          .cyl(0.048, 0.048, 0.16, D, [x, 0, -1.24], [Math.PI / 2, 0, 0], 12);
      }
    }),
  );

  const joints: Rig["joints"] = { body, turret, gun, lamps, beam, tail, boostFx, steer: wheelRing };
  const skin = [hull];

  // Four corners with articulated A-arm & coil-over suspension + deep-tread wheels & brake calipers.
  [
    [-0.98, -1.28],
    [0.98, -1.28],
    [-0.98, 1.3],
    [0.98, 1.3],
  ].forEach(([x, z], i) => {
    const s = x! < 0 ? -1 : 1;
    // Articulated suspension strut anchored at chassis rail and pivoting toward the wheel hub.
    const susp = w.joint(body, s * 0.52, 0.58, z!);
    susp.add(
      w.mesh(`rover-susp-${s < 0 ? "l" : "r"}`, w.hard, (k) => {
        // Upper & lower wishbone A-arms.
        k.box(0.46, 0.055, 0.18, D, [s * 0.22, -0.08, 0], [0, 0, s * -0.14], 0.015)
          .box(0.44, 0.045, 0.14, G, [s * 0.21, 0.12, 0], [0, 0, s * -0.22], 0.012)
          // Coil-over shock absorber body + bright spring rings.
          .cyl(0.036, 0.036, 0.42, S, [s * 0.24, 0.18, 0.02], [0, 0, s * 0.34], 10);
        for (let c = 0; c < 4; c++) {
          k.torus(0.05, 0.012, PAL.ember, [s * (0.28 - c * 0.028), 0.06 + c * 0.072, 0.02], [Math.PI / 2, s * 0.34, 0], 10);
        }
      }),
    );
    joints[`susp${i}`] = susp;

    const steer = w.joint(root, x!, 0.48, z!);
    // Stationary brake caliper inside wheel hub.
    steer.add(
      w.mesh(`rover-hub-${s < 0 ? "l" : "r"}`, w.hard, (k) => {
        k.cyl(0.2, 0.2, 0.05, S, [-s * 0.12, 0, 0], [0, 0, Math.PI / 2], 14)
          .box(0.09, 0.16, 0.12, PAL.aegisDeep, [-s * 0.12, 0.14, -0.08], undefined, 0.02);
      }),
    );
    const wheel = w.mesh("rover-wheel", w.hard, (k) => {
      k.add(new THREE.CylinderGeometry(0.48, 0.48, 0.38, 28), 0x16171a, [0, 0, 0], [0, 0, Math.PI / 2])
        .cyl(0.28, 0.28, 0.4, S, [0, 0, 0], [0, 0, Math.PI / 2], 18)
        .cyl(0.1, 0.1, 0.435, PAINT, [0, 0, 0], [0, 0, Math.PI / 2], 10);
      for (let t = 0; t < 20; t++) {
        const a = (t / 20) * Math.PI * 2;
        k.box(0.18, 0.055, 0.1, 0x0f1012, [t % 2 ? 0.1 : -0.1, Math.cos(a) * 0.488, Math.sin(a) * 0.488], [a, 0, 0], 0.012);
      }
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * Math.PI * 2;
        k.box(0.415, 0.05, 0.082, D, [0, Math.cos(a) * 0.175, Math.sin(a) * 0.175], [a, 0, 0], 0.01)
          .cyl(0.016, 0.016, 0.425, B, [0, Math.cos(a + 0.5) * 0.075, Math.sin(a + 0.5) * 0.075], [0, 0, Math.PI / 2], 6);
      }
    });
    steer.add(wheel);
    joints[`wheel${i}`] = steer;
    joints[`spin${i}`] = wheel;
  });

  return { root, joints, skin, eyes: [] };
}
