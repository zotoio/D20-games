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

interface PalmAxes {
  finger: THREE.Vector3;
  palm: THREE.Vector3;
  across: THREE.Vector3;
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
    hip: { Index: [62, 76, 46], Middle: [74, 88, 56], Ring: [78, 92, 58], Little: [72, 86, 54], Thumb: [52, 64, 40] },
    ads: { Index: [64, 78, 48], Middle: [76, 90, 58], Ring: [80, 94, 60], Little: [74, 88, 56], Thumb: [54, 66, 42] },
    reload: { Index: [48, 60, 36], Middle: [58, 70, 42], Ring: [60, 72, 44], Little: [54, 66, 40], Thumb: [36, 46, 28] },
  },
  R: {
    hip: { Index: [6, 8, 4], Middle: [72, 86, 54], Ring: [78, 92, 58], Little: [74, 88, 54], Thumb: [46, 58, 34] },
    ads: { Index: [8, 10, 5], Middle: [74, 88, 56], Ring: [80, 94, 60], Little: [76, 90, 56], Thumb: [48, 60, 36] },
    reload: { Index: [6, 8, 4], Middle: [70, 84, 52], Ring: [76, 90, 56], Little: [72, 86, 52], Thumb: [42, 54, 30] },
  },
};

const SCATTER: WeaponPoses = {
  L: RIFLE.L,
  R: RIFLE.R,
};

const RAIL: WeaponPoses = {
  L: RIFLE.L,
  R: RIFLE.R,
};

const ARC: WeaponPoses = {
  L: {
    hip: { Index: [64, 78, 48], Middle: [76, 90, 58], Ring: [80, 94, 60], Little: [74, 88, 56], Thumb: [54, 68, 42] },
    ads: { Index: [66, 80, 50], Middle: [78, 92, 60], Ring: [82, 96, 62], Little: [76, 90, 58], Thumb: [56, 70, 44] },
    reload: { Index: [42, 52, 30], Middle: [50, 62, 36], Ring: [52, 64, 38], Little: [46, 58, 34], Thumb: [28, 38, 20] },
  },
  R: RIFLE.R,
};

const POSES: Record<WeaponId, WeaponPoses> = {
  rifle: RIFLE,
  scatter: SCATTER,
  rail: RAIL,
  arc: ARC,
};

const ARM_SCALE = 1.72;
const SHOULDER: Record<"L" | "R", THREE.Vector3> = {
  L: new THREE.Vector3(-0.28, -0.46, -0.06),
  R: new THREE.Vector3(0.34, -0.46, -0.06),
};
const POLE: Record<"L" | "R", THREE.Vector3> = {
  L: new THREE.Vector3(-0.34, -0.52, -0.16),
  R: new THREE.Vector3(0.46, -0.54, -0.12),
};

const restQuat = new WeakMap<THREE.Bone, THREE.Quaternion>();
const scratch = {
  a: new THREE.Vector3(),
  b: new THREE.Vector3(),
  c: new THREE.Vector3(),
  d: new THREE.Vector3(),
  e: new THREE.Vector3(),
  q: new THREE.Quaternion(),
  q2: new THREE.Quaternion(),
  m: new THREE.Matrix4(),
};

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
      obj.userData.restP = obj.position.clone();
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

function magGrabAmount(reload: number): number {
  const r = THREE.MathUtils.clamp(reload, 0, 1);
  if (r <= 0) return 0;
  if (r < 0.16) return r / 0.16;
  if (r < 0.74) return 1;
  if (r < 0.92) return 1 - (r - 0.74) / 0.18;
  return 0;
}

function worldPos(obj: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
  return obj.getWorldPosition(out);
}

function capturePalmAxes(arm: THREE.Object3D, side: "L" | "R"): PalmAxes {
  const wrist = boneOf(arm, `Wrist_${side}`) ?? arm;
  const index = boneOf(arm, `Index_Proximal_${side}`);
  const little = boneOf(arm, `Little_Proximal_${side}`);
  const thumb = boneOf(arm, `Thumb_Metacarpal_${side}`);
  const palm = boneOf(arm, `Palm_${side}`);
  const wristW = worldPos(wrist, new THREE.Vector3());
  const finger = new THREE.Vector3();
  if (index) finger.copy(worldPos(index, scratch.a)).sub(wristW);
  else finger.set(0, 1, 0);
  finger.normalize();
  const across = new THREE.Vector3();
  if (index && little) across.copy(worldPos(little, scratch.b)).sub(worldPos(index, scratch.a));
  else across.set(side === "L" ? 1 : -1, 0, 0);
  across.normalize();
  const palmN = new THREE.Vector3().crossVectors(finger, across).normalize();
  if (thumb && palm) {
    const toThumb = worldPos(thumb, scratch.c).sub(worldPos(palm, scratch.d));
    if (toThumb.dot(palmN) > 0) palmN.negate();
  }
  across.crossVectors(palmN, finger).normalize();
  const inv = wrist.getWorldQuaternion(new THREE.Quaternion()).invert();
  return {
    finger: finger.applyQuaternion(inv),
    palm: palmN.applyQuaternion(inv),
    across: across.applyQuaternion(inv),
  };
}

function socketBasis(socket: THREE.Object3D, outFinger: THREE.Vector3, outPalm: THREE.Vector3): void {
  const finger = (socket.userData.fingerDir as THREE.Vector3 | undefined) ?? scratch.a.set(0, 0, -1);
  const palm = (socket.userData.palmNormal as THREE.Vector3 | undefined) ?? scratch.b.set(0, 1, 0);
  outFinger.copy(finger).transformDirection(socket.matrixWorld).normalize();
  outPalm.copy(palm).transformDirection(socket.matrixWorld).normalize();
}

function setBoneWorldQuaternion(bone: THREE.Bone, worldQ: THREE.Quaternion): void {
  const parent = bone.parent;
  if (!parent) {
    bone.quaternion.copy(worldQ);
    return;
  }
  parent.getWorldQuaternion(scratch.q2);
  bone.quaternion.copy(scratch.q2.invert()).multiply(worldQ);
}

function solveTwoBoneIk(
  upper: THREE.Bone,
  fore: THREE.Bone,
  wrist: THREE.Bone,
  target: THREE.Vector3,
  pole: THREE.Vector3,
): void {
  const shoulder = worldPos(upper, scratch.a);
  const elbow = worldPos(fore, scratch.b);
  const hand = worldPos(wrist, scratch.c);
  const lenUpper = Math.max(0.04, shoulder.distanceTo(elbow));
  const lenFore = Math.max(0.04, elbow.distanceTo(hand));
  const toTarget = scratch.d.copy(target).sub(shoulder);
  let dist = toTarget.length();
  const maxReach = (lenUpper + lenFore) * 0.995;
  const minReach = Math.abs(lenUpper - lenFore) + 0.01;
  dist = THREE.MathUtils.clamp(dist, minReach, maxReach);
  toTarget.normalize();
  const clampedTarget = scratch.e.copy(shoulder).addScaledVector(toTarget, dist);

  const poleDir = pole.clone().sub(shoulder);
  poleDir.addScaledVector(toTarget, -poleDir.dot(toTarget));
  if (poleDir.lengthSq() < 1e-8) poleDir.set(0, -1, 0);
  poleDir.normalize();

  const cosShoulder = THREE.MathUtils.clamp(
    (lenUpper * lenUpper + dist * dist - lenFore * lenFore) / (2 * lenUpper * dist),
    -1,
    1,
  );
  const sinShoulder = Math.sqrt(Math.max(0, 1 - cosShoulder * cosShoulder));
  const elbowTarget = shoulder
    .clone()
    .addScaledVector(toTarget, cosShoulder * lenUpper)
    .addScaledVector(poleDir, sinShoulder * lenUpper);

  const upperDir = elbowTarget.clone().sub(shoulder).normalize();
  const currentUpper = elbow.clone().sub(shoulder).normalize();
  const upperWorld = upper.getWorldQuaternion(new THREE.Quaternion());
  upperWorld.premultiply(new THREE.Quaternion().setFromUnitVectors(currentUpper, upperDir));
  setBoneWorldQuaternion(upper, upperWorld);
  upper.updateWorldMatrix(true, true);

  const elbowNow = worldPos(fore, scratch.b);
  const handNow = worldPos(wrist, scratch.c);
  const currentFore = handNow.clone().sub(elbowNow).normalize();
  const desiredFore = clampedTarget.clone().sub(elbowNow).normalize();
  const foreWorld = fore.getWorldQuaternion(new THREE.Quaternion());
  foreWorld.premultiply(new THREE.Quaternion().setFromUnitVectors(currentFore, desiredFore));
  setBoneWorldQuaternion(fore, foreWorld);
  fore.updateWorldMatrix(true, true);
}

function orientWristToSocket(wrist: THREE.Bone, axes: PalmAxes, socket: THREE.Object3D, _arm: THREE.Object3D): void {
  // Rest palm axes are stored in wrist-local space. Map that basis onto the
  // socket's world finger/palm so the glove wraps the grip instead of inheriting
  // the old bind-pose armature rotation.
  const desiredFinger = new THREE.Vector3();
  const desiredPalm = new THREE.Vector3();
  socketBasis(socket, desiredFinger, desiredPalm);
  // Right-handed basis: X = finger × palm, Y = finger, Z = palm.
  const desiredAcross = new THREE.Vector3().crossVectors(desiredFinger, desiredPalm).normalize();
  desiredPalm.crossVectors(desiredAcross, desiredFinger).normalize();

  const restFinger = axes.finger.clone().normalize();
  const restPalm = axes.palm.clone().normalize();
  const restAcross = new THREE.Vector3().crossVectors(restFinger, restPalm).normalize();
  restPalm.crossVectors(restAcross, restFinger).normalize();

  const restM = new THREE.Matrix4().makeBasis(restAcross, restFinger, restPalm);
  const destM = new THREE.Matrix4().makeBasis(desiredAcross, desiredFinger, desiredPalm);
  const restQ = new THREE.Quaternion().setFromRotationMatrix(restM);
  const destQ = new THREE.Quaternion().setFromRotationMatrix(destM);
  const worldQ = destQ.multiply(restQ.invert());
  setBoneWorldQuaternion(wrist, worldQ);
}

function plantShoulder(arm: THREE.Object3D, _root: THREE.Object3D, side: "L" | "R"): void {
  const upper = boneOf(arm, `UpperArm_${side}`);
  if (!upper) return;
  // View camera sits at the origin, so these shoulder points stay beside the lens
  // even when the weapon is pulled back for hip-fire framing.
  const world = SHOULDER[side].clone();
  const parent = upper.parent;
  if (!parent) {
    upper.position.copy(world);
    return;
  }
  parent.updateWorldMatrix(true, false);
  upper.position.copy(parent.worldToLocal(world.clone()));
}

function solveArmIk(root: THREE.Object3D, arm: THREE.Object3D, socket: THREE.Object3D, side: "L" | "R"): void {
  const upper = boneOf(arm, `UpperArm_${side}`);
  const fore = boneOf(arm, `ForeArm_${side}`);
  const wrist = boneOf(arm, `Wrist_${side}`);
  const palm = boneOf(arm, `Palm_${side}`);
  if (!upper || !fore || !wrist || !palm) return;
  const wristRest = wrist.userData.restP as THREE.Vector3 | undefined;
  if (wristRest) wrist.position.copy(wristRest);
  plantShoulder(arm, root, side);
  arm.updateWorldMatrix(true, true);
  const socketW = worldPos(socket, new THREE.Vector3());
  const pole = POLE[side].clone();
  const axes = (arm.userData.palmAxes as PalmAxes | undefined) ?? capturePalmAxes(arm, side);
  arm.userData.palmAxes = axes;
  // Drive the wrist so the palm, not the wrist bone, lands on the grip socket.
  // Translating the wrist off its bind length warps the skinned glove.
  for (let i = 0; i < 8; i++) {
    const palmW = worldPos(palm, scratch.a);
    const wristW = worldPos(wrist, scratch.b);
    const wristTarget = socketW.clone().sub(palmW).add(wristW);
    solveTwoBoneIk(upper, fore, wrist, wristTarget, pole);
    orientWristToSocket(wrist, axes, socket, arm);
    wrist.updateWorldMatrix(true, true);
  }
}

function forceOpaque(m: THREE.MeshStandardMaterial): void {
  m.transparent = false;
  m.opacity = 1;
  m.depthWrite = true;
  m.depthTest = true;
  m.alphaTest = 0;
  m.side = THREE.FrontSide;
  m.blending = THREE.NormalBlending;
  m.premultipliedAlpha = false;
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
      forceOpaque(m);
      m.envMapIntensity = 0.22;
      m.metalness = Math.min(m.metalness, 0.04);
      m.color.setHex(0xffffff);
      m.polygonOffset = true;
      m.polygonOffsetFactor = obj.name.startsWith("Cuff_") || obj.name.startsWith("WristCap_") ? -1 : 0;
      m.polygonOffsetUnits = obj.name.startsWith("Cuff_") || obj.name.startsWith("WristCap_") ? -1 : 0;
      if (m.name.includes("GloveLeather")) {
        m.color.setHex(0xcbbba8);
        m.roughness = 0.74;
        m.normalScale.set(1.35, 1.35);
      } else if (m.name.includes("GloveFabric")) {
        m.color.setHex(0xb7c0a8);
        m.roughness = 0.86;
        m.normalScale.set(1.28, 1.28);
      } else if (m.name.includes("GloveCarbon")) {
        m.color.setHex(0x8d959c);
        m.roughness = 0.58;
        m.metalness = 0.08;
        m.normalScale.set(1.15, 1.15);
      } else if (m.name.includes("SleeveCordura")) {
        m.color.setHex(0xb4bca6);
        m.roughness = 0.90;
        m.normalScale.set(1.12, 1.12);
      }
      return m;
    });
    obj.material = Array.isArray(obj.material) ? tuned : tuned[0]!;
  });
}

function socketOf(root: THREE.Object3D, name: string): THREE.Object3D | null {
  return root.getObjectByName(name) ?? null;
}

/** Drive hip / ADS / reload finger curls and IK-seat both palms on the grip sockets. */
export function poseSkinnedHands(root: THREE.Object3D, id: WeaponId, aim: number, reload: number): void {
  const poses = POSES[id];
  const adsT = THREE.MathUtils.clamp(aim, 0, 1);
  const relT = THREE.MathUtils.clamp(reload, 0, 1);
  const grab = magGrabAmount(relT);
  for (const side of ["L", "R"] as const) {
    const hip = lerpPose(poses[side].hip, poses[side].ads, adsT);
    const pose = lerpPose(hip, poses[side].reload, side === "L" ? grab : relT * 0.35);
    applyHandPose(root, side, pose);
  }

  const gripL = socketOf(root, "GripSocket_L");
  const gripR = socketOf(root, "GripSocket_R");
  const mag = socketOf(root, "MagSocket");
  const armL = root.getObjectByName("Armature_L");
  const armR = root.getObjectByName("Armature_R");
  if (armL && gripL) {
    const target = gripL;
    if (mag && grab > 0.001) {
      let blended = root.userData.magBlend as THREE.Object3D | undefined;
      if (!blended) {
        blended = new THREE.Object3D();
        blended.name = "MagBlendSocket";
        root.add(blended);
        root.userData.magBlend = blended;
      }
      blended.position.lerpVectors(gripL.position, mag.position, grab);
      blended.quaternion.slerpQuaternions(gripL.quaternion, mag.quaternion, grab);
      blended.userData.fingerDir = mag.userData.fingerDir ?? gripL.userData.fingerDir;
      blended.userData.palmNormal = mag.userData.palmNormal ?? gripL.userData.palmNormal;
      blended.updateWorldMatrix(true, false);
      solveArmIk(root, armL, blended, "L");
    } else {
      solveArmIk(root, armL, target, "L");
    }
  }
  if (armR && gripR) solveArmIk(root, armR, gripR, "R");
}

function attachArm(arm: THREE.Object3D, root: THREE.Object3D, side: "L" | "R"): void {
  root.add(arm);
  arm.position.set(0, 0, 0);
  arm.quaternion.identity();
  arm.scale.setScalar(ARM_SCALE);
  arm.updateWorldMatrix(true, true);
  const wrist = boneOf(arm, `Wrist_${side}`);
  if (wrist) {
    const armQ = arm.getWorldQuaternion(new THREE.Quaternion());
    const wristQ = wrist.getWorldQuaternion(new THREE.Quaternion());
    arm.userData.wristRestRel = armQ.invert().multiply(wristQ);
  }
  arm.userData.palmAxes = capturePalmAxes(arm, side);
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
  const host = left.parent ?? cloned.root;
  const armL = cloned.root.getObjectByName("Armature_L");
  const armR = cloned.root.getObjectByName("Armature_R");
  if (armL) attachArm(armL, host, "L");
  if (armR) attachArm(armR, host, "R");
  poseSkinnedHands(host, id, 0, 0);
  left.userData.skinnedRoot = host;
  right.userData.skinnedRoot = host;
  return host;
}

export function isSkinnedHands(root: THREE.Object3D): boolean {
  return Boolean(root.getObjectByName("Armature_L") && root.getObjectByName("Armature_R"));
}
