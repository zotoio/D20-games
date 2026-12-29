export { computeAimAssist, type AimAssistOptions } from "./aim-assist.ts";
export { TouchFpsController } from "./controller.ts";
export { HAPTIC_PATTERNS, triggerHaptic } from "./haptics.ts";
export { InputModalityTracker, hasActiveGamepadInput, type ModalityOptions } from "./modality.ts";
export { pickRadialSlice, radialSliceOffset } from "./radial.ts";
export {
  DEFAULT_TOUCH_FPS_CONFIG,
  type AimAssistOutput,
  type InputModality,
  type PedalId,
  type Point2D,
  type StickBounds,
  type TouchAimTarget,
  type TouchFpsConfig,
  type TouchFpsState,
} from "./types.ts";
