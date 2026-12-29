import * as THREE from "three";
import { cloneStaticGlb } from "@demos/render";
import { PAL } from "../../palette.ts";
import { heroAssets } from "../heroes.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = 0xd6dfe6;
const G = 0x525c65;
const B = PAL.bone;
const A = PAL.aegisDeep;
const C = 0x262b30;

/**
 * AEGIS Hunter-Killer Drone: clearcoat aerodynamic ceramic carapace, woven carbon-fiber swept arms
 * & dual-blade rotors, brushed-chrome ducted shrouds & muzzle jackets, precision optical gimbal
 * turret with curved reflective glass camera dome, and volumetric scan cone.
 */
export function drone(w: Workshop): Rig {
  const root = new THREE.Group();
  const body = w.joint(root, 0, 0, 0);
  const droneHero = heroAssets().drone;
  if (droneHero) {
    const hero = cloneStaticGlb(droneHero, { castShadow: true, receiveShadow: true, envMapIntensity: 1.65 });
    const skin: THREE.Mesh[] = [];
    hero.traverse((o) => {
      if (o instanceof THREE.Mesh) skin.push(o);
    });
    body.add(hero);
    const eyeGimbal = w.joint(body, 0, -0.02, -0.66);
    const eye = w.mesh("drone-eye-hero", w.glow.calm, (k) => k.ball(0.088, 0xffffff, [0, 0, 0], undefined, 16), false);
    const scanCone = w.mesh(
      "drone-scan-hero",
      w.scanCalm,
      (k) => k.add(new THREE.CylinderGeometry(0.09, 1.55, 6.2, 16, 1, true), 0xffffff, [0, 0, -3.12], [Math.PI / 2, 0, 0]),
      false,
    );
    eyeGimbal.add(eye, scanCone);
    const sideGlow = w.mesh(
      "drone-side-hero",
      w.glow.calm,
      (k) =>
        k.box(0.025, 0.022, 0.28, 0xffffff, [0.34, 0.06, -0.05])
          .box(0.025, 0.022, 0.28, 0xffffff, [-0.34, 0.06, -0.05]),
      false,
    );
    body.add(sideGlow);
    const joints: Rig["joints"] = { body, eyeGimbal, scanCone };
    [
      [-0.56, -0.34],
      [0.56, -0.34],
      [-0.56, 0.34],
      [0.56, 0.34],
    ].forEach(([x, z], i) => {
      const r = w.joint(body, x!, 0.14, z!);
      r.add(
        w.mesh(
          `drone-rotor-hero-${i}`,
          w.carbon,
          (k) =>
            k.box(0.36, 0.01, 0.036, C, [0, 0, 0], [0.18, 0, 0], 0.003)
              .box(0.036, 0.01, 0.36, C, [0, 0, 0], [0, 0, 0.18], 0.003),
          false,
        ),
        w.mesh(`drone-hub-hero-${i}`, w.chrome, (k) => k.cyl(0.026, 0.028, 0.03, S, [0, 0.01, 0], undefined, 10), false),
      );
      joints[`rotor${i}`] = r;
    });
    return { root, joints, skin, eyes: [eye, sideGlow] };
  }

  // ---- Clearcoat aerodynamic carapace & crimson sensor fin ----
  const hullArmor = w.mesh("drone-hull-a", w.paint, (k) => {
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
    ).box(0.27, 0.115, 0.76, A, [0, 0.28, 0.04], undefined, 0.032);
  });

  // ---- Woven carbon-fiber chassis arms, dorsal fins & pulse blaster bodies ----
  const hullCarbon = w.mesh("drone-hull-k", w.carbon, (k) => {
    k.box(0.62, 0.145, 0.55, C, [0, 0.02, 0.1], undefined, 0.03);
    for (let i = 0; i < 4; i++) {
      k.box(0.33, 0.042, 0.042, G, [0, 0.265, -0.18 + i * 0.16], undefined, 0.008);
    }
    for (const s of [-1, 1]) {
      k.box(0.66, 0.08, 0.155, C, [s * 0.52, 0.06, -0.29], [0, s * 0.35, 0], 0.02)
        .box(0.66, 0.08, 0.155, C, [s * 0.52, 0.06, 0.37], [0, -s * 0.35, 0], 0.02)
        .cyl(0.078, 0.098, 0.165, D, [s * 0.88, 0.06, -0.43], undefined, 14)
        .cyl(0.078, 0.098, 0.165, D, [s * 0.88, 0.06, 0.51], undefined, 14)
        .cyl(0.038, 0.038, 0.66, D, [s * 0.14, -0.27, -0.35], [Math.PI / 2, 0, 0], 14)
        .box(0.135, 0.135, 0.35, G, [s * 0.14, -0.25, -0.04], undefined, 0.025);
    }
  });

  // ---- Gleaming brushed-chrome ducted shrouds, muzzle cooling collars & twin antennas ----
  const hullChrome = w.mesh("drone-hull-c", w.chrome, (k) => {
    for (const s of [-1, 1]) {
      k.torus(0.335, 0.049, S, [s * 0.88, 0.08, -0.43], [Math.PI / 2, 0, 0], 24)
        .torus(0.335, 0.049, S, [s * 0.88, 0.08, 0.51], [Math.PI / 2, 0, 0], 24)
        .cyl(0.05, 0.05, 0.13, S, [s * 0.14, -0.27, -0.64], [Math.PI / 2, 0, 0], 14)
        .torus(0.048, 0.01, S, [s * 0.14, -0.27, -0.52], undefined, 14);
    }
    k.cyl(0.012, 0.015, 0.5, S, [0.14, 0.48, 0.36], [0.25, 0, 0], 10)
      .cyl(0.01, 0.013, 0.36, S, [-0.14, 0.42, 0.32], [0.2, 0, 0], 10);
  });

  const sideGlow = w.mesh(
    "drone-side",
    w.glow.calm,
    (k) =>
      k.box(0.032, 0.032, 0.4, 0xffffff, [0.3, 0.14, 0.04])
        .box(0.032, 0.032, 0.4, 0xffffff, [-0.3, 0.14, 0.04]),
    false,
  );
  body.add(hullArmor, hullCarbon, hullChrome, sideGlow);

  // ---- Precision optical gimbal turret with convex curved reflective glass camera dome ----
  const eyeGimbal = w.joint(body, 0, -0.05, -0.56);
  const gimbalShell = w.mesh("drone-gimbal-k", w.carbon, (k) => k.ball(0.178, D, [0, 0, 0], undefined, 20));
  const gimbalRing = w.mesh("drone-gimbal-c", w.chrome, (k) =>
    k.torus(0.13, 0.024, S, [0, 0, -0.108], undefined, 20).torus(0.105, 0.012, S, [0, 0, -0.132], undefined, 20),
  );
  const eye = w.mesh("drone-eye", w.glow.calm, (k) => k.ball(0.098, 0xffffff, [0, 0, -0.1], undefined, 16), false);
  const eyeLens = w.mesh("drone-lens", w.sensorLens, (k) => k.ball(0.122, 0xffffff, [0, 0, -0.118], [1, 1, 0.55], 20), false);
  const scanCone = w.mesh(
    "drone-scan",
    w.scanCalm,
    (k) => k.add(new THREE.CylinderGeometry(0.1, 1.55, 6.2, 16, 1, true), 0xffffff, [0, 0, -3.22], [Math.PI / 2, 0, 0]),
    false,
  );
  eyeGimbal.add(gimbalShell, gimbalRing, eye, eyeLens, scanCone);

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
        "drone-rotor-k",
        w.carbon,
        (k) =>
          k.box(0.56, 0.014, 0.056, C, [0, 0, 0], [0.22, 0, 0], 0.004)
            .box(0.056, 0.014, 0.56, C, [0, 0, 0], [0, 0, 0.22], 0.004),
        false,
      ),
      w.mesh("drone-rotor-c", w.chrome, (k) => k.cyl(0.042, 0.044, 0.044, S, [0, 0.012, 0], undefined, 12), false),
    );
    joints[`rotor${i}`] = r;
  });

  return { root, joints, skin: [hullArmor, hullCarbon, gimbalShell], eyes: [eye, sideGlow] };
}
