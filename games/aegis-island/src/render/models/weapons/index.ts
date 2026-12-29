import * as THREE from "three";
import { cloneStaticGlb } from "@demos/render";
import type { WeaponId } from "../../../content/weapons.ts";
import { heroAssets } from "../heroes.ts";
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

  const vk9 = id === "rifle" ? heroAssets().vk9Rifle : null;
  if (vk9) {
    const cloned = cloneStaticGlb(vk9, { castShadow: false, receiveShadow: true, envMapIntensity: 0.85 });
    const bodyParts: THREE.Object3D[] = [];
    const magParts: THREE.Object3D[] = [];
    const slideParts: THREE.Object3D[] = [];
    for (const child of [...cloned.children]) {
      if (child.name.includes("VK9_Mag")) magParts.push(child);
      else if (child.name.includes("VK9_Slide")) slideParts.push(child);
      else bodyParts.push(child);
    }
    cloned.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            if (m.name.includes("OpticGlass")) {
              m.transparent = true;
              m.opacity = 0.14;
              m.depthWrite = false;
              m.roughness = 0.05;
              m.metalness = 0.12;
              m.color.setHex(0x62e8f2);
            } else if (m.name.includes("GlowCyan")) {
              m.emissive.setHex(0x28f6e8);
              m.emissiveIntensity = 1.65;
            } else if (m.name.includes("GlowAmber")) {
              m.emissive.setHex(0xff9c24);
              m.emissiveIntensity = 1.5;
            } else if (m.name.includes("Titanium")) {
              m.color.setHex(0x626e78);
              m.metalness = 0.72;
              m.roughness = 0.38;
              m.normalScale.set(0.06, 0.06);
              m.envMapIntensity = 0.65;
            } else if (m.name.includes("Gunmetal")) {
              // Preserve custom 1024x1024 vk9_receiver_decal.png stencil albedo & chipped edge wear!
              m.color.setHex(0xffffff);
              m.metalness = 0.56;
              m.roughness = 0.44;
              m.normalScale.set(0.16, 0.16);
              m.envMapIntensity = 0.78;
            } else if (m.name.includes("GunDark")) {
              m.color.setHex(0x28303a);
              m.metalness = 0.68;
              m.roughness = 0.48;
              m.normalScale.set(0.18, 0.18);
              m.envMapIntensity = 0.74;
            } else if (m.name.includes("Ceramic")) {
              m.color.setHex(0x807968);
              m.metalness = 0.10;
              m.roughness = 0.58;
              m.normalScale.set(0.14, 0.14);
              m.envMapIntensity = 0.62;
            } else if (m.name.includes("Carbon")) {
              m.color.setHex(0x1b1e24);
              m.metalness = 0.24;
              m.roughness = 0.38;
              m.normalScale.set(0.24, 0.24);
              m.envMapIntensity = 0.72;
            } else if (m.name.includes("Rubber")) {
              m.color.setHex(0x181a1e);
              m.metalness = 0.0;
              m.roughness = 0.92;
              m.normalScale.set(0.22, 0.22);
              m.envMapIntensity = 0.45;
            }
          }
        }
      }
    });
    for (const p of bodyParts) root.add(p);
    for (const p of magParts) mag.add(p);
    for (const p of slideParts) slide.add(p);
    display = attachAmmoDisplay(w, root, [0, 0.079, 0.052], [-0.22, 0, 0], 0.036, 0.019, "#5df2e0");
  } else {
    def.build(w, {
      mag,
      slide,
      turn: [0, Math.PI / 2, 0],
      add: (mat, key, make, to = root) => to.add(w.mesh(`w-${id}-${key}`, mat, make, false)),
      display: (pos, rot, width, height, accent) => {
        display = attachAmmoDisplay(w, root, pos, rot, width, height, accent);
      },
    });
  }
  const left = w.joint(root, id === "rifle" ? -0.012 : def.support[0], id === "rifle" ? -0.024 : def.support[1], id === "rifle" ? -0.175 : def.support[2]);
  left.add(leftHand(w));
  w.joint(root, 0, id === "rifle" ? -0.072 : -0.088, id === "rifle" ? 0.052 : def.grip).add(rightHand(w));
  const joints: Rig["joints"] = { muzzle, mag, slide, ads, left };
  if (display) joints.display = display;
  return { root, joints, skin: [], eyes: [] };
}
