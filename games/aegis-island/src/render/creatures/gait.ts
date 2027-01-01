/** Clip choice and playback rate so a walk cycle stays planted to ground speed. */

export type GaitClip = "idle" | "walk" | "trot" | "run" | "flee" | "death" | "hurtL" | "hurtR" | "hurtF" | "graze" | "alert" | "threat" | "attack";

const MOOD_CLIP: Record<string, GaitClip> = {
  rest: "idle",
  graze: "graze",
  roam: "walk",
  alert: "alert",
  flee: "flee",
  stalk: "threat",
  attack: "attack",
  feed: "graze",
  dead: "death",
};

/** Metres covered by one cycle of each locomotion clip, before body scale. */
export const CLIP_STRIDE: Record<string, number> = {
  walk: 0.84,
  trot: 0.96,
  run: 1.35,
  flee: 1.45,
};

/** Seconds in one authored cycle. Quaternius walks are about 1.1 s and gallops about 0.54 s. */
export const CLIP_SEC: Record<string, number> = {
  walk: 1.1,
  trot: 1.1,
  run: 0.54,
  flee: 0.54,
};

export function gaitClip(mood: string, speed: number, walk: number, run: number, hurt: string | null, alive: boolean): string {
  if (!alive) return "death";
  if (hurt) return hurt;
  if (mood === "flee" && speed > walk * 0.6) return "flee";
  if (speed > run * 0.62) return "run";
  if (speed > walk * 1.15) return "trot";
  if (speed > 0.18) return "walk";
  if (mood === "roam") return "idle";
  return MOOD_CLIP[mood] ?? "idle";
}

/** Playback rate that matches one stride to the distance the animal actually moved. */
export function strideRate(speed: number, clip: string, scale: number, walkStride = CLIP_STRIDE.walk, walkSec = CLIP_SEC.walk): number {
  const gait = clip === "trot" ? 1.12 : clip === "run" || clip === "flee" ? 1.55 : 1;
  const seconds = clip === "run" || clip === "flee" ? CLIP_SEC.run : walkSec;
  const stride = walkStride * gait * Math.max(0.35, scale);
  if (stride <= 0 || speed < 0.05 || (clip !== "walk" && clip !== "trot" && clip !== "run" && clip !== "flee")) return 1;
  // Short authored cycles need a high rate or the feet skate. 12 covers creature size 0.5.
  return Math.min(12, Math.max(0.45, (speed * seconds) / stride));
}
