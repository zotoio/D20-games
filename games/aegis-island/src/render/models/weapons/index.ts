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
  magGrip: readonly [number, number, number];
  boltGrip: readonly [number, number, number];
  trigger: readonly [number, number, number];
  leftPalm: readonly [number, number, number];
  leftFinger: readonly [number, number, number];
  rightPalm: readonly [number, number, number];
  rightFinger: readonly [number, number, number];
  magPalm: readonly [number, number, number];
  magFinger: readonly [number, number, number];
  boltPalm: readonly [number, number, number];
  boltFinger: readonly [number, number, number];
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
    leftGrip: [-0.026, -0.042, -0.210],
    rightGrip: [0.018, -0.086, 0.054],
    magGrip: [-0.012, -0.130, -0.138],
    boltGrip: [-0.030, 0.024, 0.150],
    trigger: [0.0, -0.050, 0.020],
    leftPalm: [0.86, 0.34, 0.18],
    leftFinger: [0.10, -0.22, -0.97],
    rightPalm: [-0.90, 0.02, 0.42],
    rightFinger: [-0.22, -0.08, -0.97],
    magPalm: [0.92, 0.08, 0.38],
    magFinger: [0.15, -0.35, -0.92],
    boltPalm: [0.90, 0.06, 0.42],
    boltFinger: [0.10, 0.16, 0.98],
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
    leftGrip: [-0.024, -0.042, -0.220],
    rightGrip: [0.018, -0.084, 0.072],
    magGrip: [-0.012, -0.115, -0.122],
    boltGrip: [-0.034, 0.014, 0.166],
    trigger: [0.0, -0.048, 0.024],
    leftPalm: [0.86, 0.34, 0.18],
    leftFinger: [0.10, -0.22, -0.97],
    rightPalm: [-0.90, 0.02, 0.42],
    rightFinger: [-0.22, -0.08, -0.97],
    magPalm: [0.94, 0.06, 0.32],
    magFinger: [0.08, -0.96, 0.22],
    boltPalm: [0.90, 0.06, 0.42],
    boltFinger: [0.10, 0.16, 0.98],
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
    leftGrip: [-0.026, -0.040, -0.200],
    rightGrip: [0.020, -0.092, 0.108],
    magGrip: [-0.012, -0.120, 0.111],
    boltGrip: [-0.036, 0.018, 0.334],
    trigger: [0.0, -0.050, 0.018],
    leftPalm: [0.86, 0.34, 0.18],
    leftFinger: [0.10, -0.22, -0.97],
    rightPalm: [-0.90, 0.02, 0.42],
    rightFinger: [-0.22, -0.08, -0.97],
    magPalm: [0.94, 0.06, 0.32],
    magFinger: [0.08, -0.96, 0.22],
    boltPalm: [0.90, 0.06, 0.42],
    boltFinger: [0.10, 0.16, 0.98],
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
    leftGrip: [-0.024, -0.048, -0.180],
    rightGrip: [0.018, -0.086, 0.058],
    magGrip: [-0.012, -0.110, -0.146],
    boltGrip: [-0.032, 0.014, 0.114],
    trigger: [0.0, -0.050, 0.022],
    leftPalm: [-0.92, 0.12, 0.28],
    leftFinger: [0.08, -0.18, -0.98],
    rightPalm: [-0.90, 0.02, 0.42],
    rightFinger: [-0.22, -0.08, -0.97],
    magPalm: [0.94, 0.06, 0.32],
    magFinger: [0.08, -0.96, 0.22],
    boltPalm: [0.90, 0.06, 0.42],
    boltFinger: [0.10, 0.16, 0.98],
    leftRot: [1.57, -0.18, -0.55],
    rightRot: [-0.3, 1.57, 0],
  },
};

function markSocket(
  joint: THREE.Object3D,
  name: string,
  palm: readonly [number, number, number],
  finger: readonly [number, number, number],
): void {
  joint.name = name;
  joint.userData.palmNormal = new THREE.Vector3(...palm).normalize();
  joint.userData.fingerDir = new THREE.Vector3(...finger).normalize();
}

function tuneMaterial(m: THREE.Material): void {
  if (!(m instanceof THREE.MeshStandardMaterial)) return;
  const n = m.name;
  // ORM roughness sits near 0.34, so a 0.62 scalar still multiplies down to chrome.
  // Drive satin polymer / anodised metal from the scalar and keep emissive accents small.
  if (!/Glass|Glow|LED/i.test(n)) {
    m.roughnessMap = null;
    m.metalnessMap = null;
    // Stock cuts and Comfy shells are not always closed; keep the rear solid.
    m.side = THREE.DoubleSide;
  }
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
    m.color.setHex(0x8b949c);
    m.metalness = 0.42;
    m.roughness = 0.52;
    m.normalScale.set(0.38, 0.38);
    m.envMapIntensity = 0.48;
  } else if (n.includes("EdgeHighlight")) {
    m.color.setHex(0x9aa3ab);
    m.metalness = 0.38;
    m.roughness = 0.50;
    m.normalScale.set(0.28, 0.28);
    m.envMapIntensity = 0.46;
  } else if (n.includes("Gunmetal")) {
    // Satin painted polymer / anodised metal. Keep the stencil albedo, kill the mirror.
    m.color.setHex(0xffffff);
    m.metalness = 0.24;
    m.roughness = 0.64;
    m.normalScale.set(0.58, 0.58);
    m.envMapIntensity = 0.28;
  } else if (n.includes("GunDark")) {
    m.color.setHex(0x2a3138);
    m.metalness = 0.18;
    m.roughness = 0.66;
    m.normalScale.set(0.38, 0.38);
    m.envMapIntensity = 0.30;
  } else if (n.includes("Copper")) {
    m.color.setHex(0xb86a38);
    m.metalness = 0.46;
    m.roughness = 0.54;
    m.envMapIntensity = 0.42;
  } else if (n.includes("Brass")) {
    m.color.setHex(0xc4a04a);
    m.metalness = 0.44;
    m.roughness = 0.52;
    m.envMapIntensity = 0.40;
  } else if (n.includes("CrimsonShell")) {
    m.color.setHex(0xb82c1c);
    m.metalness = 0.05;
    m.roughness = 0.48;
    m.envMapIntensity = 0.42;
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
    m.metalness = 0.18;
    m.roughness = 0.56;
    m.normalScale.set(0.84, 0.84);
    m.envMapIntensity = 0.40;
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
    m.metalness = 0.36;
    m.roughness = 0.52;
    m.envMapIntensity = 0.32;
  }
}

/** Lift the charcoal Aegis gloves so knuckles and the firing wrap read against the receiver. */
function liftAegisGloves(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const raw of mats) {
      if (!(raw instanceof THREE.MeshStandardMaterial)) continue;
      const n = `${obj.name} ${raw.name}`;
      if (!/Glove|Sleeve|Hand_|Cuff_|Wrist/i.test(n)) continue;
      raw.color.multiplyScalar(2.55);
      raw.roughness = Math.max(raw.roughness, 0.78);
      raw.envMapIntensity = 0.42;
    }
  });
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
  root.name = `weapon-${id}`;
  const muzzle = w.joint(root, ...def.muzzle);
  muzzle.name = "Muzzle";
  const mag = w.joint(root, 0, 0, 0);
  const slide = w.joint(root, 0, 0, 0);
  const ads = w.joint(root, ...def.sight);
  let display: THREE.Object3D | null = null;

  const glb = weaponGlb(id);
  if (glb) {
    const cloned = cloneStaticGlb(glb, { castShadow: false, receiveShadow: true, envMapIntensity: 0.82 });
    // The exported GLB carries sockets for authoring. Runtime grip joints below
    // own the GripSocket_* names, so rename the asset copies before lookup.
    for (const socketName of ["GripSocket_L", "GripSocket_R", "MagSocket", "MuzzleSocket", "SightSocket"]) {
      const assetSocket = cloned.getObjectByName(socketName);
      if (assetSocket) assetSocket.name = `Asset_${socketName}`;
    }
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
  const magGrip = w.joint(root, ...bind.magGrip);
  const boltGrip = w.joint(slide, ...bind.boltGrip);
  const trigger = w.joint(root, ...bind.trigger);
  trigger.name = "TriggerSocket";
  markSocket(left, "GripSocket_L", bind.leftPalm, bind.leftFinger);
  markSocket(right, "GripSocket_R", bind.rightPalm, bind.rightFinger);
  markSocket(magGrip, "MagSocket", bind.magPalm, bind.magFinger);
  markSocket(boltGrip, "BoltSocket", bind.boltPalm, bind.boltFinger);
  // Palm/finger axes are authored in weapon space, so the sockets stay unrotated
  // and the wrist IK maps the rest glove basis onto those axes.
  left.rotation.set(0, 0, 0);
  right.rotation.set(0, 0, 0);
  magGrip.rotation.set(0, 0, 0);
  boltGrip.rotation.set(0, 0, 0);
  left.userData.useSocketRotation = false;
  right.userData.useSocketRotation = false;
  magGrip.userData.useSocketRotation = false;
  boltGrip.userData.useSocketRotation = false;
  const hGlb = handsGlb(id);
  const skinned = Boolean(hGlb?.scene.getObjectByName("Armature_L") && hGlb.scene.getObjectByName("Armature_R"));
  if (hGlb && skinned) {
    attachSkinnedHands(hGlb, left, right, id, "aegis", 0.94);
    liftAegisGloves(root);
  } else {
    left.add(leftHand(w));
    right.add(rightHand(w));
  }

  const joints: Rig["joints"] = { muzzle, mag, slide, ads, left, right, magGrip, boltGrip };
  if (display) joints.display = display;
  return { root, joints, skin: [], eyes: [] };
}
