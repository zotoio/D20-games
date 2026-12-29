import * as THREE from "three";
import { cloneStaticGlb } from "@demos/render";
import type { WeaponId } from "../../../content/weapons.ts";
import { handsGlb, weaponGlb } from "../heroes.ts";
import type { Rig, Workshop } from "../workshop.ts";
import { arc } from "./arc.ts";
import { attachSkinnedHands } from "./fps-arms.ts";
import { leftHand, rightHand } from "./hands.ts";
import type { WeaponModel } from "./model.ts";
import { attachAmmoDisplay } from "./optic.ts";
import { rail } from "./rail.ts";
import { rifle } from "./rifle.ts";
import { scatter } from "./scatter.ts";

const MODELS: Readonly<Record<WeaponId, WeaponModel>> = { rifle, scatter, rail, arc };

interface WeaponBinding {
  magKey: string;
  slideKey: string;
  displayPos: readonly [number, number, number];
  displayRot: readonly [number, number, number];
  displaySize: readonly [number, number];
  displayAccent: string;
  leftGrip: readonly [number, number, number];
  rightGrip: readonly [number, number, number];
  leftRot: readonly [number, number, number];
  rightRot: readonly [number, number, number];
}

const BINDINGS: Readonly<Record<WeaponId, WeaponBinding>> = {
  rifle: {
    magKey: "VK9_Mag",
    slideKey: "VK9_Slide",
    displayPos: [0, 0.079, 0.052],
    displayRot: [-0.22, 0, 0],
    displaySize: [0.036, 0.019],
    displayAccent: "#5df2e0",
    leftGrip: [-0.062, -0.038, -0.155],
    rightGrip: [0.018, -0.088, 0.052],
    leftRot: [1.57, -0.18, -0.55],
    rightRot: [-0.3, 1.57, 0],
  },
  scatter: {
    magKey: "Scatter_Mag",
    slideKey: "Scatter_Slide",
    displayPos: [0, 0.070, 0.062],
    displayRot: [-0.24, 0, 0],
    displaySize: [0.034, 0.018],
    displayAccent: "#f0c35a",
    leftGrip: [-0.055, -0.032, -0.300],
    rightGrip: [0.018, -0.088, 0.050],
    leftRot: [1.57, -0.18, -0.55],
    rightRot: [-0.3, 1.57, 0],
  },
  rail: {
    magKey: "Rail_Mag",
    slideKey: "Rail_Slide",
    displayPos: [0, 0.143, 0.118],
    displayRot: [-0.18, 0, 0],
    displaySize: [0.035, 0.018],
    displayAccent: "#64f8ff",
    leftGrip: [-0.058, -0.036, -0.210],
    rightGrip: [0.018, -0.088, 0.064],
    leftRot: [1.57, -0.18, -0.55],
    rightRot: [-0.3, 1.57, 0],
  },
  arc: {
    magKey: "Arc_Mag",
    slideKey: "Arc_Slide",
    displayPos: [0, 0.079, 0.044],
    displayRot: [-0.22, 0, 0],
    displaySize: [0.034, 0.018],
    displayAccent: "#f0c35a",
    leftGrip: [-0.058, -0.040, -0.300],
    rightGrip: [0.018, -0.088, 0.056],
    leftRot: [1.57, -0.18, -0.55],
    rightRot: [-0.3, 1.57, 0],
  },
};

function tuneMaterial(m: THREE.Material): void {
  if (!(m instanceof THREE.MeshStandardMaterial)) return;
  const n = m.name;
  if (n.includes("OpticGlass")) {
    m.transparent = true;
    m.opacity = 0.16;
    m.depthWrite = false;
    m.roughness = 0.05;
    m.metalness = 0.15;
    m.color.setHex(0x66e8f2);
  } else if (n.includes("ScopeGlass")) {
    m.transparent = true;
    m.opacity = 0.24;
    m.depthWrite = false;
    m.roughness = 0.03;
    m.metalness = 0.45;
    m.color.setHex(0x163842);
  } else if (n.includes("GlowCyan")) {
    m.emissive.setHex(0x28f6e8);
    m.emissiveIntensity = 1.65;
  } else if (n.includes("GlowAmber")) {
    m.emissive.setHex(0xff9c24);
    m.emissiveIntensity = 1.5;
  } else if (n.includes("GloveLED")) {
    m.emissive.setHex(0x32f6e6);
    m.emissiveIntensity = 1.45;
  } else if (n.includes("Titanium")) {
    m.color.setHex(0x98a4b0);
    m.metalness = 0.88;
    m.roughness = 0.25;
    m.normalScale.set(0.38, 0.38);
    m.envMapIntensity = 1.08;
  } else if (n.includes("EdgeHighlight")) {
    m.color.setHex(0xb8c2cc);
    m.metalness = 0.94;
    m.roughness = 0.22;
    m.normalScale.set(0.28, 0.28);
    m.envMapIntensity = 1.25;
  } else if (n.includes("Gunmetal")) {
    // Preserve custom 2048x2048 stencil decal albedo & chipped edge wear.
    m.color.setHex(0xffffff);
    m.metalness = 0.66;
    m.roughness = 0.36;
    m.normalScale.set(0.66, 0.66);
    m.envMapIntensity = 1.05;
  } else if (n.includes("GunDark")) {
    m.color.setHex(0x28303b);
    m.metalness = 0.72;
    m.roughness = 0.38;
    m.normalScale.set(0.42, 0.42);
    m.envMapIntensity = 0.96;
  } else if (n.includes("Copper")) {
    m.color.setHex(0xdc7c3e);
    m.metalness = 0.94;
    m.roughness = 0.24;
    m.envMapIntensity = 0.95;
  } else if (n.includes("Brass")) {
    m.color.setHex(0xe6b848);
    m.metalness = 0.92;
    m.roughness = 0.26;
    m.envMapIntensity = 0.92;
  } else if (n.includes("CrimsonShell")) {
    m.color.setHex(0xb82c1c);
    m.metalness = 0.05;
    m.roughness = 0.30;
    m.envMapIntensity = 0.70;
  } else if (n.includes("Walnut")) {
    m.color.setHex(0x462d1c);
    m.metalness = 0.0;
    m.roughness = 0.52;
    m.envMapIntensity = 0.45;
  } else if (n.includes("OlivePaint")) {
    m.color.setHex(0x444e36);
    m.metalness = 0.14;
    m.roughness = 0.46;
    m.envMapIntensity = 0.65;
  } else if (n.includes("Ceramic")) {
    m.color.setHex(0x888170);
    m.metalness = 0.08;
    m.roughness = 0.50;
    m.envMapIntensity = 0.62;
  } else if (n.includes("GloveCarbon")) {
    // Knuckle shells must read as matte polymer, not chrome, under raking viewmodel sun.
    m.color.setHex(0x2c3136);
    m.metalness = 0.08;
    m.roughness = 0.68;
    m.normalScale.set(0.55, 0.55);
    m.envMapIntensity = 0.28;
  } else if (n.includes("Carbon")) {
    m.color.setHex(0xffffff);
    m.metalness = 0.28;
    m.roughness = 0.28;
    m.normalScale.set(0.84, 0.84);
    m.envMapIntensity = 0.94;
  } else if (n.includes("Rubber")) {
    m.color.setHex(0xffffff);
    m.metalness = 0.0;
    m.roughness = 0.90;
    m.normalScale.set(0.82, 0.82);
    m.envMapIntensity = 0.38;
  } else if (n.includes("GloveLeather")) {
    m.color.setHex(0xb7b1a8);
    m.metalness = 0.0;
    m.roughness = 0.78;
    m.normalScale.set(0.92, 0.92);
    m.envMapIntensity = 0.32;
  } else if (n.includes("SleeveCordura")) {
    m.color.setHex(0xffffff);
    m.metalness = 0.0;
    m.roughness = 0.94;
    m.normalScale.set(0.95, 0.95);
    m.envMapIntensity = 0.22;
  } else if (n.includes("GloveArmor")) {
    m.color.setHex(0x2b3539);
    m.metalness = 0.12;
    m.roughness = 0.70;
    m.normalScale.set(0.40, 0.40);
    m.envMapIntensity = 0.32;
  } else if (n.includes("GloveStitch")) {
    m.color.setHex(0x4b4a3f);
    m.metalness = 0.0;
    m.roughness = 0.90;
    m.envMapIntensity = 0.22;
  } else if (n.includes("GloveChrome")) {
    m.color.setHex(0x8a949c);
    m.metalness = 0.72;
    m.roughness = 0.38;
    m.envMapIntensity = 0.55;
  }
}

function tuneHierarchy(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) tuneMaterial(m);
  });
}

/** A hero weapon with sculpted tactical gloved hands, 2K Ultra PBR maps, holographic optic, and diegetic ammo readout. */
export function weaponRig(w: Workshop, id: WeaponId): Rig {
  const def = MODELS[id];
  const bind = BINDINGS[id];
  const root = new THREE.Group();
  const muzzle = w.joint(root, ...def.muzzle);
  const mag = w.joint(root, 0, 0, 0);
  const slide = w.joint(root, 0, 0, 0);
  const ads = w.joint(root, ...def.sight);
  let display: THREE.Object3D | null = null;

  const glb = weaponGlb(id);
  if (glb) {
    const cloned = cloneStaticGlb(glb, { castShadow: false, receiveShadow: true, envMapIntensity: 0.82 });
    const magNode = cloned.getObjectByName(bind.magKey);
    const slideNode = cloned.getObjectByName(bind.slideKey);
    tuneHierarchy(cloned);
    if (magNode) mag.add(magNode);
    if (slideNode) slide.add(slideNode);
    root.add(cloned);
    display = attachAmmoDisplay(w, root, bind.displayPos, bind.displayRot, bind.displaySize[0], bind.displaySize[1], bind.displayAccent);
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

  const left = w.joint(root, ...bind.leftGrip);
  const right = w.joint(root, ...bind.rightGrip);
  left.rotation.set(...bind.leftRot);
  right.rotation.set(...bind.rightRot);
  const hGlb = handsGlb(id);
  const skinned = Boolean(hGlb?.scene.getObjectByName("Armature_L") && hGlb.scene.getObjectByName("Armature_R"));
  if (hGlb && skinned) {
    attachSkinnedHands(hGlb, left, right, id);
  } else if (hGlb) {
    const clonedHands = cloneStaticGlb(hGlb, { castShadow: false, receiveShadow: true, envMapIntensity: 0.42 });
    tuneHierarchy(clonedHands);
    const foundL = clonedHands.getObjectByName("Hand_L");
    const foundR = clonedHands.getObjectByName("Hand_R");
    if (foundL) {
      foundL.scale.setScalar(1.18);
      left.add(foundL);
    } else left.add(leftHand(w));
    if (foundR) {
      foundR.scale.setScalar(1.22);
      right.add(foundR);
    } else right.add(rightHand(w));
  } else {
    const lh = leftHand(w);
    const rh = rightHand(w);
    lh.scale.setScalar(1.18);
    rh.scale.setScalar(1.22);
    left.add(lh);
    right.add(rh);
  }

  const joints: Rig["joints"] = { muzzle, mag, slide, ads, left };
  if (display) joints.display = display;
  return { root, joints, skin: [], eyes: [] };
}
