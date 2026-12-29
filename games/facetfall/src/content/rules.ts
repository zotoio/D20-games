/** Tunable Facetfall rules. World and game code read these fields; they never hard-code a face id. */
export const RULES = {
  cols: 10,
  rows: 12,
  stasisRate: 0.1,
  fallInterval: 0.72,
  minFallInterval: 0.18,
  lockDelay: 0.38,
  affinitySlowSeconds: 4.2,
  affinitySlowFactor: 0.55,
  ringWindowSeconds: 18,
  cubeWindowSeconds: 22,
  warnPressure: 0.72,
  dangerPressure: 0.88,
  chapterClearGoal: [6, 8, 10, 12, 14, 16],
  giftEveryClears: 1,
} as const;

export const FACE_IDS = ["dawn", "tide", "ember", "grove", "dusk", "void"] as const;
export type FaceId = (typeof FACE_IDS)[number];

export const EDGE_IDS = ["left", "right", "top", "bottom"] as const;
export type EdgeId = (typeof EDGE_IDS)[number];
