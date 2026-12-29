/** Configuration for the shared multi-touch FPS controller. */
export interface TouchFpsConfig {
  /** User sensitivity multiplier (default 1.6). */
  sensitivity: number;
  /** Vertical sensitivity multiplier relative to horizontal (default 0.85). */
  verticalScale: number;
  /** Inverts vertical drag-to-look (pitch) when true. */
  invertY: boolean;
  /** Normalized thumbstick deadzone radius in [0, 0.95] (default 0.14). */
  deadzone: number;
  /** Thumbstick response curve exponent (default 1.15). */
  curve: number;
  /** Forward magnitude threshold that triggers auto-sprint on foot (default 0.86). */
  sprintThreshold: number;
  /** Maximum sideways magnitude allowed during auto-sprint (default 0.55). */
  sprintMaxStrafe: number;
  /** Enables stick-forward auto-sprint when true (default true). */
  autoSprintEnabled: boolean;
  /** Base radians turned per CSS pixel of touch drag before sensitivity (default 0.0042). */
  lookBaseRadPerPx: number;
  /** Maximum CSS pixel delta accepted per single pointermove event (default 140). */
  maxLookStep: number;
  /** Gentle flick acceleration multiplier for rapid swipes (0 = linear, default 0.35). */
  acceleration: number;
  /** Exponential look smoothing factor in [0, 0.9] (0 = crisp immediate, default 0.08). */
  smoothing: number;
  /** Hold duration in milliseconds that opens a long-press radial (default 280). */
  longPressMs: number;
  /** Enables gentle touch-only aim assist (default true). */
  aimAssist: boolean;
  /** Aim assist strength in [0, 1] (default 0.6). */
  aimAssistStrength: number;
  /** Enables navigator.vibrate haptic feedback where supported (default true). */
  haptics: boolean;
  /** Maximum floating thumbstick travel radius in CSS pixels (default 52). */
  stickRadius: number;
}

export const DEFAULT_TOUCH_FPS_CONFIG: TouchFpsConfig = {
  sensitivity: 1.6,
  verticalScale: 0.85,
  invertY: false,
  deadzone: 0.14,
  curve: 1.15,
  sprintThreshold: 0.86,
  sprintMaxStrafe: 0.55,
  autoSprintEnabled: true,
  lookBaseRadPerPx: 0.0042,
  maxLookStep: 140,
  acceleration: 0.35,
  smoothing: 0.08,
  longPressMs: 280,
  aimAssist: true,
  aimAssistStrength: 0.6,
  haptics: true,
  stickRadius: 52,
};

/** 2D point in CSS client pixels. */
export interface Point2D {
  x: number;
  y: number;
}

/** Optional viewport bounds used to clamp floating thumbstick spawn centers. */
export interface StickBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Vehicle pedal state reported separately from the steering stick. */
export type PedalId = "throttle" | "brake";

/** Target angular offset from the crosshair, used for optional touch-only aim assist. */
export interface TouchAimTarget {
  /** Angular distance from crosshair center to target edge (>= 0, radians). */
  angleOff: number;
  /** Target apparent angular radius (radians). */
  angularRadius: number;
  /** World distance from camera to target. */
  distance: number;
  /** Signed yaw rotation (radians) that moves crosshair toward the target. */
  yawDelta: number;
  /** Signed pitch rotation (radians) that moves crosshair toward the target. */
  pitchDelta: number;
}

/** Result of evaluating touch-only aim assist for the current frame. */
export interface AimAssistOutput {
  /** Multiplier in (0, 1] applied to look sensitivity while near a target. */
  slowdown: number;
  /** Small yaw pull in radians toward the closest target while dragging. */
  yawPull: number;
  /** Small pitch pull in radians toward the closest target while dragging. */
  pitchPull: number;
}

/** Input modality driving touch-HUD auto-show / auto-hide. */
export type InputModality = "touch" | "keyboard" | "mouse" | "gamepad";

/** Readonly snapshot of the TouchFpsController state. */
export interface TouchFpsState {
  stickActive: boolean;
  stickOrigin: Point2D;
  stickOffset: Point2D;
  moveX: number;
  moveY: number;
  stickMag: number;
  autoSprint: boolean;
  lookActive: boolean;
  firing: boolean;
  fireDragging: boolean;
  throttle: boolean;
  brake: boolean;
  /** Effective drive throttle in [-1, 1] (pedals override stick vertical axis). */
  driveThrottle: number;
  /** Active held button IDs (jump, handbrake, boost, etc.). */
  heldButtons: readonly string[];
}
