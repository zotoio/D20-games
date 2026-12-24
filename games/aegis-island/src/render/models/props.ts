import * as THREE from "three";
import { PAL } from "../palette.ts";
import type { Rig, Workshop } from "./workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;

export function relay(w: Workshop): Rig {
  const root = new THREE.Group();
  const base = w.mesh("relay-base", w.hard, (k) => {
    k.cyl(1.5, 1.8, 0.5, D, [0, 0.25, 0], undefined, 8).cyl(1.05, 1.2, 0.5, G, [0, 0.7, 0], undefined, 8);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const c = Math.cos(a);
      const s = Math.sin(a);
      k.box(0.34, 6.4, 0.5, PAL.bone, [c * 0.86, 3.6, s * 0.86], [0, -a, 0.07], 0.06).box(0.5, 1.6, 0.7, D, [c * 1.15, 1.2, s * 1.15], [0, -a, 0.2], 0.06).box(0.2, 2.4, 0.3, G, [c * 0.62, 7.4, s * 0.62], [0, -a, 0.1], 0.04);
    }
    for (const y of [1.6, 3.4, 5.2]) k.torus(0.86, 0.07, S, [0, y, 0], [Math.PI / 2, 0, 0], 32);
    k.cyl(0.05, 0.12, 5, D, [0, 10.4, 0]);
  });
  root.add(base);
  const core = w.mesh("relay-core", w.glow.core, (k) => k.cyl(0.26, 0.26, 5.6, 0xffffff, [0, 3.7, 0], undefined, 16).ball(0.16, 0xffffff, [0, 12.9, 0]).cyl(1.24, 1.24, 0.05, 0xffffff, [0, 0.95, 0], undefined, 8), false);
  root.add(core);
  const joints: Rig["joints"] = { core };
  for (let i = 0; i < 3; i++) {
    const r = w.joint(root, 0, 2.4 + i * 1.9, 0);
    r.add(w.mesh("relay-ring", w.hard, (k) => {
      k.torus(1.65, 0.07, S, [0, 0, 0], [Math.PI / 2, 0, 0], 48);
      for (let j = 0; j < 3; j++) k.box(0.42, 0.34, 0.26, PAL.aegisDeep, [Math.cos(j * 2.094) * 1.65, 0, Math.sin(j * 2.094) * 1.65], [0, -j * 2.094, 0], 0.05);
    }));
    joints[`ring${i}`] = r;
  }
  const panel = w.joint(root, 0, 0, 2.25);
  panel.add(w.mesh("relay-panel", w.hard, (k) => k.box(0.9, 1.1, 0.4, D, [0, 0.55, 0], undefined, 0.05).box(1.0, 0.1, 0.62, PAL.bone, [0, 1.14, 0.06], [0.5, 0, 0], 0.03)));
  panel.add(w.mesh("relay-screen", w.glow.core, (k) => k.box(0.8, 0.02, 0.44, 0xffffff, [0, 1.2, 0.085], [0.5, 0, 0], 0.005), false));
  return { root, joints, skin: [], eyes: [core, panel.children[1] as THREE.Mesh] };
}

export function terminal(w: Workshop): Rig {
  const root = new THREE.Group();
  root.add(w.mesh("terminal", w.hard, (k) => k.box(0.7, 0.1, 0.5, D, [0, 0.05, 0], undefined, 0.03).box(0.3, 0.95, 0.24, G, [0, 0.52, 0.02], undefined, 0.04).box(0.86, 0.6, 0.1, PAL.bone, [0, 1.3, 0], [-0.2, 0, 0], 0.03).box(0.6, 0.05, 0.3, D, [0, 0.98, -0.2], [0.15, 0, 0], 0.02).cyl(0.012, 0.012, 0.6, D, [0.36, 1.8, 0.06])));
  const screen = w.mesh("terminal-screen", w.glow.loot, (k) => {
    for (let i = 0; i < 5; i++) k.box(0.62 - ((i * 37) % 5) * 0.07, 0.03, 0.01, 0xffffff, [-(((i * 37) % 5) * 0.035), 1.45 - i * 0.075, -0.062 + (i - 2) * 0.0152 + 0.002], [-0.2, 0, 0], 0.002);
  }, false);
  root.add(screen);
  return { root, joints: { screen }, skin: [], eyes: [screen] };
}

export function crate(w: Workshop, tier: number): Rig {
  const root = new THREE.Group();
  const c = tier === 3 ? 0x8a7437 : tier === 2 ? PAL.humanDeep : 0x5d6350;
  root.add(w.mesh(`crate-${tier}`, w.hard, (k) => {
    k.box(1.1, 0.5, 0.66, c, [0, 0.29, 0], undefined, 0.05).box(1.16, 0.08, 0.72, D, [0, 0.06, 0], undefined, 0.03);
    for (const s of [-1, 1]) k.box(0.1, 0.56, 0.72, D, [s * 0.4, 0.29, 0], undefined, 0.02).box(0.05, 0.08, 0.28, S, [s * 0.58, 0.36, 0], undefined, 0.02);
  }));
  const lid = w.joint(root, 0, 0.54, 0.33);
  lid.add(w.mesh(`crate-lid-${tier}`, w.hard, (k) => k.box(1.12, 0.16, 0.68, c, [0, 0.07, -0.33], undefined, 0.05).box(0.1, 0.18, 0.72, D, [0.4, 0.07, -0.33], undefined, 0.02).box(0.1, 0.18, 0.72, D, [-0.4, 0.07, -0.33], undefined, 0.02)));
  const lamp = w.mesh("crate-lamp", w.glow.loot, (k) => k.box(0.3, 0.035, 0.02, 0xffffff, [0, 0.47, -0.34]).box(0.3, 0.035, 0.02, 0xffffff, [0, 0.47, 0.34]), false);
  root.add(lamp);
  return { root, joints: { lid }, skin: [], eyes: [lamp] };
}

export function canister(w: Workshop): THREE.Group {
  const root = new THREE.Group();
  root.add(w.mesh("canister", w.hard, (k) => k.cyl(0.32, 0.32, 0.94, PAL.rust, [0, 0.52, 0], undefined, 18).torus(0.33, 0.035, D, [0, 0.16, 0], [Math.PI / 2, 0, 0]).torus(0.33, 0.035, D, [0, 0.88, 0], [Math.PI / 2, 0, 0]).cyl(0.12, 0.2, 0.14, S, [0, 1.05, 0]).box(0.24, 0.2, 0.05, PAL.bone, [0, 0.54, -0.31], undefined, 0.01)));
  root.add(w.mesh("canister-lit", w.glow.aegis, (k) => k.torus(0.325, 0.014, 0xffffff, [0, 0.7, 0], [Math.PI / 2, 0, 0]), false));
  return root;
}

export function pickup(w: Workshop, kind: string): THREE.Group {
  const root = new THREE.Group();
  const human = kind === "med" || kind === "cell";
  root.add(w.mesh(`pick-${human}`, w.hard, (k) => k.box(0.3, 0.2, 0.2, human ? PAL.bone : D, [0, 0, 0], undefined, 0.04).box(0.33, 0.05, 0.22, G, [0, 0, 0], undefined, 0.02)));
  root.add(w.mesh("pick-lit", human ? w.glow.human : w.glow.loot, (k) => k.box(0.16, 0.05, 0.215, 0xffffff, [0, 0.055, 0]), false));
  return root;
}

/** Shield pylons are instanced, so this returns bare geometry. */
export function pylon(w: Workshop): { body: THREE.BufferGeometry; eye: THREE.BufferGeometry } {
  return {
    body: w.geo("pylon", (k) => {
      k.cyl(0.75, 1.15, 1.2, D, [0, 0.6, 0], undefined, 6);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        k.box(0.3, 16.6, 0.5, i ? G : PAL.bone, [Math.cos(a) * 0.42, 8.6, Math.sin(a) * 0.42], [0, -a, 0.012], 0.05);
      }
      for (let y = 3; y < 16; y += 3.2) k.cyl(0.5, 0.5, 0.2, S, [0, y, 0], undefined, 6);
    }),
    eye: w.geo("pylon-eye", (k) => k.cyl(0.12, 0.12, 15, 0xffffff, [0, 8.6, 0], undefined, 8)),
  };
}
