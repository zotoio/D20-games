import * as THREE from "three";
import { PAL } from "../palette.ts";
import type { Rig, Workshop } from "./workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;

/** What sets one person apart from another. */
export interface Look {
  hood?: boolean;
  pack?: boolean;
  coat?: boolean;
  bare?: number;
  armed?: boolean;
}

/**
 * Articulated armored resistance fighter / NPC with distinct silhouette gear:
 * MOLLE ballistic plate carrier, shoulder pauldrons, armored collar, comms radio & belt pouches,
 * optional field pack with whip antenna, weathered coat tails, draped hood & respirator,
 * visor-lit tactical helmet or expressive goggled head, and holographic-sighted pulse rifle.
 */
export function human(w: Workshop, id: string, suit: number, armor: number, accent: THREE.Material, look: Look = {}): Rig {
  const root = new THREE.Group();
  const hips = w.joint(root, 0, 0.94, 0);
  const dark = 0x222528;

  const pelvis = w.mesh(`h-pelvis-${id}`, w.cloth, (k) =>
    k.box(0.32, 0.2, 0.22, suit, [0, 0, 0], undefined, 0.06)
      .box(0.36, 0.065, 0.25, dark, [0, 0.09, 0], undefined, 0.02)
      .box(0.08, 0.07, 0.04, S, [0, 0.09, -0.125], undefined, 0.01)
      // Tactical holster, canteen & utility pouches on belt.
      .box(0.095, 0.14, 0.09, dark, [0.195, -0.02, 0.02], undefined, 0.02)
      .box(0.085, 0.13, 0.1, dark, [-0.195, 0.01, -0.03], undefined, 0.02)
      .box(0.14, 0.11, 0.07, PAL.olive, [0, 0.04, 0.14], undefined, 0.02),
  );
  hips.add(pelvis);

  const torso = w.joint(hips, 0, 0.1, 0);
  const chest = w.mesh(`h-chest-${id}`, w.cloth, (k) => {
    k.capsule(0.155, 0.21, suit, [0, 0.24, 0.01]).box(0.39, 0.35, 0.23, suit, [0, 0.3, 0.01], undefined, 0.09);
    // Layered ballistic plate carrier, armored gorget collar & side cummerbund plates.
    k.box(0.35, 0.31, 0.095, armor, [0, 0.32, -0.122], [-0.06, 0, 0], 0.035)
      .box(0.29, 0.11, 0.075, armor, [0, 0.13, -0.12], undefined, 0.025)
      .box(0.35, 0.35, 0.085, armor, [0, 0.31, 0.132], undefined, 0.03)
      .torus(0.135, 0.032, armor, [0, 0.49, 0.0], [Math.PI / 2 + 0.12, 0, 0], 14)
      // Chest comms radio + stub antenna on left strap.
      .box(0.065, 0.12, 0.045, dark, [-0.125, 0.36, -0.17], undefined, 0.012)
      .cyl(0.008, 0.008, 0.2, dark, [-0.14, 0.51, -0.165], [0, 0, 0.1], 6);
    // Triple MOLLE mag pouches across chest.
    for (let i = -1; i <= 1; i++) k.box(0.078, 0.115, 0.055, dark, [i * 0.098, 0.2, -0.185], undefined, 0.015);
    if (look.pack) {
      // Field expedition rucksack with bedroll, side canisters & whip comms mast.
      k.box(0.32, 0.42, 0.19, PAL.olive, [0, 0.32, 0.26], undefined, 0.05)
        .box(0.26, 0.16, 0.07, dark, [0, 0.24, 0.36], undefined, 0.025)
        .cyl(0.065, 0.065, 0.36, PAL.rust, [0, 0.57, 0.26], [0, 0, Math.PI / 2], 12)
        .cyl(0.01, 0.012, 0.58, D, [0.13, 0.72, 0.26], [0.12, 0, -0.06], 6);
    }
    if (look.coat) {
      // Weathered split field coat tails & collar lapel.
      k.cyl(0.205, 0.31, 0.66, suit, [0, -0.15, 0.025], undefined, 14)
        .box(0.34, 0.08, 0.26, dark, [0, 0.48, 0.02], undefined, 0.025);
    }
    k.cyl(0.065, 0.075, 0.11, suit, [0, 0.52, 0]);
  });
  torso.add(chest);

  const mark = w.mesh(
    "h-mark",
    accent,
    (k) =>
      k.box(0.11, 0.024, 0.012, 0xffffff, [0.085, 0.42, -0.172])
        .box(0.17, 0.032, 0.012, 0xffffff, [0, 0.43, 0.18]),
    false,
  );
  torso.add(mark);

  const head = w.joint(torso, 0, 0.6, -0.01);
  const bare = look.bare;
  const skull = w.mesh(`h-head-${id}`, w.cloth, (k) => {
    if (bare !== undefined) {
      k.ball(0.105, bare, [0, 0.1, 0], [0.92, 1.18, 1.05])
        .box(0.03, 0.05, 0.04, bare, [0, 0.085, -0.11], undefined, 0.012)
        .ball(0.114, dark, [0, 0.138, 0.024], [0.96, 1.02, 1.02])
        // Tactical goggles pushed on brow/eyes, comms headset & woven scarf.
        .box(0.2, 0.044, 0.056, dark, [0, 0.122, -0.094], undefined, 0.015)
        .box(0.045, 0.07, 0.07, D, [0.105, 0.1, 0.01], undefined, 0.014)
        .box(0.018, 0.016, 0.1, D, [0.085, 0.06, -0.065], [0.2, -0.45, 0], 0.005)
        .torus(0.095, 0.034, suit, [0, -0.03, 0], [Math.PI / 2, 0, 0], 14);
    } else {
      // Sculpted armored resistance helmet with brow crest, chin respirator & comms ear cups.
      k.ball(0.138, armor, [0, 0.115, 0.01], [0.95, 1.08, 1.08])
        .box(0.16, 0.045, 0.18, armor, [0, 0.23, -0.01], [0.14, 0, 0], 0.02)
        .box(0.22, 0.085, 0.17, armor, [0, 0.01, -0.055], undefined, 0.03)
        .cyl(0.036, 0.036, 0.06, dark, [0.06, 0.01, -0.13], [Math.PI / 2, 0.25, 0], 10)
        .cyl(0.036, 0.036, 0.06, dark, [-0.06, 0.01, -0.13], [Math.PI / 2, -0.25, 0], 10)
        .box(0.062, 0.095, 0.105, dark, [0.132, 0.095, 0.01], undefined, 0.02)
        .box(0.062, 0.095, 0.105, dark, [-0.132, 0.095, 0.01], undefined, 0.02);
    }
    if (look.hood) {
      k.torus(0.135, 0.048, suit, [0, 0.1, 0.015], [0.18, 0, 0], 16)
        .ball(0.165, suit, [0, 0.125, 0.052], [0.95, 1.05, 0.9]);
    }
  });
  head.add(skull);
  if (bare === undefined) {
    head.add(
      w.mesh("h-visor", w.glass, (k) => k.ball(0.128, 0xffffff, [0, 0.118, -0.038], [0.88, 0.56, 1])),
      w.mesh("h-visor-trim", accent, (k) => k.box(0.15, 0.012, 0.012, 0xffffff, [0, 0.148, -0.132]), false),
    );
  }

  const skin = [pelvis, chest, skull];
  const joints: Rig["joints"] = { hips, torso, head };
  for (const [n, s] of [["L", -1], ["R", 1]] as const) {
    const sh = w.joint(torso, s * 0.24, 0.44, 0);
    const upper = w.mesh(`h-arm-${id}`, w.cloth, (k) =>
      k.capsule(0.058, 0.2, suit, [0, -0.13, 0])
        .box(0.145, 0.16, 0.165, armor, [s * 0.01, -0.03, 0], [0, 0, s * -0.12], 0.045),
    );
    const elbow = w.joint(sh, 0, -0.28, 0);
    const fore = w.mesh(`h-fore-${id}`, w.cloth, (k) =>
      k.capsule(0.048, 0.18, suit, [0, -0.12, 0])
        .box(0.1, 0.16, 0.11, armor, [0, -0.12, 0], undefined, 0.03)
        .box(0.09, 0.08, 0.08, dark, [0, -0.01, 0.02], undefined, 0.025)
        .ball(0.054, dark, [0, -0.28, 0], [0.9, 1.2, 1]),
    );
    sh.add(upper);
    elbow.add(fore);

    const hip = w.joint(hips, s * 0.095, -0.05, 0);
    const thigh = w.mesh(`h-thigh-${id}`, w.cloth, (k) =>
      k.capsule(0.083, 0.28, suit, [0, -0.2, 0])
        .box(0.135, 0.21, 0.085, armor, [0, -0.16, -0.056], undefined, 0.03),
    );
    const knee = w.joint(hip, 0, -0.43, 0);
    const shin = w.mesh(`h-shin-${id}`, w.cloth, (k) =>
      k.capsule(0.06, 0.26, suit, [0, -0.2, 0.01])
        .box(0.115, 0.13, 0.075, armor, [0, -0.02, -0.062], undefined, 0.025)
        .box(0.115, 0.18, 0.135, dark, [0, -0.33, 0], undefined, 0.03)
        .box(0.12, 0.095, 0.28, dark, [0, -0.415, -0.055], undefined, 0.03),
    );
    hip.add(thigh);
    knee.add(shin);
    Object.assign(joints, { [`arm${n}`]: sh, [`elbow${n}`]: elbow, [`hip${n}`]: hip, [`knee${n}`]: knee });
    skin.push(upper, fore, thigh, shin);
  }

  if (look.armed) {
    const g = w.joint(torso, 0.1, 0.3, -0.3);
    g.add(
      w.mesh("h-rifle", w.hard, (k) =>
        k.box(0.052, 0.1, 0.52, D, [0, 0, 0], undefined, 0.015)
          .box(0.058, 0.044, 0.3, B, [0, 0.058, -0.07], undefined, 0.01)
          .box(0.036, 0.045, 0.075, D, [0, 0.105, -0.02], undefined, 0.008)
          .cyl(0.015, 0.015, 0.38, S, [0, 0.015, -0.42], [Math.PI / 2, 0, 0], 10)
          .box(0.034, 0.036, 0.09, D, [0, 0.015, -0.58], undefined, 0.006)
          .box(0.042, 0.17, 0.072, G, [0, -0.115, -0.05], [0.2, 0, 0], 0.01)
          .box(0.048, 0.105, 0.22, G, [0, -0.02, 0.31], undefined, 0.015),
      ),
    );
    joints.gun = g;
  }

  return { root, joints, skin, eyes: [] };
}
