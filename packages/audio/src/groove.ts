import { clamp01, smoothstep } from "@demos/core";

/** What the scorer needs to know about one hit in a loop. */
export interface Hit {
  /** Place in the loop, in sixteenths. */
  step: number;
  action: string;
  /** How far off the sixteenth it was played, -0.5 to 0.5 of one. */
  offset: number;
  /** 0 to 1, how much of it is left. */
  strength: number;
}

/** How good a loop sounds, and why. Everything 0 to 1. */
export interface LoopScore {
  /** How close to the grid it was played. */
  tightness: number;
  /** How evenly it mixes kinds of action. One kind alone is 0. */
  variety: number;
  /** A mix of on the beat and off it. */
  syncopation: number;
  /** 1 in the sweet spot, less when thin or crowded. */
  density: number;
  /** Mashing. Everything else is worth less by this much. */
  spam: number;
  total: number;
}

const NOTHING: LoopScore = { tightness: 0, variety: 0, syncopation: 0, density: 0, spam: 0, total: 0 };
/** Fewer hits than this is not a rhythm yet. */
const LEAST = 3;
/** Presses a bar at which mashing begins, and at which nothing is left. */
const MASH = [8, 16] as const;

/** Scores a loop of `length` sixteenths. `pressure` is how many presses a bar the player has been making, heard or not. */
export function scoreLoop(hits: readonly Hit[], length: number, pressure: number): LoopScore {
  const spam = clamp01((pressure - MASH[0]) / (MASH[1] - MASH[0]));
  if (hits.length < LEAST) return { ...NOTHING, spam };
  const all = hits.reduce((n, h) => n + h.strength, 0);
  const tightness = hits.reduce((n, h) => n + h.strength * clamp01(1.3 - 2.9 * Math.abs(h.offset)), 0) / all;

  const kinds = new Map<string, number>();
  for (const h of hits) kinds.set(h.action, (kinds.get(h.action) ?? 0) + 1);
  const spread = [...kinds.values()].reduce((n, k) => n - (k / hits.length) * Math.log(k / hits.length), 0);
  const variety = clamp01(spread / Math.log(3));

  const off = hits.filter((h) => h.step % 4 !== 0).length / hits.length;
  const syncopation = clamp01(1 - Math.abs(off - 0.55) / 0.55);

  const share = hits.length / length;
  const density = smoothstep(0.04, 0.13, share) * (1 - smoothstep(0.36, 0.7, share));
  // Timing multiplies rather than adds, or a lucky scatter of buttons would pass for a groove.
  const total = density * (1 - spam) * tightness ** 1.5 * (0.4 + 0.3 * variety + 0.3 * syncopation);
  return { tightness, variety, syncopation, density, spam, total };
}
