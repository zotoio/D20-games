import * as THREE from "three";
import { cloneSkinnedGlb } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { WeaponId } from "../../../content/weapons.ts";

type FingerCurl = readonly [number, number, number];
type ThumbCurl = readonly [number, number, number];

interface HandPose {
  Index: FingerCurl;
  Middle: FingerCurl;
  Ring: FingerCurl;
  Little: FingerCurl;
  Thumb: ThumbCurl;
}

interface WeaponPoses {
  L: { hip: HandPose; ads: HandPose; reload: HandPose };
  R: { hip: HandPose; ads: HandPose; reload: HandPose };
}

/**
 * After the Blender glTF export the left chain still flexes on −X, but the
 * mirrored right chain flexes on +Z. Thumb opposition uses the palm-closing axis.
 */
const FINGER_AXIS: Record<"L" | "R", "x" | "z"> = { L: "x", R: "z" };
const FLEX: Record<"L" | "R", number> = { L: -1, R: 1 };
const THUMB_META_AXIS: Record<"L" | "R", "x" | "z"> = { L: "z", R: "x" };
const THUMB_FLEX_AXIS: Record<"L" | "R", "x" | "z"> = { L: "x", R: "x" };
const THUMB_FLEX: Record<"L" | "R", number> = { L: -1, R: -1 };

const RIFLE: WeaponPoses = {
  L: {
    hip: { Index: [56, 68, 40], Middle: [62, 74, 44], Ring: [64, 76, 46], Little: [58, 70, 42], Thumb: [48, 62, 36] },
    ads: { Index: [60, 72, 42], Middle: [66, 78, 46], Ring: [68, 80, 48], Little: [62, 74, 44], Thumb: [50, 64, 38] },
    reload: { Index: [22, 28, 16], Middle: [26, 32, 18], Ring: [28, 34, 18], Little: [24, 30, 16], Thumb: [10, 16, 10] },
  },
  R: {
    hip: { Index: [38, 50, 26], Middle: [64, 76, 46], Ring: [68, 80, 48], Little: [62, 74, 44], Thumb: [44, 58, 34] },
    ads: { Index: [40, 52, 28], Middle: [68, 80, 48], Ring: [72, 84, 50], Little: [66, 78, 46], Thumb: [46, 60, 36] },
    reload: { Index: [28, 42, 22], Middle: [54, 66, 38], Ring: [58, 70, 40], Little: [52, 64, 36], Thumb: [26, 40, 22] },
  },
};

const SCATTER: WeaponPoses = {
  L: {
    hip: { Index: [60, 72, 44], Middle: [66, 78, 48], Ring: [68, 80, 50], Little: [62, 74, 46], Thumb: [50, 64, 38] },
    ads: { Index: [64, 76, 46], Middle: [70, 82, 50], Ring: [72, 84, 52], Little: [66, 78, 48], Thumb: [52, 66, 40] },
    reload: { Index: [28, 34, 18], Middle: [32, 38, 20], Ring: [34, 40, 22], Little: [30, 36, 18], Thumb: [12, 18, 12] },
  },
  R: RIFLE.R,
};

const RAIL: WeaponPoses = {
  L: {
    hip: { Index: [58, 70, 42], Middle: [64, 76, 46], Ring: [66, 78, 48], Little: [60, 72, 44], Thumb: [48, 62, 36] },
    ads: { Index: [62, 74, 44], Middle: [68, 80, 48], Ring: [70, 82, 50], Little: [64, 76, 46], Thumb: [50, 64, 38] },
    reload: { Index: [28, 34, 18], Middle: [32, 38, 20], Ring: [34, 40, 22], Little: [30, 36, 18], Thumb: [12, 18, 12] },
  },
  R: RIFLE.R,
};

const ARC: WeaponPoses = {
  L: {
    hip: { Index: [62, 74, 46], Middle: [68, 80, 50], Ring: [70, 82, 52], Little: [64, 76, 48], Thumb: [52, 66, 40] },
    ads: { Index: [66, 78, 48], Middle: [72, 84, 52], Ring: [74, 86, 54], Little: [68, 80, 50], Thumb: [54, 68, 42] },
    reload: { Index: [30, 36, 20], Middle: [34, 40, 22], Ring: [36, 42, 24], Little: [32, 38, 20], Thumb: [14, 20, 12] },
  },
  R: RIFLE.R,
};

const POSES: Record<WeaponId, WeaponPoses> = {
  rifle: RIFLE,
  scatter: SCATTER,
  rail: RAIL,
  arc: ARC,
};

const ARM_SCALE = 1.48;

const restQuat = new WeakMap<THREE.Bone, THREE.Quaternion>();

function boneOf(root: THREE.Object3D, name: string): THREE.Bone | null {
  const found = root.getObjectByName(name);
  return found instanceof THREE.Bone ? found : null;
}

function restOf(bone: THREE.Bone): THREE.Quaternion {
  let q = restQuat.get(bone);
  if (!q) {
    q = bone.quaternion.clone();
    restQuat.set(bone, q);
  }
  return q;
}

function captureRest(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Bone) {
      restOf(obj);
      obj.userData.restQ = obj.quaternion.clone();
    }
  });
}

function applyCurl(bone: THREE.Bone | null, axis: "x" | "z", degrees: number, sign: number): void {
  if (!bone) return;
  const rest = restOf(bone);
  const delta = new THREE.Quaternion();
  const rad = THREE.MathUtils.degToRad(degrees) * sign;
  if (axis === "x") delta.setFromAxisAngle(new THREE.Vector3(1, 0, 0), rad);
  else delta.setFromAxisAngle(new THREE.Vector3(0, 0, 1), rad);
  bone.quaternion.copy(rest).multiply(delta);
}

function lerpPose(a: HandPose, b: HandPose, t: number): HandPose {
  const mix = (x: readonly number[], y: readonly number[]) =>
    x.map((v, i) => v + (y[i]! - v) * t) as unknown as FingerCurl;
  return {
    Index: mix(a.Index, b.Index),
    Middle: mix(a.Middle, b.Middle),
    Ring: mix(a.Ring, b.Ring),
    Little: mix(a.Little, b.Little),
    Thumb: mix(a.Thumb, b.Thumb) as ThumbCurl,
  };
}

function applyHandPose(root: THREE.Object3D, side: "L" | "R", pose: HandPose): void {
  const sign = FLEX[side];
  const axis = FINGER_AXIS[side];
  for (const finger of ["Index", "Middle", "Ring", "Little"] as const) {
    const [prox, inter, dist] = pose[finger];
    applyCurl(boneOf(root, `${finger}_Proximal_${side}`), axis, prox, sign);
    applyCurl(boneOf(root, `${finger}_Intermediate_${side}`), axis, inter, sign);
    applyCurl(boneOf(root, `${finger}_Distal_${side}`), axis, dist, sign);
  }
  const [meta, prox, dist] = pose.Thumb;
  applyCurl(boneOf(root, `Thumb_Metacarpal_${side}`), THUMB_META_AXIS[side], meta, THUMB_FLEX[side]);
  applyCurl(boneOf(root, `Thumb_Proximal_${side}`), THUMB_FLEX_AXIS[side], prox, THUMB_FLEX[side]);
  applyCurl(boneOf(root, `Thumb_Distal_${side}`), THUMB_FLEX_AXIS[side], dist, THUMB_FLEX[side]);
}

function seatArm(arm: THREE.Object3D, joint: THREE.Object3D, palmName: string): void {
  joint.add(arm);
  arm.position.set(0, 0, 0);
  arm.quaternion.identity();
  arm.scale.setScalar(ARM_SCALE);
  joint.updateWorldMatrix(true, true);
  const palm = arm.getObjectByName(palmName);
  if (!palm) return;
  const world = new THREE.Vector3();
  palm.getWorldPosition(world);
  joint.worldToLocal(world);
  arm.position.sub(world);
}

function tuneGloveMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = true;
    obj.frustumCulled = false;
    const src = Array.isArray(obj.material) ? obj.material : [obj.material];
    const tuned = src.map((raw) => {
      if (!(raw instanceof THREE.MeshStandardMaterial)) return raw;
      const m = raw.clone();
      m.envMapIntensity = 0.42;
      m.roughness = Math.max(m.roughness, 0.62);
      m.metalness = Math.min(m.metalness, 0.06);
      m.color.setHex(0xffffff);
      if (m.name.includes("GloveLeather")) {
        m.color.setHex(0xd8cfc4);
        m.roughness = 0.78;
        m.normalScale.set(1.15, 1.15);
      } else if (m.name.includes("GloveFabric")) {
        m.color.setHex(0xc5cbb8);
        m.roughness = 0.88;
        m.normalScale.set(1.05, 1.05);
      } else if (m.name.includes("GloveCarbon")) {
        m.color.setHex(0xb7bec4);
        m.roughness = 0.52;
        m.metalness = 0.10;
        m.normalScale.set(1.05, 1.05);
      } else if (m.name.includes("SleeveCordura")) {
        m.color.setHex(0xc2c8b4);
        m.roughness = 0.90;
        m.normalScale.set(0.95, 0.95);
      }
      return m;
    });
    obj.material = Array.isArray(obj.material) ? tuned : tuned[0]!;
  });
}

/** Drive hip / ADS / reload finger curls on the skinned CC0 arms. */
export function poseSkinnedHands(root: THREE.Object3D, id: WeaponId, aim: number, reload: number): void {
  const poses = POSES[id];
  const adsT = THREE.MathUtils.clamp(aim, 0, 1);
  const relT = THREE.MathUtils.clamp(reload, 0, 1);
  for (const side of ["L", "R"] as const) {
    const hip = lerpPose(poses[side].hip, poses[side].ads, adsT);
    const pose = lerpPose(hip, poses[side].reload, relT);
    applyHandPose(root, side, pose);
  }
}

export function attachSkinnedHands(
  gltf: GLTF,
  left: THREE.Object3D,
  right: THREE.Object3D,
  id: WeaponId,
): THREE.Object3D {
  const cloned = cloneSkinnedGlb(gltf);
  captureRest(cloned.root);
  tuneGloveMaterials(cloned.root);
  const armL = cloned.root.getObjectByName("Armature_L");
  const armR = cloned.root.getObjectByName("Armature_R");
  if (armL) seatArm(armL, left, "Palm_L");
  if (armR) seatArm(armR, right, "Palm_R");
  const host = left.parent ?? cloned.root;
  poseSkinnedHands(host, id, 0, 0);
  left.userData.skinnedRoot = host;
  right.userData.skinnedRoot = host;
  return host;
}

export function isSkinnedHands(root: THREE.Object3D): boolean {
  return Boolean(root.getObjectByName("Armature_L") && root.getObjectByName("Armature_R"));
}
