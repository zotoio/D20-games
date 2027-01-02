import * as THREE from "three";
import type { WeaponId } from "../../../content/weapons.ts";
import type { Rig, Workshop } from "../workshop.ts";
import { arc } from "./arc.ts";
import { attachBlueSight } from "./blue-sight.ts";
import { flame } from "./flame.ts";
import { leftHand, rightHand } from "./hands.ts";
import { hmg } from "./hmg.ts";
import type { WeaponModel } from "./model.ts";
import { pistol } from "./pistol.ts";
import { rail } from "./rail.ts";
import { rifle } from "./rifle.ts";
import { scatter } from "./scatter.ts";

const MODELS: Readonly<Record<WeaponId, WeaponModel>> = { pistol, rifle, hmg, scatter, rail, flame, arc };

/**
 * Day-1 first-person weapon and gloves from 9ac504a4.
 * Hero GLBs and fp-arms stay on disk for other games and archives; Aegis no longer loads them.
 */
export function weaponRig(w: Workshop, id: WeaponId, quality: "mobile" | "low" | "medium" | "high" | "ultra" = "ultra"): Rig {
  const def = MODELS[id];
  const root = new THREE.Group();
  root.name = `weapon-${id}`;
  const joints: Rig["joints"] = {
    muzzle: w.joint(root, ...def.muzzle),
    mag: w.joint(root, 0, 0, 0),
    slide: w.joint(root, 0, 0, 0),
    ads: w.joint(root, ...def.sight),
  };
  def.build(w, {
    mag: joints.mag!,
    slide: joints.slide!,
    turn: [0, Math.PI / 2, 0],
    add: (mat, key, make, to = root) => to.add(w.mesh(`w-${id}-${key}`, mat, make, false)),
    display: () => undefined,
  });
  const left = w.joint(root, ...def.support);
  left.add(leftHand(w));
  joints.left = left;
  const grip = w.joint(root, 0, -0.088, def.grip);
  grip.add(rightHand(w));
  joints.right = grip;
  if (id === "rifle") {
    const sight = attachBlueSight(root, quality);
    if (sight) {
      joints.laser = sight.emitter;
      joints.window = sight.window;
      root.userData.disposeSight = sight.dispose;
    }
  }
  return { root, joints, skin: [], eyes: [] };
}
