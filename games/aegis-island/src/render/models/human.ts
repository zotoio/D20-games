import * as THREE from "three";
import { PAL } from "../palette.ts";
import type { Rig, Workshop } from "./workshop.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;

/** What sets one person apart from another. */
export interface Look {
  hood?: boolean;
  pack?: boolean;
  coat?: boolean;
  bare?: number;
  armed?: boolean;
}

/** A jointed person. `id` names the cached parts, so two people with one id must look the same. */
export function human(w: Workshop, id: string, suit: number, armor: number, accent: THREE.Material, look: Look = {}): Rig {
  const root = new THREE.Group();
  const hips = w.joint(root, 0, 0.94, 0);
  const dark = 0x25282a;
  const pelvis = w.mesh(`h-pelvis-${id}`, w.cloth, (k) => k.box(0.32, 0.2, 0.21, suit, [0, 0, 0], undefined, 0.06).box(0.35, 0.06, 0.24, dark, [0, 0.09, 0], undefined, 0.02).box(0.09, 0.12, 0.08, dark, [0.19, 0, 0.02], undefined, 0.02).box(0.08, 0.13, 0.09, dark, [-0.19, 0.01, -0.03], undefined, 0.02));
  hips.add(pelvis);
  const torso = w.joint(hips, 0, 0.1, 0);
  const chest = w.mesh(`h-chest-${id}`, w.cloth, (k) => {
    k.capsule(0.155, 0.2, suit, [0, 0.24, 0.01]).box(0.38, 0.34, 0.22, suit, [0, 0.3, 0.01], undefined, 0.09);
    k.box(0.34, 0.3, 0.09, armor, [0, 0.32, -0.12], [-0.06, 0, 0], 0.035).box(0.28, 0.1, 0.07, armor, [0, 0.13, -0.12], undefined, 0.025).box(0.34, 0.34, 0.08, armor, [0, 0.31, 0.13], undefined, 0.03);
    for (let i = -1; i <= 1; i++) k.box(0.075, 0.11, 0.05, dark, [i * 0.095, 0.2, -0.18], undefined, 0.015);
    if (look.pack) k.box(0.3, 0.4, 0.17, PAL.olive, [0, 0.31, 0.25], undefined, 0.05).cyl(0.06, 0.06, 0.34, PAL.rust, [0, 0.55, 0.25], [0, 0, Math.PI / 2]);
    if (look.coat) k.cyl(0.2, 0.29, 0.62, suit, [0, -0.14, 0.02], undefined, 12);
    k.cyl(0.065, 0.075, 0.1, suit, [0, 0.52, 0]);
  });
  torso.add(chest);
  const mark = w.mesh("h-mark", accent, (k) => k.box(0.1, 0.022, 0.012, 0xffffff, [0.08, 0.41, -0.166]).box(0.16, 0.03, 0.012, 0xffffff, [0, 0.42, 0.175]), false);
  torso.add(mark);
  const head = w.joint(torso, 0, 0.6, -0.01);
  const bare = look.bare;
  const skull = w.mesh(`h-head-${id}`, w.cloth, (k) => {
    if (bare !== undefined) {
      k.ball(0.105, bare, [0, 0.1, 0], [0.92, 1.18, 1.05]).box(0.03, 0.05, 0.04, bare, [0, 0.085, -0.11], undefined, 0.012).ball(0.112, dark, [0, 0.135, 0.022], [0.96, 1.02, 1.02]);
      k.box(0.19, 0.04, 0.05, dark, [0, 0.115, -0.092], undefined, 0.015).torus(0.09, 0.03, suit, [0, -0.03, 0], [Math.PI / 2, 0, 0]);
    } else {
      k.ball(0.135, armor, [0, 0.11, 0.01], [0.95, 1.08, 1.08]).box(0.22, 0.08, 0.16, armor, [0, 0.01, -0.05], undefined, 0.03).box(0.06, 0.09, 0.1, dark, [0.13, 0.09, 0.01], undefined, 0.02).box(0.06, 0.09, 0.1, dark, [-0.13, 0.09, 0.01], undefined, 0.02);
    }
    if (look.hood) k.torus(0.13, 0.045, suit, [0, 0.1, 0.015], [0.18, 0, 0]).ball(0.16, suit, [0, 0.12, 0.05], [0.95, 1.05, 0.9]);
  });
  head.add(skull);
  if (bare === undefined) head.add(w.mesh("h-visor", w.glass, (k) => k.ball(0.125, 0xffffff, [0, 0.115, -0.035], [0.88, 0.55, 1])));
  const skin = [pelvis, chest, skull];
  const joints: Rig["joints"] = { hips, torso, head };
  for (const [n, s] of [["L", -1], ["R", 1]] as const) {
    const sh = w.joint(torso, s * 0.235, 0.44, 0);
    const upper = w.mesh(`h-arm-${id}`, w.cloth, (k) => k.capsule(0.058, 0.2, suit, [0, -0.13, 0]).box(0.13, 0.15, 0.15, armor, [0, -0.03, 0], undefined, 0.045));
    const elbow = w.joint(sh, 0, -0.28, 0);
    const fore = w.mesh(`h-fore-${id}`, w.cloth, (k) => k.capsule(0.048, 0.18, suit, [0, -0.12, 0]).box(0.095, 0.15, 0.1, armor, [0, -0.13, 0], undefined, 0.03).ball(0.052, dark, [0, -0.28, 0], [0.9, 1.2, 1]));
    sh.add(upper);
    elbow.add(fore);
    const hip = w.joint(hips, s * 0.095, -0.05, 0);
    const thigh = w.mesh(`h-thigh-${id}`, w.cloth, (k) => k.capsule(0.082, 0.28, suit, [0, -0.2, 0]).box(0.13, 0.2, 0.08, armor, [0, -0.16, -0.055], undefined, 0.03));
    const knee = w.joint(hip, 0, -0.43, 0);
    const shin = w.mesh(`h-shin-${id}`, w.cloth, (k) => k.capsule(0.06, 0.26, suit, [0, -0.2, 0.01]).box(0.11, 0.12, 0.07, armor, [0, -0.02, -0.06], undefined, 0.025).box(0.11, 0.17, 0.13, dark, [0, -0.33, 0], undefined, 0.03).box(0.115, 0.09, 0.27, dark, [0, -0.415, -0.05], undefined, 0.03));
    hip.add(thigh);
    knee.add(shin);
    Object.assign(joints, { [`arm${n}`]: sh, [`elbow${n}`]: elbow, [`hip${n}`]: hip, [`knee${n}`]: knee });
    skin.push(upper, fore, thigh, shin);
  }
  if (look.armed) {
    const g = w.joint(torso, 0.1, 0.3, -0.3);
    g.add(w.mesh("h-rifle", w.hard, (k) => k.box(0.05, 0.1, 0.5, D, [0, 0, 0], undefined, 0.015).box(0.055, 0.04, 0.28, S, [0, 0.06, -0.06], undefined, 0.01).cyl(0.014, 0.014, 0.34, D, [0, 0.015, -0.4], [Math.PI / 2, 0, 0]).box(0.04, 0.16, 0.07, G, [0, -0.11, -0.05], [0.2, 0, 0], 0.01).box(0.045, 0.1, 0.2, G, [0, -0.02, 0.3], undefined, 0.015)));
    joints.gun = g;
  }
  return { root, joints, skin, eyes: [] };
}
