import type { Craft } from "./craft.ts";

/** What the rules announce. Picture, sound and screens listen, and the rules never ask who does. */
export interface RaceEvents {
  count: { left: number };
  go: Record<never, never>;
  tier: { craft: Craft; tier: number };
  release: { craft: Craft; tier: number };
  overdrive: { craft: Craft; on: boolean };
  pad: { craft: Craft; index: number };
  ring: { craft: Craft; index: number };
  jump: { craft: Craft; lift: number };
  land: { craft: Craft; hard: number; clean: boolean; rolls: number };
  shatter: { craft: Craft; index: number; kind: "crystal" | "barrier"; s: number; x: number; y: number };
  bounce: { craft: Craft; hard: number };
  wall: { craft: Craft; side: number; hard: number };
  bump: { a: Craft; b: Craft; hard: number };
  draft: { craft: Craft; on: boolean };
  overtake: { place: number; up: boolean };
  lap: { craft: Craft; lap: number; time: number; best: boolean };
  /** The player has just put their foot down, or dug in. */
  surge: { kind: "accel" | "brake" };
  /** The build has broken. `strength` runs from 0.45 to 1. */
  drop: { strength: number };
  finish: { craft: Craft; place: number; time: number };
}
