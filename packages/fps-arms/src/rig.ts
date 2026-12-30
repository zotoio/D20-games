import * as THREE from "three";
import { cloneSkinnedGlb } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { ARM_SCALE, FINGER_CURL_MAX, THUMB_CURL_MAX, clampCurl } from "./limits.ts";
import { LOOK_LIFT, LOOKS, type ArmsLook } from "./looks.ts";
import type { FingerCurl, HandPose, ThumbCurl } from "./poses.ts";

interface WeaponPoses {
  L: { hip: HandPose; ads: HandPose; reload: HandPose; travel: HandPose; bolt: HandPose };
  R: { hip: HandPose; ads: HandPose; reload: HandPose };
}

export interface ReloadMotion {
  mag: number;
  bolt: number;
  wrap: number;
  drop: number;
  rack: number;
}

interface PalmAxes {
  finger: THREE.Vector3;
  palm: THREE.Vector3;
  across: THREE.Vector3;
}

/**
 * After the Blender glTF export the left chain flexes on +X. The mirrored right
 * chain flexes on −Z: that rotation moves the fingertips toward the palm.
 * Right-hand +X barely closes the wrap, so it cannot seat a pistol grip.
 */
const FINGER_AXIS: Record<"L" | "R", "x" | "z"> = { L: "x", R: "z" };
const FLEX: Record<"L" | "R", number> = { L: 1, R: -1 };
const THUMB_META_AXIS: Record<"L" | "R", "x" | "z"> = { L: "z", R: "x" };
const THUMB_FLEX_AXIS: Record<"L" | "R", "x" | "z"> = { L: "x", R: "x" };
const THUMB_FLEX: Record<"L" | "R", number> = { L: -1, R: -1 };

const RIFLE: WeaponPoses = {
  L: {
    hip: { Index: [62, 74, 46], Middle: [72, 84, 52], Ring: [76, 88, 54], Little: [70, 82, 50], Thumb: [50, 60, 36] },
    ads: { Index: [56, 68, 42], Middle: [66, 78, 50], Ring: [70, 82, 52], Little: [64, 76, 48], Thumb: [46, 56, 34] },
    travel: { Index: [18, 22, 12], Middle: [22, 26, 14], Ring: [24, 28, 16], Little: [20, 24, 14], Thumb: [16, 20, 12] },
    reload: { Index: [52, 64, 38], Middle: [58, 72, 42], Ring: [62, 76, 44], Little: [56, 70, 40], Thumb: [48, 58, 34] },
    bolt: { Index: [22, 14, 8], Middle: [54, 66, 38], Ring: [60, 72, 42], Little: [56, 68, 40], Thumb: [28, 36, 18] },
  },
  R: {
    // Index sits on the trigger; the other three wrap the grip and the thumb crosses over.
    hip: { Index: [16, 20, 10], Middle: [54, 68, 40], Ring: [60, 74, 44], Little: [56, 70, 42], Thumb: [42, 52, 30] },
    ads: { Index: [14, 18, 10], Middle: [50, 64, 38], Ring: [56, 70, 42], Little: [52, 66, 40], Thumb: [40, 50, 28] },
    reload: { Index: [16, 20, 10], Middle: [52, 66, 38], Ring: [58, 72, 42], Little: [54, 68, 40], Thumb: [42, 52, 30] },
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
    hip: { Index: [60, 74, 44], Middle: [72, 86, 54], Ring: [76, 90, 56], Little: [70, 84, 52], Thumb: [50, 64, 38] },
    ads: { Index: [62, 76, 46], Middle: [74, 88, 56], Ring: [78, 92, 58], Little: [72, 86, 54], Thumb: [52, 66, 40] },
    travel: RIFLE.L.travel,
    reload: { Index: [58, 72, 42], Middle: [68, 82, 50], Ring: [72, 86, 52], Little: [66, 80, 48], Thumb: [46, 58, 34] },
    bolt: RIFLE.L.bolt,
  },
  R: RIFLE.R,
};

export type WeaponId = "rifle" | "scatter" | "rail" | "arc";

const POSES: Record<WeaponId, WeaponPoses> = {
  rifle: RIFLE,
  scatter: SCATTER,
  rail: RAIL,
  arc: ARC,
};
const SHOULDER: Record<"L" | "R", THREE.Vector3> = {
  L: new THREE.Vector3(-0.16, -0.36, -0.10),
  R: new THREE.Vector3(0.20, -0.36, -0.10),
};
const SHOULDER_FROM_GRIP: Record<"L" | "R", THREE.Vector3> = {
  L: new THREE.Vector3(-0.11, -0.28, 0.34),
  R: new THREE.Vector3(0.11, -0.28, 0.34),
};
const POLE_FROM_GRIP: Record<"L" | "R", THREE.Vector3> = {
  L: new THREE.Vector3(-0.20, -0.28, 0.18),
  R: new THREE.Vector3(0.18, -0.28, 0.16),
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

function applyCurl(bone: THREE.Bone | null, axis: "x" | "z", degrees: number, sign: number, max: number): void {
  if (!bone) return;
  const rest = restOf(bone);
  const delta = new THREE.Quaternion();
  const rad = THREE.MathUtils.degToRad(clampCurl(degrees, max)) * sign;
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

/** Seat the firing index on the trigger after the palm is locked to the grip. */
function aimIndexAtTrigger(root: THREE.Object3D): void {
  const trigger = root.getObjectByName("TriggerSocket");
  const tip = root.getObjectByName("Index_Tip_R") ?? boneOf(root, "Index_Distal_R");
  if (!trigger || !tip) return;
  const bones = ["Index_Metacarpal_R", "Index_Proximal_R", "Index_Intermediate_R"]
    .map((name) => boneOf(root, name))
    .filter((bone): bone is THREE.Bone => Boolean(bone));
  if (!bones.length) return;
  const target = trigger.getWorldPosition(new THREE.Vector3());
  const tipW = new THREE.Vector3();
  const boneW = new THREE.Vector3();
  const toTip = new THREE.Vector3();
  const toTarget = new THREE.Vector3();
  const step = new THREE.Quaternion();
  const world = new THREE.Quaternion();
  for (let iter = 0; iter < 10; iter++) {
    for (const bone of bones) {
      bone.getWorldPosition(boneW);
      tip.getWorldPosition(tipW);
      toTip.copy(tipW).sub(boneW);
      toTarget.copy(target).sub(boneW);
      if (toTip.lengthSq() < 1e-8 || toTarget.lengthSq() < 1e-8) continue;
      toTip.normalize();
      toTarget.normalize();
      step.setFromUnitVectors(toTip, toTarget);
      const angle = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(step.w), 0, 1));
      const maxStep = bone.name.startsWith("Index_Metacarpal") ? 0.28 : 0.22;
      if (angle > maxStep) {
        const axis = new THREE.Vector3(step.x, step.y, step.z);
        if (axis.lengthSq() < 1e-8) continue;
        step.setFromAxisAngle(axis.normalize(), maxStep);
      }
      bone.getWorldQuaternion(world);
      world.premultiply(step);
      setBoneWorldQuaternion(bone, world);
      bone.updateWorldMatrix(true, true);
    }
  }
}

function applyHandPose(root: THREE.Object3D, side: "L" | "R", pose: HandPose): void {
  const sign = FLEX[side];
  const axis = FINGER_AXIS[side];
  for (const finger of ["Index", "Middle", "Ring", "Little"] as const) {
    const meta = boneOf(root, `${finger}_Metacarpal_${side}`);
    if (meta) meta.quaternion.copy(restOf(meta));
    const [prox, inter, dist] = pose[finger];
    applyCurl(boneOf(root, `${finger}_Proximal_${side}`), axis, prox, sign, FINGER_CURL_MAX.proximal);
    applyCurl(boneOf(root, `${finger}_Intermediate_${side}`), axis, inter, sign, FINGER_CURL_MAX.intermediate);
    applyCurl(boneOf(root, `${finger}_Distal_${side}`), axis, dist, sign, FINGER_CURL_MAX.distal);
  }
  const [meta, prox, dist] = pose.Thumb;
  applyCurl(boneOf(root, `Thumb_Metacarpal_${side}`), THUMB_META_AXIS[side], meta, THUMB_FLEX[side], THUMB_CURL_MAX.metacarpal);
  applyCurl(boneOf(root, `Thumb_Proximal_${side}`), THUMB_FLEX_AXIS[side], prox, THUMB_FLEX[side], THUMB_CURL_MAX.proximal);
  applyCurl(boneOf(root, `Thumb_Distal_${side}`), THUMB_FLEX_AXIS[side], dist, THUMB_FLEX[side], THUMB_CURL_MAX.distal);
}

function smooth01(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function span(r: number, a: number, b: number): number {
  if (b <= a) return r >= b ? 1 : 0;
  return smooth01((r - a) / (b - a));
}

/** Support-hand reload: reach the mag, wrap it, ride the drop/seat, then slap the bolt. */
export function reloadMotion(reload: number): ReloadMotion {
  const r = THREE.MathUtils.clamp(reload, 0, 1);
  if (r <= 0) return { mag: 0, bolt: 0, wrap: 0, drop: 0, rack: 0 };
  const magIn = span(r, 0.02, 0.18);
  const magOut = span(r, 0.88, 1);
  const boltIn = span(r, 0.70, 0.80);
  const boltOut = span(r, 0.88, 0.98);
  const mag = magIn * (1 - magOut) * (1 - boltIn);
  const bolt = boltIn * (1 - boltOut);
  const wrap = span(r, 0.12, 0.22) * (1 - span(r, 0.68, 0.78));
  const dropUp = span(r, 0.50, 0.60);
  const dropDown = span(r, 0.64, 0.74);
  const drop = dropUp * (1 - dropDown);
  const rack = Math.sin(span(r, 0.78, 0.90) * Math.PI);
  return { mag, bolt, wrap, drop, rack };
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
    // Thumb sits on the palmar side. Keep palmN pointing out of the palm so
    // the socket palm normal seats the grip, not the back of the hand.
    if (toThumb.dot(palmN) < 0) palmN.negate();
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

function viewSpace(arm: THREE.Object3D): THREE.Object3D {
  let cur: THREE.Object3D | null = arm;
  let scene: THREE.Object3D | null = null;
  while (cur) {
    if ((cur as THREE.Camera).isCamera) return cur;
    if ((cur as THREE.Scene).isScene) scene = cur;
    cur = cur.parent;
  }
  if (scene) {
    let found: THREE.Object3D | null = null;
    scene.traverse((obj) => {
      if (!found && (obj as THREE.Camera).isCamera) found = obj;
    });
    if (found) return found;
  }
  return arm;
}

function plantShoulder(arm: THREE.Object3D, _root: THREE.Object3D, side: "L" | "R", socket?: THREE.Object3D): void {
  const upper = boneOf(arm, `UpperArm_${side}`);
  if (!upper) return;
  // Shoulder offsets live in view-camera space so Beach Cows, whose camera sits
  // in the world, still keeps the arms beside the lens. Follow the grip, stay
  // just in front of the lens, and sit low so the sleeve continues off the
  // bottom-right of the frame instead of ending in a visible cut.
  const view = viewSpace(arm);
  view.updateWorldMatrix(true, false);
  const local = SHOULDER[side].clone();
  if (socket) {
    const gripLocal = view.worldToLocal(socket.getWorldPosition(new THREE.Vector3()));
    local.copy(gripLocal).add(SHOULDER_FROM_GRIP[side]);
    // Keep the shoulder reachable so the palm can seat. The skinned sleeve
    // continues past the wrist and leaves the frame instead of ending in a cut.
    // Keep the shoulder off the lens. A shoulder 4 cm in front of the camera
    // ballooned the sleeve across the receiver and left the wrist as a cut.
    local.z = Math.min(local.z, -0.18);
    local.z = Math.max(local.z, gripLocal.z + 0.10);
    local.y = Math.min(local.y, -0.30);
    if (side === "R") local.x = Math.max(local.x, gripLocal.x + 0.14);
    else local.x = Math.min(local.x, gripLocal.x - 0.14);
  }
  const world = local.applyMatrix4(view.matrixWorld);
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
  plantShoulder(arm, root, side, socket);
  arm.updateWorldMatrix(true, true);
  const socketW = worldPos(socket, new THREE.Vector3());
  const view = viewSpace(arm);
  view.updateWorldMatrix(true, false);
  const gripLocal = view.worldToLocal(socketW.clone());
  const pole = gripLocal.add(POLE_FROM_GRIP[side]).applyMatrix4(view.matrixWorld);
  const axes = (arm.userData.palmAxes as PalmAxes | undefined) ?? capturePalmAxes(arm, side);
  arm.userData.palmAxes = axes;
  // Seat the palm, then swing the elbow so the forearm can accept the grip
  // orientation inside the wrist limits. Clamping first left the wrap twisted.
  for (let i = 0; i < 6; i++) {
    const palmW = worldPos(palm, scratch.a);
    const wristW = worldPos(wrist, scratch.b);
    const wristTarget = socketW.clone().sub(palmW).add(wristW);
    solveTwoBoneIk(upper, fore, wrist, wristTarget, pole);
    orientWristToSocket(wrist, axes, socket, arm);
    wrist.updateWorldMatrix(true, true);
  }
  // Keep the authored grip orientation. Clamping the wrist back onto the
  // forearm twisted the palm off the socket and pointed the fingertips at the lens.
  wrist.updateWorldMatrix(true, true);
  const palmW = worldPos(palm, scratch.a);
  const wristW = worldPos(wrist, scratch.b);
  const wristTarget = socketW.clone().sub(palmW).add(wristW);
  solveTwoBoneIk(upper, fore, wrist, wristTarget, pole);
  orientWristToSocket(wrist, axes, socket, arm);
  wrist.updateWorldMatrix(true, true);
  continueSleeveOffFrame(arm, upper, fore, wrist, palm, socket, axes, side);
}

/** Send the forearm down and out so the sleeve leaves the frame instead of ending at the wrist. */
function continueSleeveOffFrame(
  arm: THREE.Object3D,
  upper: THREE.Bone,
  fore: THREE.Bone,
  wrist: THREE.Bone,
  palm: THREE.Bone,
  socket: THREE.Object3D,
  axes: PalmAxes,
  side: "L" | "R",
): void {
  const view = viewSpace(arm);
  view.updateWorldMatrix(true, false);
  const wristW = worldPos(wrist, new THREE.Vector3());
  const palmW = worldPos(palm, new THREE.Vector3());
  const socketW = worldPos(socket, new THREE.Vector3());
  const lenFore = Math.max(0.04, worldPos(fore, scratch.a).distanceTo(wristW));
  const lenUpper = Math.max(0.04, worldPos(upper, scratch.b).distanceTo(worldPos(fore, scratch.c)));
  // View-space exit: right (or left) and down, with only a little lean toward
  // the lens. A steep camera-facing forearm opened the wrist into a visible cut.
  const exit = new THREE.Vector3(side === "R" ? 0.22 : -0.22, -0.96, 0.04)
    .transformDirection(view.matrixWorld)
    .normalize();
  const elbow = wristW.clone().addScaledVector(exit, lenFore);
  const shoulder = elbow.clone().addScaledVector(exit, lenUpper);
  const parent = upper.parent;
  if (parent) {
    parent.updateWorldMatrix(true, false);
    upper.position.copy(parent.worldToLocal(shoulder.clone()));
  } else {
    upper.position.copy(shoulder);
  }
  arm.updateWorldMatrix(true, true);
  const pole = elbow.clone().add(exit.clone().multiplyScalar(0.08));
  const wristTarget = socketW.clone().sub(palmW).add(wristW);
  solveTwoBoneIk(upper, fore, wrist, wristTarget, pole);
  orientWristToSocket(wrist, axes, socket, arm);
  wrist.updateWorldMatrix(true, true);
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

function hideLongSleeves(root: THREE.Object3D, look: ArmsLook): void {
  root.traverse((obj) => {
    // Aegis keeps the skinned sleeve so the opened wrist continues off-frame.
    // Other looks hide the sleeve and keep the wrist cap so the glove stays closed.
    if (obj.name.startsWith("WristCap_") || (look === "aegis" && obj.name.startsWith("Cuff_"))) {
      // The sleeve is extruded from the opened wrist and leaves the frame.
      // A cap or cuff ring reads as a flat cut at the join.
      obj.visible = look !== "aegis";
    } else if ((obj.name === "Sleeve_L" || obj.name === "Sleeve_R") && look !== "aegis") {
      obj.visible = false;
    }
  });
}

function tuneGloveMaterials(root: THREE.Object3D, look: ArmsLook): THREE.Material[] {
  const palette = LOOKS[look];
  const cloned: THREE.Material[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = true;
    obj.frustumCulled = false;
    const src = Array.isArray(obj.material) ? obj.material : [obj.material];
    const tuned = src.map((raw) => {
      if (!(raw instanceof THREE.MeshStandardMaterial)) return raw;
      const m = raw.clone();
      cloned.push(m);
      forceOpaque(m);
      m.envMapIntensity = 0;
      m.metalness = 0;
      m.metalnessMap = null;
      // Drop the ORM roughness map. Multiplied through, its darkest texels
      // still threw a tight highlight under the sunny viewmodel key.
      m.roughnessMap = null;
      m.roughness = Math.max(0.86, palette.roughness);
      const lift = LOOK_LIFT[look];
      m.color.setHex(palette.glove).multiplyScalar((lift[0] + lift[1] + lift[2]) / 3);
      m.polygonOffset = true;
      m.polygonOffsetFactor = obj.name.startsWith("Cuff_") || obj.name.startsWith("WristCap_") ? -1 : 0;
      m.polygonOffsetUnits = obj.name.startsWith("Cuff_") || obj.name.startsWith("WristCap_") ? -1 : 0;
      const liftAvg = (lift[0] + lift[1] + lift[2]) / 3;
      if (obj.name.startsWith("Sleeve_") || m.name.includes("SleeveCordura")) {
        // The open tube can face the camera at the wrist. Draw both sides so a
        // bent join reads as cloth instead of a black cut.
        m.side = THREE.DoubleSide;
      }
      if (obj.name.startsWith("WristCap_") || obj.name.startsWith("Cuff_")) {
        const cuffLift = look === "aegis" ? 1.16 : liftAvg;
        m.color.setHex(obj.name.startsWith("Cuff_") ? palette.cuff : palette.glove).multiplyScalar(cuffLift);
        m.roughness = 0.92;
        m.metalness = 0;
        m.envMapIntensity = 0;
      } else if (m.name.includes("GloveLeather") || m.name.includes("GloveFabric")) {
        m.color.setHex(palette.glove).multiplyScalar(look === "aegis" ? 1.18 : liftAvg);
        m.roughness = Math.max(0.86, palette.roughness);
        m.metalness = 0;
        m.normalScale.set(0.45, 0.45);
      } else if (m.name.includes("GloveCarbon")) {
        m.color.setHex(palette.carbon).multiplyScalar(look === "aegis" ? 1.35 : Math.max(1.6, liftAvg * 0.72));
        m.roughness = 0.88;
        m.metalness = 0;
        m.normalScale.set(0.4, 0.4);
      } else if (m.name.includes("SleeveCordura")) {
        m.color.setHex(palette.cuff).multiplyScalar(look === "aegis" ? 1.22 : liftAvg);
        m.roughness = 0.92;
        m.metalness = 0;
        m.envMapIntensity = 0;
        m.normalScale.set(0.4, 0.4);
      }
      return m;
    });
    obj.material = Array.isArray(obj.material) ? tuned : tuned[0]!;
  });
  return cloned;
}

function bindArmsDispose(
  host: THREE.Object3D,
  cloned: ReturnType<typeof cloneSkinnedGlb>,
  materials: THREE.Material[],
): void {
  host.userData.disposeSkinnedArms = () => {
    cloned.dispose();
    for (const material of materials) material.dispose();
    host.getObjectByName("Armature_L")?.removeFromParent();
    host.getObjectByName("Armature_R")?.removeFromParent();
    delete host.userData.disposeSkinnedArms;
  };
}

/** Releases per-instance skeletons and cloned glove materials. Shared GLB buffers stay cached. */
export function disposeSkinnedArms(host: THREE.Object3D): void {
  const dispose = host.userData.disposeSkinnedArms as (() => void) | undefined;
  dispose?.();
}

function socketOf(root: THREE.Object3D, name: string): THREE.Object3D | null {
  return root.getObjectByName(name) ?? null;
}

function blendSocket(
  root: THREE.Object3D,
  from: THREE.Object3D,
  to: THREE.Object3D,
  t: number,
): THREE.Object3D {
  let blended = root.userData.magBlend as THREE.Object3D | undefined;
  if (!blended) {
    blended = new THREE.Object3D();
    blended.name = "MagBlendSocket";
    root.add(blended);
    root.userData.magBlend = blended;
  }
  from.updateWorldMatrix(true, false);
  to.updateWorldMatrix(true, false);
  const fromP = from.getWorldPosition(scratch.a);
  const toP = to.getWorldPosition(scratch.b);
  const worldP = fromP.clone().lerp(toP, t);
  blended.position.copy(root.worldToLocal(worldP));
  const fromQ = from.getWorldQuaternion(scratch.q);
  const toQ = to.getWorldQuaternion(scratch.q2);
  const worldQ = fromQ.clone().slerp(toQ, t);
  const parentQ = root.getWorldQuaternion(new THREE.Quaternion());
  blended.quaternion.copy(parentQ.invert()).multiply(worldQ);
  const fromFinger = (from.userData.fingerDir as THREE.Vector3 | undefined) ?? scratch.c.set(0, 0, -1);
  const toFinger = (to.userData.fingerDir as THREE.Vector3 | undefined) ?? fromFinger;
  const fromPalm = (from.userData.palmNormal as THREE.Vector3 | undefined) ?? scratch.d.set(0, 1, 0);
  const toPalm = (to.userData.palmNormal as THREE.Vector3 | undefined) ?? fromPalm;
  const finger = (blended.userData.fingerDir as THREE.Vector3 | undefined) ?? new THREE.Vector3();
  const palm = (blended.userData.palmNormal as THREE.Vector3 | undefined) ?? new THREE.Vector3();
  finger.copy(fromFinger).lerp(toFinger, t).normalize();
  palm.copy(fromPalm).lerp(toPalm, t).normalize();
  blended.userData.fingerDir = finger;
  blended.userData.palmNormal = palm;
  blended.updateWorldMatrix(true, false);
  return blended;
}

/** Drive hip / ADS / reload finger curls and IK-seat both palms on the grip sockets. */
export function poseSkinnedHands(root: THREE.Object3D, id: WeaponId, aim: number, reload: number): void {
  const poses = POSES[id];
  const adsT = THREE.MathUtils.clamp(aim, 0, 1);
  const relT = THREE.MathUtils.clamp(reload, 0, 1);
  const motion = reloadMotion(relT);
  for (const side of ["L", "R"] as const) {
    const hip = lerpPose(poses[side].hip, poses[side].ads, adsT);
    if (side === "R") {
      applyHandPose(root, side, lerpPose(hip, poses.R.reload, relT * 0.35));
      continue;
    }
    const reached = lerpPose(poses.L.travel, poses.L.reload, motion.wrap);
    const slapped = lerpPose(reached, poses.L.bolt, motion.bolt);
    const pose = lerpPose(hip, slapped, Math.max(motion.mag, motion.bolt, motion.wrap * 0.35));
    applyHandPose(root, side, pose);
  }

  const gripL = socketOf(root, "GripSocket_L");
  const gripR = socketOf(root, "GripSocket_R");
  const mag = socketOf(root, "MagSocket");
  const bolt = socketOf(root, "BoltSocket");
  const armL = root.getObjectByName("Armature_L");
  const armR = root.getObjectByName("Armature_R");
  if (armL && gripL) {
    if (bolt && motion.bolt > 0.001) {
      const from = mag && motion.mag > 0.2 ? mag : gripL;
      solveArmIk(root, armL, blendSocket(root, from, bolt, motion.bolt), "L");
    } else if (mag && motion.mag > 0.001) {
      solveArmIk(root, armL, blendSocket(root, gripL, mag, motion.mag), "L");
    } else {
      solveArmIk(root, armL, gripL, "L");
    }
  }
  if (armR && gripR) solveArmIk(root, armR, gripR, "R");
  aimIndexAtTrigger(root);
}

function attachArm(arm: THREE.Object3D, root: THREE.Object3D, side: "L" | "R", scale = ARM_SCALE): void {
  root.add(arm);
  arm.position.set(0, 0, 0);
  arm.quaternion.identity();
  arm.scale.setScalar(scale);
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
  look: ArmsLook = "tactical",
  scale = ARM_SCALE,
): THREE.Object3D {
  const cloned = cloneSkinnedGlb(gltf);
  captureRest(cloned.root);
  hideLongSleeves(cloned.root, look);
  const materials = tuneGloveMaterials(cloned.root, look);
  const host = left.parent ?? cloned.root;
  const armL = cloned.root.getObjectByName("Armature_L");
  const armR = cloned.root.getObjectByName("Armature_R");
  if (armL) {
    armL.userData.armsLook = look;
    attachArm(armL, host, "L", scale);
  }
  if (armR) {
    armR.userData.armsLook = look;
    attachArm(armR, host, "R", scale);
  }
  poseSkinnedHands(host, id, 0, 0);
  left.userData.skinnedRoot = host;
  right.userData.skinnedRoot = host;
  bindArmsDispose(host, cloned, materials);
  return host;
}

export function attachHeldArms(
  gltf: GLTF,
  host: THREE.Object3D,
  look: ArmsLook = "skin",
  scale = ARM_SCALE,
): THREE.Object3D {
  const cloned = cloneSkinnedGlb(gltf);
  captureRest(cloned.root);
  hideLongSleeves(cloned.root, look);
  const materials = tuneGloveMaterials(cloned.root, look);
  const armL = cloned.root.getObjectByName("Armature_L");
  const armR = cloned.root.getObjectByName("Armature_R");
  if (armL) {
    armL.userData.armsLook = look;
    attachArm(armL, host, "L", scale);
  }
  if (armR) {
    armR.userData.armsLook = look;
    attachArm(armR, host, "R", scale);
  }
  bindArmsDispose(host, cloned, materials);
  return host;
}

export function poseHeldArms(
  root: THREE.Object3D,
  leftPose: HandPose,
  rightPose: HandPose,
): void {
  applyHandPose(root, "L", leftPose);
  applyHandPose(root, "R", rightPose);
  const gripL = socketOf(root, "GripSocket_L");
  const gripR = socketOf(root, "GripSocket_R");
  const armL = root.getObjectByName("Armature_L");
  const armR = root.getObjectByName("Armature_R");
  if (armL && gripL) solveArmIk(root, armL, gripL, "L");
  if (armR && gripR) solveArmIk(root, armR, gripR, "R");
}

export function markGripSocket(
  joint: THREE.Object3D,
  name: string,
  palm: readonly [number, number, number],
  finger: readonly [number, number, number],
): void {
  joint.name = name;
  joint.userData.palmNormal = new THREE.Vector3(...palm).normalize();
  joint.userData.fingerDir = new THREE.Vector3(...finger).normalize();
}

export function isSkinnedHands(root: THREE.Object3D): boolean {
  return Boolean(root.getObjectByName("Armature_L") && root.getObjectByName("Armature_R"));
}
