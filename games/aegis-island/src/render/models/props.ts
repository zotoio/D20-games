import * as THREE from "three";
import { cloneStaticGlb } from "@demos/render";
import { PAL } from "../palette.ts";
import { heroAssets } from "./heroes.ts";
import type { Rig, Workshop } from "./workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;
const A = PAL.aegisDeep;

export function relay(w: Workshop): Rig {
  const root = new THREE.Group();
  const towerHero = heroAssets().aegisTower;
  const relayHero = heroAssets().relay;
  if (towerHero) {
    const g = cloneStaticGlb(towerHero, { castShadow: true, receiveShadow: true, envMapIntensity: 1.65 });
    g.scale.setScalar(0.62);
    root.add(g);
  } else if (relayHero) {
    const g = cloneStaticGlb(relayHero, { castShadow: true, receiveShadow: true, envMapIntensity: 1.55 });
    root.add(g);
  } else {
    const base = w.mesh("relay-base", w.hard, (k) => {
      // Heavy octagonal armored plinth with power conduit collars & cooling vents.
      k.cyl(1.55, 1.9, 0.54, D, [0, 0.27, 0], undefined, 8)
        .cyl(1.12, 1.28, 0.52, G, [0, 0.72, 0], undefined, 8)
        .torus(1.38, 0.09, S, [0, 0.54, 0], [Math.PI / 2, 0, 0], 24);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        k.box(0.36, 6.6, 0.52, B, [c * 0.88, 3.65, s * 0.88], [0, -a, 0.07], 0.06)
          .box(0.54, 1.7, 0.74, D, [c * 1.18, 1.22, s * 1.18], [0, -a, 0.2], 0.06)
          .box(0.22, 2.6, 0.34, G, [c * 0.64, 7.5, s * 0.64], [0, -a, 0.1], 0.04)
          .box(0.14, 0.35, 0.7, A, [c * 1.04, 4.4, s * 1.04], [0, -a, 0.07], 0.03);
      }
      for (const y of [1.6, 3.4, 5.2, 6.9]) k.torus(0.88 - y * 0.02, 0.075, S, [0, y, 0], [Math.PI / 2, 0, 0], 32);
      k.cyl(0.055, 0.14, 5.4, D, [0, 10.6, 0], undefined, 12)
        .torus(0.45, 0.04, S, [0, 9.6, 0], [Math.PI / 2, 0, 0], 20)
        .torus(0.32, 0.035, S, [0, 11.4, 0], [Math.PI / 2, 0, 0], 20);
    });
    root.add(base);
  }

  const core = w.mesh(
    "relay-core",
    w.glow.core,
    (k) => {
      k.cyl(0.28, 0.28, 5.8, 0xffffff, [0, 3.8, 0], undefined, 16)
        .ball(0.2, 0xffffff, [0, 13.3, 0])
        .cyl(1.28, 1.28, 0.055, 0xffffff, [0, 0.96, 0], undefined, 8);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        k.box(0.05, 5.4, 0.05, 0xffffff, [Math.cos(a) * 1.06, 3.8, Math.sin(a) * 1.06], [0, -a, 0.07]);
      }
    },
    false,
  );
  root.add(core);

  // Towering vertical pulsing AI relay sky-beam (hidden/collapsed once severed).
  const beam = w.mesh(
    "relay-beam",
    w.beamRelay,
    (k) => k.add(new THREE.CylinderGeometry(0.16, 0.55, 58, 16, 1, true), 0xffffff, [0, 42, 0]),
    false,
  );
  root.add(beam);

  const joints: Rig["joints"] = { core, beam };
  for (let i = 0; i < 3; i++) {
    const r = w.joint(root, 0, 2.4 + i * 1.9, 0);
    r.add(
      w.mesh("relay-ring", w.hard, (k) => {
        k.torus(1.68, 0.075, S, [0, 0, 0], [Math.PI / 2, 0, 0], 48);
        for (let j = 0; j < 3; j++) {
          const a = j * 2.0944;
          k.box(0.44, 0.36, 0.28, A, [Math.cos(a) * 1.68, 0, Math.sin(a) * 1.68], [0, -a, 0], 0.05)
            .box(0.12, 0.14, 0.34, D, [Math.cos(a) * 1.84, 0, Math.sin(a) * 1.84], [0, -a, 0], 0.02);
        }
      }),
    );
    joints[`ring${i}`] = r;
  }

  const panel = w.joint(root, 0, 0, 2.25);
  panel.add(
    w.mesh("relay-panel", w.hard, (k) =>
      k.box(0.94, 1.14, 0.42, D, [0, 0.57, 0], undefined, 0.05)
        .box(1.04, 0.11, 0.64, B, [0, 1.16, 0.06], [0.5, 0, 0], 0.03)
        .cyl(0.03, 0.03, 0.8, G, [-0.42, 0.45, -0.35], [0.6, 0, 0], 8)
        .cyl(0.03, 0.03, 0.8, G, [0.42, 0.45, -0.35], [0.6, 0, 0], 8),
    ),
  );
  const pScreen = w.mesh("relay-screen", w.glow.core, (k) => k.box(0.84, 0.02, 0.46, 0xffffff, [0, 1.22, 0.088], [0.5, 0, 0], 0.005), false);
  panel.add(pScreen);
  return { root, joints, skin: [], eyes: [core, pScreen] };
}

export function terminal(w: Workshop): Rig {
  const root = new THREE.Group();
  root.add(
    w.mesh("terminal", w.hard, (k) =>
      k.box(0.76, 0.12, 0.56, D, [0, 0.06, 0], undefined, 0.03)
        .box(0.32, 0.96, 0.26, G, [0, 0.54, 0.02], undefined, 0.04)
        .box(0.92, 0.64, 0.11, B, [0, 1.32, 0], [-0.2, 0, 0], 0.03)
        .box(0.84, 0.54, 0.04, 0x0b0e10, [0, 1.32, -0.046], [-0.2, 0, 0], 0.01)
        .box(0.66, 0.055, 0.32, D, [0, 0.98, -0.22], [0.15, 0, 0], 0.02)
        .box(0.52, 0.02, 0.18, G, [0, 1.015, -0.23], [0.15, 0, 0], 0.006)
        .cyl(0.013, 0.016, 0.66, D, [0.39, 1.84, 0.06], undefined, 8)
        .ball(0.026, S, [0.39, 2.18, 0.06]),
    ),
  );
  // Animated holographic telemetry screen with scrolling scanlines.
  const screen = new THREE.Mesh(w.track(new THREE.PlaneGeometry(0.76, 0.46)), w.holoLoot);
  screen.position.set(0, 1.32, -0.068);
  screen.rotation.set(0.2, Math.PI, 0);
  root.add(screen);
  return { root, joints: { screen }, skin: [], eyes: [screen] };
}

export function crate(w: Workshop, tier: number): Rig {
  const root = new THREE.Group();
  const crateHero = heroAssets().crateHero ?? heroAssets().crate;
  if (crateHero) {
    const g = cloneStaticGlb(crateHero, { castShadow: true, receiveShadow: true, envMapIntensity: 0.92 });
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.side = THREE.DoubleSide;
            m.normalScale.set(0.25, 0.25);
          }
        }
      }
    });
    const lid = w.joint(root, 0, 0.54, 0.34);
    root.add(g);
    const tierTint = tier === 3 ? 0xffd268 : tier === 2 ? PAL.human : 0x7ce69a;
    const lampMat = w.glow.loot;
    const lamp = w.mesh(
      `crate-lamp-hero-${tier}`,
      lampMat,
      (k) =>
        k.box(0.36, 0.032, 0.02, tierTint, [0, 0.52, -0.45])
          .box(0.36, 0.032, 0.02, tierTint, [0, 0.52, 0.45]),
      false,
    );
    root.add(lamp);
    return { root, joints: { lid }, skin: [], eyes: [lamp] };
  }
  const c = tier === 3 ? 0x8a7437 : tier === 2 ? PAL.humanDeep : 0x5d6350;
  root.add(
    w.mesh(`crate-${tier}`, w.hard, (k) => {
      k.box(1.12, 0.5, 0.68, c, [0, 0.29, 0], undefined, 0.05)
        .box(1.18, 0.09, 0.74, D, [0, 0.06, 0], undefined, 0.03);
      for (const s of [-1, 1]) {
        k.box(0.11, 0.56, 0.74, D, [s * 0.4, 0.29, 0], undefined, 0.02)
          .box(0.055, 0.09, 0.3, S, [s * 0.59, 0.36, 0], undefined, 0.02)
          .box(0.06, 0.14, 0.04, S, [s * 0.22, 0.46, -0.35], undefined, 0.008);
      }
    }),
  );
  const lid = w.joint(root, 0, 0.54, 0.34);
  lid.add(
    w.mesh(`crate-lid-${tier}`, w.hard, (k) =>
      k.box(1.14, 0.16, 0.7, c, [0, 0.07, -0.34], undefined, 0.05)
        .box(0.11, 0.18, 0.74, D, [0.4, 0.07, -0.34], undefined, 0.02)
        .box(0.11, 0.18, 0.74, D, [-0.4, 0.07, -0.34], undefined, 0.02)
        .box(0.42, 0.04, 0.34, G, [0, 0.16, -0.34], undefined, 0.015),
    ),
  );
  const lamp = w.mesh(
    "crate-lamp",
    w.glow.loot,
    (k) =>
      k.box(0.32, 0.038, 0.02, 0xffffff, [0, 0.47, -0.35])
        .box(0.32, 0.038, 0.02, 0xffffff, [0, 0.47, 0.35]),
    false,
  );
  root.add(lamp);
  return { root, joints: { lid }, skin: [], eyes: [lamp] };
}

export function canister(w: Workshop): THREE.Group {
  const root = new THREE.Group();
  root.add(
    w.mesh("canister", w.hard, (k) =>
      k.cyl(0.32, 0.32, 0.96, PAL.rust, [0, 0.52, 0], undefined, 20)
        .torus(0.335, 0.036, D, [0, 0.16, 0], [Math.PI / 2, 0, 0], 20)
        .torus(0.335, 0.036, D, [0, 0.88, 0], [Math.PI / 2, 0, 0], 20)
        .cyl(0.12, 0.21, 0.15, S, [0, 1.06, 0], undefined, 14)
        .torus(0.08, 0.016, PAL.loot, [0, 1.15, 0], [Math.PI / 2, 0, 0], 12)
        .box(0.26, 0.22, 0.05, B, [0, 0.54, -0.31], undefined, 0.01),
    ),
  );
  root.add(
    w.mesh("canister-lit", w.glow.aegis, (k) => k.torus(0.328, 0.015, 0xffffff, [0, 0.7, 0], [Math.PI / 2, 0, 0], 20), false),
  );
  return root;
}

export function pickup(w: Workshop, kind: string): THREE.Group {
  const root = new THREE.Group();
  const human = kind === "med" || kind === "cell";
  root.add(
    w.mesh(`pick-${human}`, w.hard, (k) =>
      k.box(0.32, 0.21, 0.21, human ? B : D, [0, 0, 0], undefined, 0.04)
        .box(0.35, 0.055, 0.23, G, [0, 0, 0], undefined, 0.02)
        .box(0.12, 0.04, 0.05, S, [0, 0.115, 0], undefined, 0.01),
    ),
  );
  root.add(w.mesh("pick-lit", human ? w.glow.human : w.glow.loot, (k) => k.box(0.18, 0.05, 0.225, 0xffffff, [0, 0.055, 0]), false));
  return root;
}

/** Shield pylons are instanced, so this returns bare geometry. */
export function pylon(w: Workshop): { body: THREE.BufferGeometry; eye: THREE.BufferGeometry } {
  return {
    body: w.geo("pylon", (k) => {
      k.cyl(0.8, 1.25, 1.3, D, [0, 0.65, 0], undefined, 6)
        .cyl(0.68, 0.8, 0.45, G, [0, 1.45, 0], undefined, 6);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        k.box(0.32, 16.8, 0.52, i ? G : B, [Math.cos(a) * 0.44, 8.7, Math.sin(a) * 0.44], [0, -a, 0.014], 0.05)
          .box(0.18, 2.2, 0.4, A, [Math.cos(a) * 0.64, 14.5, Math.sin(a) * 0.64], [0, -a, 0.04], 0.03);
      }
      for (let y = 3; y < 16.5; y += 3.1) k.cyl(0.54, 0.54, 0.22, S, [0, y, 0], undefined, 6);
    }),
    eye: w.geo("pylon-eye", (k) => k.cyl(0.13, 0.13, 15.6, 0xffffff, [0, 8.8, 0], undefined, 8)),
  };
}
