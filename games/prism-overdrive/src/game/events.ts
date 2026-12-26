import type { DimensionId, LawId, PortalId } from "../content/dimensions.ts";
import type { StageDef } from "../content/tour.ts";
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
  shatter: { craft: Craft; index: number; kind: "crystal" | "barrier" | "pillar"; s: number; x: number; y: number };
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
  /** The road has left the circuit, or come back to it. */
  rift: { on: boolean; law: LawId };
  /** The player has crossed into another place. */
  dimension: { id: DimensionId };
  gate: { craft: Craft };
  /** The player's craft has come apart into `count` more, or is whole again. */
  split: { on: boolean; count: number };
  shot: { craft: Craft };
  /** A kinetic shot has met a rival. */
  hit: { craft: Craft };
  push: { target: Craft };
  missile: { target: Craft };
  /** Why a power of the mind did nothing. */
  fizzle: { why: "nobody" | "tired" | "angry" | "locked" };
  hurled: { craft: Craft; cliff: boolean };
  crash: { craft: Craft; cliff: boolean };
  portal: { kind: PortalId; target: Craft };
  /** The player has gone after someone. */
  follow: { kind: PortalId; law: LawId };
  returned: { craft: Craft; angry: boolean };
  /** Someone is about to strike. `behind` says where from. */
  warn: { craft: Craft; behind: boolean };
  dart: { craft: Craft; count: number };
  /** A dart was shot down, or a dart got through. */
  parry: Record<never, never>;
  hurt: { craft: Craft };
  calm: { craft: Craft; how: "shot" | "ram" };
  /** A stage was won and the next has begun, all without stopping. */
  stage: { index: number; stage: StageDef; place: number };
  finish: { craft: Craft; place: number; time: number };
}
