import * as THREE from "three";
import { cloneStaticGlb } from "@demos/render";
import { PAL } from "../../palette.ts";
import { heroAssets } from "../heroes.ts";
import type { Rig, Workshop } from "../workshop.ts";
import { attachDashboardPanel, type DashTelemetry, type DashUpdateFn } from "./dashboard.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;
const PAINT = 0x6f7b58;
const LEATHER = 0x2a231e;
const LEATHER_STITCH = 0x3b3129;

/**
 * Mule Rover: multi-material clearcoat armored off-road chassis, articulated coil-over A-arm suspension,
 * deep-tread vulcanized rubber tires on brushed 6-spoke alloy rims with cross-drilled brake discs,
 * stitched leather & woven carbon cockpit interior with live recessed analog speedometer/tachometer
 * cluster & tactical radar MFD behind curved reflective gauge glass, silvered rear-view & wing mirrors,
 * laminated Fresnel windshield, and twin-barrel roof autocannon.
 */
export function rover(w: Workshop): Rig {
  const root = new THREE.Group();
  w.contactShadow(root, 1.48, 2.35, 0.04);
  const body = w.joint(root, 0, 0, 0);
  const turn: [number, number, number] = [0, Math.PI / 2, 0];

  // Clearcoat metallic painted body panels: monocoque armor, hood, flared wheel arches & door skins.
  const paintHull = w.mesh("rover-paint", w.paint, (k) => {
    k.profile(
      [
        [-2.08, 0.6], [-2.02, 0.94], [-1.52, 1.05], [-0.94, 1.13], [-0.74, 0.99],
        [0.88, 0.99], [1.06, 1.24], [1.96, 1.2], [2.08, 0.68], [1.62, 0.48], [-1.62, 0.46],
      ],
      1.38,
      PAINT,
      [0, 0, 0],
      turn,
      0.05,
    );
    // Raised bone tactical hood cowl panel & sculpted hood power-dome ridges.
    k.box(0.94, 0.055, 0.78, B, [0, 1.12, -1.44], [-0.12, 0, 0], 0.02);
    for (const s of [-1, 1]) {
      k.box(0.54, 0.1, 1.22, PAINT, [s * 0.99, 1.11, -1.28], undefined, 0.04)
        .box(0.54, 0.1, 1.22, PAINT, [s * 0.99, 1.14, 1.3], undefined, 0.04)
        .box(0.52, 0.28, 0.08, PAINT, [s * 0.99, 0.99, -1.86], [-0.42, 0, 0], 0.03)
        .box(0.52, 0.28, 0.08, PAINT, [s * 0.99, 1.03, 1.88], [0.42, 0, 0], 0.03)
        // Side armor doors with stamped tactical trim strips.
        .box(0.075, 0.44, 1.26, B, [s * 0.72, 0.86, 0.06], undefined, 0.022)
        .box(0.03, 0.05, 1.18, PAINT, [s * 0.755, 0.96, 0.06], undefined, 0.008)
        // Rear cargo bed painted supply cases (rust jerrycan left, olive comms case right).
        .box(0.36, 0.3, 0.5, s < 0 ? PAL.rust : PAL.olive, [s * 0.38, 1.36, 1.54], undefined, 0.045);
    }
  });

  // Heavy structural steel/titanium frame: underbody rails, bumpers, roll cage, windshield frame & wipers.
  const frame = w.mesh("rover-frame", w.hard, (k) => {
    k.box(1.16, 0.22, 3.74, D, [0, 0.46, 0], undefined, 0.05)
      .box(1.58, 0.22, 0.22, D, [0, 0.6, -2.14], undefined, 0.05)
      .box(1.54, 0.22, 0.22, D, [0, 0.66, 2.12], undefined, 0.05)
      .cyl(0.038, 0.038, 1.24, D, [0, 1.0, -2.2], [0, 0, Math.PI / 2], 12)
      .box(0.82, 0.26, 0.08, 0x111315, [0, 0.82, -2.07], undefined, 0.015);
    for (let i = 0; i < 4; i++) k.box(0.76, 0.022, 0.05, G, [0, 0.74 + i * 0.055, -2.1], undefined, 0.005);
    for (const s of [-1, 1]) {
      k.cyl(0.034, 0.034, 0.42, D, [s * 0.48, 0.8, -2.18], [-0.16, 0, 0], 10)
        .torus(0.055, 0.016, PAL.aegisDeep, [s * 0.56, 0.56, -2.26], [0, Math.PI / 2, 0], 14)
        .box(0.28, 0.1, 1.54, D, [s * 0.88, 0.49, 0], undefined, 0.03)
        .box(0.38, 0.04, 0.1, D, [s * 0.38, 1.52, 1.54], undefined, 0.01);
      // Heavy tubular roll cage with gusset collars.
      const bar = (x: number, y: number, z: number, len: number, rx: number, rz = 0) => k.cyl(0.044, 0.044, len, D, [x, y, z], [rx, 0, rz], 12);
      bar(s * 0.67, 1.44, -0.72, 1.06, 0.42);
      bar(s * 0.67, 1.52, 0.92, 1.04, -0.12);
      bar(s * 0.67, 1.92, 0.14, 1.54, Math.PI / 2);
      bar(s * 0.67, 1.46, 1.32, 1.02, -0.86);
    }
    for (const z of [-0.62, 0.12, 0.88]) k.cyl(0.042, 0.042, 1.38, D, [0, 1.92, z], [0, 0, Math.PI / 2], 12);
    k.box(1.16, 0.05, 0.92, G, [0, 1.95, 0.3], undefined, 0.015)
      // Windshield outer frame & twin wipers.
      .box(1.28, 0.065, 0.085, D, [0, 1.88, -0.58], undefined, 0.016)
      .box(1.28, 0.065, 0.085, D, [0, 1.12, -0.92], undefined, 0.016)
      .box(0.02, 0.34, 0.02, D, [-0.28, 1.3, -0.84], [0.42, 0, -0.35], 0.004)
      .box(0.02, 0.34, 0.02, D, [0.24, 1.3, -0.84], [0.42, 0, -0.35], 0.004)
      // Rear whip comms antenna.
      .cyl(0.012, 0.016, 1.4, D, [0.62, 2.55, 0.92], [0.06, 0, 0], 8);
  });

  // Woven 2x2 carbon-fiber trim: hood intake vents, mirror housings, recessed dashboard fascia, switch bay & console.
  const carbonTrim = w.mesh("rover-carbon", w.carbon, (k) => {
    k.box(0.56, 0.1, 0.54, 0x2a2e33, [0, 1.125, -1.4], [-0.12, 0, 0], 0.02);
    for (let i = 0; i < 3; i++) k.box(0.46, 0.016, 0.05, 0x3b4148, [0, 1.17, -1.24 - i * 0.14], [-0.12, 0, 0], 0.004);
    // Main recessed dashboard instrument fascia & center tunnel console.
    k.box(1.22, 0.24, 0.22, 0x262a2f, [0, 1.15, -0.68], [-0.3, 0, 0], 0.03)
      // Driver gauge cluster recessed backplate cleanly behind the live dual-dial panel.
      .box(0.42, 0.195, 0.045, 0x22262b, [-0.34, 1.295, -0.585], [-0.34, 0, 0], 0.016)
      // Center tactical MFD bezel backplate cleanly behind the radar screen.
      .box(0.31, 0.205, 0.045, 0x22262b, [0.1, 1.255, -0.555], [-0.32, 0.14, 0], 0.016)
      // Lower center switch bank & transmission tunnel.
      .box(0.34, 0.085, 0.06, 0x202428, [0.09, 1.115, -0.495], [-0.38, 0.1, 0], 0.012)
      .box(0.24, 0.12, 0.62, 0x24282d, [0, 0.88, -0.18], undefined, 0.025)
      // Rear-view mirror housing.
      .box(0.24, 0.068, 0.032, 0x22262b, [0, 1.79, -0.60], [0.08, 0, 0], 0.012);
    // Side mirror pods & mudflap mounts.
    for (const s of [-1, 1]) {
      k.box(0.15, 0.125, 0.065, 0x24282d, [s * 0.88, 1.22, -0.78], [0, s * -0.2, 0], 0.022)
        .box(0.18, 0.03, 0.032, 0x202429, [s * 0.76, 1.16, -0.76], undefined, 0.008);
    }
  });

  // Stitched pebbled cockpit leather: padded dashboard top cowl, sleek hooded gauge binnacle, seats & bolsters.
  const leatherTrim = w.mesh("rover-leather", w.leather, (k) => {
    // Full-width padded leather dash top pad + low-profile sculpted driver gauge hood brow.
    k.box(1.24, 0.055, 0.34, LEATHER, [0, 1.32, -0.71], [0.12, 0, 0], 0.024)
      .box(0.45, 0.038, 0.13, LEATHER_STITCH, [-0.34, 1.402, -0.59], [0.04, 0, 0], 0.018)
      .box(0.038, 0.18, 0.12, LEATHER_STITCH, [-0.555, 1.315, -0.585], [-0.28, 0, 0], 0.016)
      .box(0.038, 0.18, 0.12, LEATHER_STITCH, [-0.125, 1.315, -0.585], [-0.28, 0, 0], 0.016)
      // Shifter leather boot.
      .cyl(0.025, 0.068, 0.1, LEATHER, [0, 0.96, -0.22], [-0.2, 0, 0], 12);
    // Racing bucket seats with sculpted side bolsters, headrests & red harness straps.
    for (const s of [-1, 1]) {
      k.box(0.44, 0.14, 0.52, LEATHER, [s * 0.34, 0.92, 0.12], undefined, 0.05)
        .box(0.085, 0.16, 0.5, LEATHER_STITCH, [s * 0.54, 0.97, 0.12], [0, 0, s * -0.18], 0.03)
        .box(0.085, 0.16, 0.5, LEATHER_STITCH, [s * 0.14, 0.97, 0.12], [0, 0, s * 0.18], 0.03)
        .box(0.44, 0.66, 0.14, LEATHER, [s * 0.34, 1.26, 0.44], [0.18, 0, 0], 0.05)
        .box(0.24, 0.2, 0.12, LEATHER_STITCH, [s * 0.34, 1.62, 0.5], [0.12, 0, 0], 0.04)
        .box(0.06, 0.44, 0.032, PAL.rust, [s * 0.24, 1.3, 0.36], [0.18, 0, 0], 0.008)
        .box(0.06, 0.44, 0.032, PAL.rust, [s * 0.44, 1.3, 0.36], [0.18, 0, 0], 0.008);
    }
  });

  // Bright machined chrome & brushed stainless steel: skid plate, winch, exhausts, gauge rings, switches & trim.
  const chromeTrim = w.mesh("rover-chrome", w.chrome, (k) => {
    k.box(1.06, 0.08, 0.64, S, [0, 0.42, -1.86], [0.46, 0, 0], 0.02)
      .cyl(0.09, 0.09, 0.34, S, [0, 0.72, -2.2], [0, 0, Math.PI / 2], 14)
      // Rear-view mirror mount stem.
      .cyl(0.012, 0.012, 0.09, S, [0, 1.84, -0.59], [0.15, 0, 0], 8)
      // Machined gearshift stalk & spherical shift knob.
      .cyl(0.015, 0.015, 0.25, S, [0, 1.0, -0.23], [-0.2, 0, 0], 10)
      .ball(0.034, S, [0, 1.12, -0.26], undefined, 14)
      // Passenger-side knurled grab bar.
      .cyl(0.018, 0.018, 0.34, S, [0.43, 1.24, -0.52], [0, 0, Math.PI / 2], 12)
      .cyl(0.014, 0.014, 0.1, S, [0.28, 1.24, -0.56], [Math.PI / 2, 0, 0], 8)
      .cyl(0.014, 0.014, 0.1, S, [0.58, 1.24, -0.56], [Math.PI / 2, 0, 0], 8);

    // Physical beveled chrome bezel rings framing the speedometer & tachometer dials!
    for (const dx of [-0.104, 0.104]) {
      k.torus(0.062, 0.006, S, [-0.34 + dx, 1.298, -0.532], [-0.34, 0, 0], 24);
    }
    // Center MFD machined border rails + physical rotary knobs & 5 metallic toggle switches.
    k.box(0.28, 0.012, 0.014, S, [0.1, 1.345, -0.53], [-0.32, 0.14, 0], 0.003)
      .box(0.28, 0.012, 0.014, S, [0.1, 1.168, -0.48], [-0.32, 0.14, 0], 0.003);
    for (let i = 0; i < 5; i++) {
      const tx = -0.01 + i * 0.045;
      k.cyl(0.0045, 0.0055, 0.028, S, [tx, 1.12, -0.455], [0.75 + (i % 2) * 0.35, 0, 0], 8);
    }
    for (const kx of [0.215, 0.26]) {
      k.cyl(0.016, 0.018, 0.022, S, [kx, 1.118, -0.462], [Math.PI / 2 - 0.36, 0.1, 0], 14);
    }
    // Exterior chrome: dual rear exhaust tips, rock-slider tubes, headlight bezels, mudflap brackets.
    for (const s of [-1, 1]) {
      k.cyl(0.075, 0.09, 0.26, S, [s * 0.42, 0.52, 2.22], [Math.PI / 2, 0, 0], 14)
        .cyl(0.055, 0.055, 0.06, 0x090a0c, [s * 0.42, 0.52, 2.34], [Math.PI / 2, 0, 0], 12)
        .cyl(0.034, 0.034, 1.48, S, [s * 0.98, 0.46, 0], [Math.PI / 2, 0, 0], 10)
        .cyl(0.172, 0.172, 0.095, S, [s * 0.53, 0.88, -2.04], [Math.PI / 2, 0, 0], 18);
    }
  });

  // Vulcanized rubber mudflaps & angled rear tailgate spare tire.
  const rubberTrim = w.mesh("rover-rubber", w.rubber, (k) => {
    for (const s of [-1, 1]) {
      k.box(0.42, 0.28, 0.032, 0x16181a, [s * 0.98, 0.42, 1.94], [0.1, 0, 0], 0.008);
    }
    // Tailgate-mounted spare off-road tire (adds rich rear silhouette & depth).
    k.add(new THREE.CylinderGeometry(0.41, 0.41, 0.26, 24), 0x15171a, [0, 1.18, 2.2], [Math.PI / 2 - 0.16, 0, 0]);
    for (let t = 0; t < 16; t++) {
      const a = (t / 16) * Math.PI * 2;
      k.box(0.12, 0.04, 0.14, 0x101114, [Math.cos(a) * 0.415, 1.18 + Math.sin(a) * 0.415, 2.2], [0, 0, a], 0.008);
    }
  });
  const spareRim = w.mesh("rover-spare-rim", w.chrome, (k) => {
    k.cyl(0.24, 0.24, 0.28, S, [0, 1.18, 2.2], [Math.PI / 2 - 0.16, 0, 0], 18)
      .cyl(0.08, 0.08, 0.31, PAINT, [0, 1.18, 2.2], [Math.PI / 2 - 0.16, 0, 0], 12)
      .box(0.36, 0.06, 0.22, D, [0, 1.16, 2.04], [-0.16, 0, 0], 0.015);
  });

  // Reflective silvered mirrors: interior rear-view + left & right wing mirrors.
  const mirrors = w.mesh(
    "rover-mirrors",
    w.mirror,
    (k) => {
      k.box(0.215, 0.05, 0.006, 0xffffff, [0, 1.79, -0.582], [0.08, 0, 0], 0.002);
      for (const s of [-1, 1]) {
        k.box(0.125, 0.1, 0.006, 0xffffff, [s * 0.88, 1.22, -0.745], [0, s * -0.2, 0], 0.002);
      }
    },
    false,
  );

  // Backlit cockpit switch LEDs (warm amber status indicators below MFD).
  const switchLeds = w.mesh(
    "rover-switch-leds",
    w.glow.amber,
    (k) => {
      for (let i = 0; i < 5; i++) {
        k.box(0.012, 0.006, 0.006, 0xffffff, [-0.01 + i * 0.045, 1.136, -0.464], [-0.38, 0.1, 0], 0.001);
      }
    },
    false,
  );

  // Laminated Fresnel windshield + clear domed headlight glass covers.
  const screen = w.mesh(
    "rover-screen",
    w.pane,
    (k) => k.box(1.2, 0.028, 0.76, 0xffffff, [0, 1.48, -0.78], [0.42 + Math.PI / 2, 0, 0], 0.01),
    false,
  );
  const headGlass = w.mesh(
    "rover-head-glass",
    w.sensorLens,
    (k) => {
      for (const s of [-1, 1]) {
        k.ball(0.145, 0xffffff, [s * 0.53, 0.88, -2.09], [1, 1, 0.32], 14);
      }
    },
    false,
  );

  const roverHero = heroAssets().muleRover;
  if (roverHero) {
    const heroMesh = cloneStaticGlb(roverHero, { castShadow: true, receiveShadow: true, envMapIntensity: 0.95 });
    heroMesh.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.side = THREE.DoubleSide;
            if (m.name.includes("Headlight")) {
              m.emissive.setHex(0xfff4dd);
              m.emissiveIntensity = 1.6;
            } else if (m.name.includes("Amber")) {
              m.emissive.setHex(0xff8418);
              m.emissiveIntensity = 1.8;
            } else if (m.name.includes("OliveArmor")) {
              m.color.setHex(0x526040);
              m.roughness = 0.56;
              m.metalness = 0.22;
              m.normalScale.set(0.24, 0.24);
            } else if (m.name.includes("Steel")) {
              m.color.setHex(0x282f36);
              m.roughness = 0.48;
              m.normalScale.set(0.2, 0.2);
            }
          }
        }
      }
    });
    body.add(heroMesh, carbonTrim, leatherTrim, chromeTrim, rubberTrim, spareRim, mirrors, switchLeds, screen, headGlass);
    // Dispose unused fallback hulls when hero GLB replaces them.
    paintHull.visible = false;
    frame.visible = false;
  } else {
    body.add(paintHull, frame, carbonTrim, leatherTrim, chromeTrim, rubberTrim, spareRim, mirrors, switchLeds, screen, headGlass);
  }

  // Live animated dual-pod instrument cluster (speedometer + tachometer) & center tactical radar MFD.
  const cluster = attachDashboardPanel(w, body, "rover-cluster", [-0.34, 1.298, -0.54], [-0.34, 0, 0], 0.36, 0.148);
  const mfd = attachDashboardPanel(w, body, "rover-mfd", [0.1, 1.256, -0.506], [-0.32, 0.14, 0], 0.26, 0.168);
  const dash = new THREE.Group();
  dash.userData.update = ((t: DashTelemetry) => {
    (cluster.userData.update as DashUpdateFn)(t);
    (mfd.userData.update as DashUpdateFn)(t);
  }) satisfies DashUpdateFn;
  body.add(dash);

  // Multi-material sculpted racing steering wheel (stitched leather rim, carbon spokes, chrome center hub & paddles).
  const wheelRing = w.joint(body, -0.34, 1.115, -0.37);
  wheelRing.add(
    w.mesh("rover-steer-leather", w.leather, (k) => k.torus(0.155, 0.02, LEATHER, [0, 0, 0], [-0.54, 0, 0], 28), false),
    w.mesh(
      "rover-steer-chrome",
      w.chrome,
      (k) =>
        k.cyl(0.052, 0.052, 0.03, S, [0, 0, 0], [Math.PI / 2 - 0.54, 0, 0], 18)
          .box(0.26, 0.02, 0.018, S, [0, 0, 0], [-0.54, 0, 0], 0.005)
          .box(0.024, 0.13, 0.018, S, [0, -0.062, 0.035], [-0.54, 0, 0], 0.005)
          // Paddle shifters behind the rim.
          .box(0.03, 0.07, 0.008, S, [-0.1, 0.02, -0.026], [-0.54, 0, 0.15], 0.002)
          .box(0.03, 0.07, 0.008, S, [0.1, 0.02, -0.026], [-0.54, 0, -0.15], 0.002),
      false,
    ),
    w.mesh(
      "rover-steer-carbon",
      w.carbon,
      (k) => k.cyl(0.036, 0.036, 0.036, 0x202428, [0, 0, 0.004], [Math.PI / 2 - 0.54, 0, 0], 14),
      false,
    ),
    // Tactile gloved driver hands gripping the steering rim at 9-and-3 (only shown when driven).
    w.mesh(
      "rover-driver-hands",
      w.cloth,
      (k) => {
        for (const s of [-1, 1]) {
          k.box(0.056, 0.072, 0.068, 0x24282e, [s * 0.152, 0.01, 0.018], [-0.54, s * -0.18, s * 0.12], 0.024)
            .box(0.034, 0.045, 0.032, 0x353b42, [s * 0.126, 0.034, 0.036], [-0.54, 0, s * -0.35], 0.012);
        }
      },
      false,
    ),
  );
  const driverHands = wheelRing.children[wheelRing.children.length - 1]!;
  driverHands.visible = false;

  // Headlight bulbs + roof LED lightbar + volumetric headlight cones (toggled with `lights`).
  const lamps = w.mesh(
    "rover-lamps",
    w.glow.off,
    (k) =>
      k.cyl(0.125, 0.125, 0.03, 0xffffff, [0.53, 0.88, -2.085], [Math.PI / 2, 0, 0], 16)
        .cyl(0.125, 0.125, 0.03, 0xffffff, [-0.53, 0.88, -2.085], [Math.PI / 2, 0, 0], 16)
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

  // Upgraded multi-material twin-barrel armored autocannon turret.
  const turret = w.joint(body, 0, 2.04, 0.3);
  turret.add(
    w.mesh("rover-ring", w.hard, (k) =>
      k.cyl(0.26, 0.32, 0.14, S, [0, 0, 0], undefined, 20)
        .box(0.11, 0.36, 0.18, G, [0.18, 0.21, 0], undefined, 0.025)
        .box(0.11, 0.36, 0.18, G, [-0.18, 0.21, 0], undefined, 0.025),
    ),
  );
  const gun = w.joint(turret, 0, 0.31, 0);
  gun.add(
    w.mesh("rover-gun-body", w.gun, (k) =>
      k.box(0.22, 0.22, 0.74, D, [0, 0, 0.06], undefined, 0.03)
        .box(0.1, 0.1, 0.16, D, [-0.16, 0.14, -0.08], undefined, 0.02)
        .box(0.08, 0.09, 0.18, PAL.loot, [0.12, 0.02, 0.08], [0, 0, 0.3], 0.015),
    ),
    w.mesh("rover-gun-shield", w.paint, (k) =>
      k.box(0.28, 0.26, 0.34, PAINT, [0.22, -0.02, 0.1], undefined, 0.03)
        .box(0.56, 0.44, 0.045, PAINT, [0, 0.04, -0.3], [-0.14, 0, 0], 0.015),
    ),
    w.mesh("rover-gun-barrels", w.chrome, (k) => {
      for (const x of [-0.06, 0.06]) {
        k.cyl(0.032, 0.036, 1.06, S, [x, 0, -0.75], [Math.PI / 2, 0, 0], 14)
          .cyl(0.048, 0.048, 0.16, D, [x, 0, -1.24], [Math.PI / 2, 0, 0], 14);
      }
    }),
  );

  const joints: Rig["joints"] = { body, turret, gun, lamps, beam, tail, boostFx, steer: wheelRing, hands: driverHands, dash };
  const skin = [paintHull, frame];

  // Four corners: articulated A-arm + chrome coilover suspension, cross-drilled brake discs, rubber tires & alloy rims.
  [
    [-0.98, -1.28],
    [0.98, -1.28],
    [-0.98, 1.3],
    [0.98, 1.3],
  ].forEach(([x, z], i) => {
    const s = x! < 0 ? -1 : 1;
    const susp = w.joint(body, s * 0.52, 0.58, z!);
    susp.add(
      w.mesh(`rover-susp-${s < 0 ? "l" : "r"}`, w.hard, (k) => {
        k.box(0.46, 0.055, 0.18, D, [s * 0.22, -0.08, 0], [0, 0, s * -0.14], 0.015)
          .box(0.44, 0.045, 0.14, G, [s * 0.21, 0.12, 0], [0, 0, s * -0.22], 0.012);
        for (let c = 0; c < 4; c++) {
          k.torus(0.05, 0.012, PAL.ember, [s * (0.28 - c * 0.028), 0.06 + c * 0.072, 0.02], [Math.PI / 2, s * 0.34, 0], 12);
        }
      }),
      w.mesh(`rover-shock-${s < 0 ? "l" : "r"}`, w.chrome, (k) => {
        k.cyl(0.036, 0.036, 0.44, S, [s * 0.24, 0.18, 0.02], [0, 0, s * 0.34], 12);
      }),
    );
    joints[`susp${i}`] = susp;

    const steer = w.joint(root, x!, 0.48, z!);
    steer.add(
      w.mesh(`rover-disc-${s < 0 ? "l" : "r"}`, w.chrome, (k) => {
        k.cyl(0.21, 0.21, 0.045, S, [-s * 0.12, 0, 0], [0, 0, Math.PI / 2], 18);
      }),
      w.mesh(`rover-caliper-${s < 0 ? "l" : "r"}`, w.paint, (k) => {
        k.box(0.09, 0.16, 0.12, PAL.aegisDeep, [-s * 0.12, 0.14, -0.08], undefined, 0.02);
      }),
    );
    const spin = w.joint(steer, 0, 0, 0);
    spin.add(
      w.mesh("rover-tire", w.rubber, (k) => {
        k.add(new THREE.CylinderGeometry(0.48, 0.48, 0.38, 30), 0x16171a, [0, 0, 0], [0, 0, Math.PI / 2]);
        for (let t = 0; t < 20; t++) {
          const a = (t / 20) * Math.PI * 2;
          k.box(0.18, 0.056, 0.1, 0x101114, [t % 2 ? 0.1 : -0.1, Math.cos(a) * 0.488, Math.sin(a) * 0.488], [a, 0, 0], 0.012);
        }
      }),
      w.mesh("rover-rim", w.chrome, (k) => {
        k.cyl(0.285, 0.285, 0.4, S, [0, 0, 0], [0, 0, Math.PI / 2], 22)
          .cyl(0.1, 0.1, 0.435, PAINT, [0, 0, 0], [0, 0, Math.PI / 2], 12);
        for (let t = 0; t < 6; t++) {
          const a = (t / 6) * Math.PI * 2;
          k.box(0.415, 0.05, 0.082, D, [0, Math.cos(a) * 0.175, Math.sin(a) * 0.175], [a, 0, 0], 0.01)
            .cyl(0.017, 0.017, 0.432, S, [0, Math.cos(a + 0.5) * 0.075, Math.sin(a + 0.5) * 0.075], [0, 0, Math.PI / 2], 8);
        }
      }),
    );
    joints[`wheel${i}`] = steer;
    joints[`spin${i}`] = spin;
  });

  return { root, joints, skin, eyes: [] };
}
