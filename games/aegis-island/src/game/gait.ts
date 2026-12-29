/** Authored locomotion cycles. Playback rate is ground speed divided by these. */
/** Must match the planted-foot speeds locked into the retargeted clips. */
export const WALK_CYCLE_MPS = 1.15;
export const RUN_CYCLE_MPS = 5.6;
export const SPRINT_CYCLE_MPS = 7.2;
export const WALK_CYCLE_SEC = 32 / 24;
export const RUN_CYCLE_SEC = 22 / 24;
export const SPRINT_CYCLE_SEC = 16 / 24;
export const WALK_CYCLE_M = WALK_CYCLE_MPS * WALK_CYCLE_SEC;
export const RUN_CYCLE_M = RUN_CYCLE_MPS * RUN_CYCLE_SEC;
export const SPRINT_CYCLE_M = SPRINT_CYCLE_MPS * SPRINT_CYCLE_SEC;

/** Player footstep spacing, kept close to half a run cycle so bob matches footfalls. */
export const WALK_STEP_M = 1.72;
export const SPRINT_STEP_M = 2.15;
export const CROUCH_STEP_M = 1.45;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Full-slider camera bob. The neck filter and the default 60% slider leave about 1.2 cm at a walk and 2.2 cm at a sprint. */
export const CAMERA_BOB_WALK_M = 0.028;
export const CAMERA_BOB_SPRINT_M = 0.066;
export const CAMERA_BOB_PITCH_RAD = 0.009;
export const CAMERA_BOB_ROLL_RAD = 0.0065;
export const CAMERA_BOB_PITCH_MAX = 0.6 * (Math.PI / 180);
export const CAMERA_BOB_ROLL_MAX = 0.4 * (Math.PI / 180);

export interface CameraBob {
  y: number;
  lateral: number;
  pitch: number;
  roll: number;
}

/** Raw gait bob before the neck filter. Lowest at foot plant. */
export function cameraBobTarget(stride: number, speed: number, sprinting: boolean): CameraBob {
  const phase = stride * Math.PI;
  const plant = 0.5 + 0.5 * Math.cos(phase * 2);
  const sprint = sprinting ? 1 : Math.min(1, Math.max(0, (speed - 5.1) / 3.3));
  const vertical = CAMERA_BOB_WALK_M + (CAMERA_BOB_SPRINT_M - CAMERA_BOB_WALK_M) * sprint;
  return {
    y: -plant * vertical,
    lateral: Math.sin(phase) * (0.006 + 0.002 * sprint),
    pitch: plant * CAMERA_BOB_PITCH_RAD,
    roll: Math.sin(phase) * CAMERA_BOB_ROLL_RAD,
  };
}
