import { idsOf, table } from "@demos/core";
import { PALETTE } from "./palette.ts";

export type HornStyle = "highLyre" | "wideSwept" | "calfBuds";

export interface CowDef {
  readonly name: string;
  readonly generation: 1 | 2;
  /** Parent cow ids for Gen 2 calves; empty for Gen 1 founders. */
  readonly parents: readonly string[];
  readonly quirkTitle: string;
  readonly quirkNote: string;
  readonly coatHex: number;
  readonly woolAccentHex: number;
  readonly hornStyle: HornStyle;
  /** Visual body scale (calves are ~0.72, adults ~1.0–1.08). */
  readonly scale: number;
  readonly hornSpan: number;
  readonly fringeLength: number;
  /** Base Fair Value before friendliness & lineage multipliers. */
  readonly baseValue: number;
  readonly startingFriendliness: number;
  /** Extra Fair Value bonus when fed tide seaweed. */
  readonly seaweedAffinity: number;
  /** Extra range at which this cow chases feed-stealing seagulls. */
  readonly gullChaseBonus: number;
  /** Multiplier applied from parents' average friendliness for Gen 2 calves. */
  readonly lineageInheritance: number;
  /** Farmyard intro spawn position. */
  readonly farmHomeX: number;
  readonly farmHomeZ: number;
  /** Beach pasture home position. */
  readonly homeX: number;
  readonly homeZ: number;
  readonly speed: number;
}

export const COWS = table({
  mairi: {
    name: "Mairi",
    generation: 1 as const,
    parents: [] as readonly string[],
    quirkTitle: "Salt-Whisperer",
    quirkNote: "Stares at kelp as if it owes her rent. +25% kelp value.",
    coatHex: PALETTE.coatGingerHex,
    woolAccentHex: PALETTE.coatSiennaHex,
    hornStyle: "highLyre" as const,
    scale: 1.04,
    hornSpan: 1.08,
    fringeLength: 1.05,
    baseValue: 32,
    startingFriendliness: 22,
    seaweedAffinity: 1.25,
    gullChaseBonus: 0.4,
    lineageInheritance: 0,
    farmHomeX: -3.2,
    farmHomeZ: -33.8,
    homeX: -6.8,
    homeZ: -5.4,
    speed: 3.1,
  },
  torquil: {
    name: "Torquil",
    generation: 1 as const,
    parents: [] as readonly string[],
    quirkTitle: "Fog-Browed",
    quirkNote: "Refuses to blink in sea-mist. Wide gull-chasing stride.",
    coatHex: PALETTE.coatCinnamonHex,
    woolAccentHex: PALETTE.coatGingerHex,
    hornStyle: "wideSwept" as const,
    scale: 1.08,
    hornSpan: 1.22,
    fringeLength: 1.15,
    baseValue: 34,
    startingFriendliness: 16,
    seaweedAffinity: 1.05,
    gullChaseBonus: 2.0,
    lineageInheritance: 0,
    farmHomeX: 3.6,
    farmHomeZ: -34.6,
    homeX: 6.4,
    homeZ: -6.0,
    speed: 3.25,
  },
  bramble: {
    name: "Bramble",
    generation: 2 as const,
    parents: ["mairi", "torquil"] as readonly string[],
    quirkTitle: "Moss-Horned",
    quirkNote: "Calf of Mairi x Torquil. Inherits parent grooming into +35% lineage value.",
    coatHex: PALETTE.coatSiennaHex,
    woolAccentHex: PALETTE.coatGingerHex,
    hornStyle: "calfBuds" as const,
    scale: 0.74,
    hornSpan: 0.52,
    fringeLength: 0.98,
    baseValue: 28,
    startingFriendliness: 30,
    seaweedAffinity: 1.15,
    gullChaseBonus: 0.6,
    lineageInheritance: 0.45,
    farmHomeX: -0.6,
    farmHomeZ: -31.8,
    homeX: -2.6,
    homeZ: -1.8,
    speed: 3.55,
  },
  peatling: {
    name: "Peatling",
    generation: 2 as const,
    parents: ["mairi", "torquil"] as readonly string[],
    quirkTitle: "Tide-Staring",
    quirkNote: "Calf of Mairi x Torquil. Counts waves aloud; surges in pedigree worth.",
    coatHex: PALETTE.coatHoneyHex,
    woolAccentHex: PALETTE.coatSiennaHex,
    hornStyle: "calfBuds" as const,
    scale: 0.72,
    hornSpan: 0.48,
    fringeLength: 1.02,
    baseValue: 28,
    startingFriendliness: 28,
    seaweedAffinity: 1.2,
    gullChaseBonus: 0.5,
    lineageInheritance: 0.5,
    farmHomeX: 2.1,
    farmHomeZ: -31.4,
    homeX: 3.4,
    homeZ: -2.2,
    speed: 3.5,
  },
});

export type CowKind = keyof typeof COWS;
export const COW_KINDS: readonly CowKind[] = idsOf(COWS);
