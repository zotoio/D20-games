import * as THREE from "three";
import type { WeaponId } from "../../../content/weapons.ts";
import type { Rig, Workshop } from "../workshop.ts";
import { arc } from "./arc.ts";
import { leftHand, rightHand } from "./hands.ts";
import type { WeaponModel } from "./model.ts";
import { attachAmmoDisplay } from "./optic.ts";
import { rail } from "./rail.ts";
import { rifle } from "./rifle.ts";
import { scatter } from "./scatter.ts";

const MODELS: Readonly<Record<WeaponId, WeaponModel>> = { rifle, scatter, rail, arc };

/** A weapon with both hands on it, holographic optic, and live diegetic ammo readout. */
export function weaponRig(w: Workshop, id: WeaponId): Rig {
  const def = MODELS[id];
  const root = new THREE.Group();
  const muzzle = w.joint(root, ...def.muzzle);
  const mag = w.joint(root, 0, 0, 0);
  const slide = w.joint(root, 0, 0, 0);
  const ads = w.joint(root, ...def.sight);
  let display: THREE.Object3D | null = null;
  def.build(w, {
    mag,
    slide,
    turn: [0, Math.PI / 2, 0],
    add: (mat, key, make, to = root) => to.add(w.mesh(`w-${id}-${key}`, mat, make, false)),
    display: (pos, rot, width, height, accent) => {
      display = attachAmmoDisplay(w, root, pos, rot, width, height, accent);
    },
  });
  const left = w.joint(root, ...def.support);
  left.add(leftHand(w));
  w.joint(root, 0, -0.088, def.grip).add(rightHand(w));
  const joints: Rig["joints"] = { muzzle, mag, slide, ads, left };
  if (display) joints.display = display;
  return { root, joints, skin: [], eyes: [] };
}
