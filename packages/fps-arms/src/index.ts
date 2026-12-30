export {
  ARM_SCALE,
  CENTER_CLEAR_MIN,
  FINGER_CURL_MAX,
  HIP_COVERAGE_MAX,
  HIP_COVERAGE_MIN,
  THUMB_CURL_MAX,
  VIEWMODEL_FOV,
  WRIST_FLEX_MAX_DEG,
  WRIST_TWIST_MAX_DEG,
  clampCurl,
} from "./limits.ts";
export { DEFAULT_FRAMING, portraitBlend, viewmodelFov, type ViewmodelFraming } from "./framing.ts";
export { LOOK_LIFT, LOOKS, type ArmsLook, type ArmsPalette } from "./looks.ts";
export {
  CARRY_POSE,
  PINCH_POSE,
  REACH_POSE,
  TRIGGER_POSE,
  WRAP_POSE,
  type FingerCurl,
  type HandPose,
  type ThumbCurl,
} from "./poses.ts";
export {
  attachHeldArms,
  attachSkinnedHands,
  disposeSkinnedArms,
  isSkinnedHands,
  markGripSocket,
  poseHeldArms,
  poseSkinnedHands,
  reloadMotion,
  type ReloadMotion,
  type WeaponId,
} from "./rig.ts";
