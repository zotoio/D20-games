export type FingerCurl = readonly [number, number, number];
export type ThumbCurl = readonly [number, number, number];

export interface HandPose {
  Index: FingerCurl;
  Middle: FingerCurl;
  Ring: FingerCurl;
  Little: FingerCurl;
  Thumb: ThumbCurl;
}

/** Support wrap around a handguard or brush handle. */
export const WRAP_POSE: HandPose = {
  Index: [54, 66, 40],
  Middle: [64, 76, 48],
  Ring: [68, 80, 50],
  Little: [62, 74, 46],
  Thumb: [44, 54, 32],
};

/** Firing grip with the trigger finger indexed along the guard. */
export const TRIGGER_POSE: HandPose = {
  Index: [8, 10, 6],
  Middle: [68, 82, 50],
  Ring: [74, 88, 54],
  Little: [70, 84, 50],
  Thumb: [42, 54, 32],
};

/** Relaxed carry for forage, with fingers still anatomically bent. */
export const CARRY_POSE: HandPose = {
  Index: [42, 52, 30],
  Middle: [50, 62, 36],
  Ring: [54, 66, 38],
  Little: [48, 60, 34],
  Thumb: [36, 44, 26],
};

/** Pinch grip for a pencil or charcoal stick. */
export const PINCH_POSE: HandPose = {
  Index: [48, 58, 32],
  Middle: [54, 64, 36],
  Ring: [62, 72, 42],
  Little: [66, 76, 44],
  Thumb: [52, 60, 34],
};

/** Open use / reach pose with fingers still anatomically bent. */
export const REACH_POSE: HandPose = {
  Index: [18, 22, 12],
  Middle: [22, 26, 14],
  Ring: [24, 28, 16],
  Little: [20, 24, 14],
  Thumb: [16, 20, 12],
};
