import type { FaunaKind } from "./biomes/types.ts";
import type { CommodityId } from "./commodities.ts";

export type IdlePace = "graze" | "glide" | "wander";

export interface HuntDef {
  name: string;
  /** What the animal is doing when left alone. */
  idle: IdlePace;
  /** Shown when the player looks at the animal. */
  behavior: string;
  hp: number;
  /** Hit spheres in the animal's own space: x, y, z and radius, in metres at scale 1. */
  hits: readonly (readonly [number, number, number, number])[];
  drops: readonly { item: CommodityId; units: number }[];
  /** Seconds of flight from the player after being shot. */
  flee: number;
  /** Distance at which an unprovoked animal runs from a pilot on foot. 0 for animals that stand their ground. */
  shy: number;
  attack: {
    damage: number;
    /** Distance at which it attacks an unprovoked pilot. 0 means it only fights back. */
    notice: number;
    reach: number;
    every: number;
  } | null;
  /** Speed multiplier while fleeing or attacking. */
  rush: number;
  /** Ground animals stop and feed for this many seconds every few strides. 0 for continuous travel. */
  graze: number;
}

export const HUNTING: Readonly<Record<FaunaKind, HuntDef>> = {
  skyray: {
    name: "Sky-ray",
    idle: "glide",
    behavior: "glides",
    hp: 30,
    hits: [
      [0, 0.05, 0, 0.85],
      [-1.25, 0.04, 0, 0.7],
      [1.25, 0.04, 0, 0.7],
    ],
    drops: [
      { item: "organics", units: 1 },
      { item: "food", units: 1 },
    ],
    flee: 5,
    shy: 4,
    attack: null,
    rush: 1.35,
    graze: 0,
  },
  crawler: {
    name: "Crawler",
    idle: "wander",
    behavior: "wanders, attacks pilots",
    hp: 32,
    hits: [[0, 0.5, 0, 0.8]],
    drops: [
      { item: "organics", units: 1 },
      { item: "food", units: 1 },
    ],
    flee: 0,
    shy: 0,
    attack: { damage: 6, notice: 7, reach: 1.8, every: 1.4 },
    rush: 2.1,
    graze: 0,
  },
  beetle: {
    name: "Beetle",
    idle: "wander",
    behavior: "wanders, fights back if shot",
    hp: 60,
    hits: [[0, 0.52, 0, 0.9]],
    drops: [
      { item: "organics", units: 1 },
      { item: "biosample", units: 1 },
      { item: "food", units: 1 },
    ],
    flee: 0,
    shy: 0,
    attack: { damage: 9, notice: 0, reach: 2, every: 1.6 },
    rush: 2.2,
    graze: 1.4,
  },
  strider: {
    name: "Strider",
    idle: "graze",
    behavior: "grazes",
    hp: 48,
    hits: [
      [0, 1.25, 0, 1],
      [0, 0.55, 0, 0.65],
      [0, 1.95, -1.05, 0.45],
    ],
    drops: [
      { item: "organics", units: 1 },
      { item: "food", units: 2 },
    ],
    flee: 6,
    shy: 6,
    attack: null,
    rush: 2.2,
    graze: 2.2,
  },
};

export const HUNT_RULES = {
  /** Seconds a body stays where it fell. */
  corpse: 8,
  /** Seconds before another animal replaces a killed one. */
  respawn: 60,
  /** Metres above the ground at which wildlife is active. */
  altitude: 240,
  /** Seconds between graze pauses for animals that feed. */
  grazeEvery: 7,
} as const;
