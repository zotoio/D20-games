/** Anatomical curl limits in degrees for the shared FPS arms rig. */
export const FINGER_CURL_MAX = {
  proximal: 90,
  intermediate: 100,
  distal: 80,
} as const;

export const THUMB_CURL_MAX = {
  metacarpal: 55,
  proximal: 70,
  distal: 80,
} as const;

export const WRIST_TWIST_MAX_DEG = 35;
export const WRIST_FLEX_MAX_DEG = 95;

export const VIEWMODEL_FOV = 58;
export const HIP_COVERAGE_MIN = 10;
export const HIP_COVERAGE_MAX = 18;
export const CENTER_CLEAR_MIN = 70;
export const ARM_SCALE = 1.0;

export function clampCurl(value: number, max: number): number {
  if (value < 0) return 0;
  if (value > max) return max;
  return value;
}
