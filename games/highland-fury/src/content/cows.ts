import { idsOf, table } from "@demos/core";
import { PALETTE } from "./palette.ts";

export type HornStyle = "highLyre" | "wideSwept" | "calfBuds";
export type CoatGrade = "Tangled" | "Combed" | "Show-Fluffed" | "Golden Fleece";

export interface CowDef {
  readonly name: string;
  readonly generation: 1 | 2 | 3;
  /** Parent cow ids for Gen 2 & Gen 3 descendants; empty for Gen 1 founders. */
  readonly parents: readonly string[];
  readonly quirkTitle: string;
  readonly quirkNote: string;
  /** Gameplay perk summary displayed in the Lineage panel & Award Ceremony. */
  readonly perkSummary: string;
  readonly coatHex: number;
  readonly woolAccentHex: number;
  /** Natural RGB multiplier tinting the cloned photorealistic wool-felt GLB coat. */
  readonly glbCoatTint: readonly [number, number, number];
  /** Subtle per-cow body/horn proportion variation `[widthX, heightY, lengthZ]` applied on top of `scale`. */
  readonly glbProportion: readonly [number, number, number];
  readonly hornStyle: HornStyle;
  /** Visual body scale (Gen 3 grand-calf ~0.62, Gen 2 calves ~0.74, Gen 1 adults ~1.04–1.08). */
  readonly scale: number;
  readonly hornSpan: number;
  readonly fringeLength: number;
  /** Base Fair Value before friendliness & lineage multipliers. */
  readonly baseValue: number;
  readonly startingFriendliness: number;
  /** Extra Fair Value bonus when fed tide seaweed. */
  readonly seaweedAffinity: number;
  /** Extra range (metres) at which this cow chases feed-stealing seagulls. */
  readonly gullChaseBonus: number;
  /** Extra Calm-focus pickup & anger-cooling aura radius granted when brushed (>=45%). */
  readonly calmRadiusBonus: number;
  /** Additional Seaside Fair prestige multiplier from quirk lineage. */
  readonly fairPerkMultiplier: number;
  /** Multiplier applied from parents' average friendliness/grooming for Gen 2 & Gen 3 descendants. */
  readonly lineageInheritance: number;
  /** Farmyard intro spawn position. */
  readonly farmHomeX: number;
  readonly farmHomeZ: number;
  /** Beach pasture home position. */
  readonly homeX: number;
  readonly homeZ: number;
  readonly speed: number;
}

/** Classifies a Highland cow's brushed coat into a Seaside Fair grade. */
export function coatGradeOf(groomed: number): CoatGrade {
  if (groomed >= 0.9) return "Golden Fleece";
  if (groomed >= 0.65) return "Show-Fluffed";
  if (groomed >= 0.35) return "Combed";
  return "Tangled";
}

export const COWS = table({
  mairi: {
    name: "Mairi",
    generation: 1 as const,
    parents: [] as readonly string[],
    quirkTitle: "Salt-Whisperer",
    quirkNote: "Stares at tide-kelp as if it owes her rent.",
    perkSummary: "+25% kelp worth · +0.4m Calm aura when brushed",
    coatHex: PALETTE.coatGingerHex,
    woolAccentHex: PALETTE.coatSiennaHex,
    glbCoatTint: PALETTE.glbTintGinger,
    glbProportion: [1.0, 1.0, 1.0] as readonly [number, number, number],
    hornStyle: "highLyre" as const,
    scale: 1.04,
    hornSpan: 1.08,
    fringeLength: 1.05,
    baseValue: 30,
    startingFriendliness: 22,
    seaweedAffinity: 1.25,
    gullChaseBonus: 0.4,
    calmRadiusBonus: 0.4,
    fairPerkMultiplier: 1.0,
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
    quirkNote: "Refuses to blink in coastal sea-mist.",
    perkSummary: "+2.4m defensive seagull chase stride",
    coatHex: PALETTE.coatCinnamonHex,
    woolAccentHex: PALETTE.coatGingerHex,
    glbCoatTint: PALETTE.glbTintRusset,
    glbProportion: [1.07, 1.02, 1.04] as readonly [number, number, number],
    hornStyle: "wideSwept" as const,
    scale: 1.08,
    hornSpan: 1.22,
    fringeLength: 1.15,
    baseValue: 32,
    startingFriendliness: 16,
    seaweedAffinity: 1.05,
    gullChaseBonus: 2.4,
    calmRadiusBonus: 0.2,
    fairPerkMultiplier: 1.0,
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
    quirkNote: "Grows tiny coastal lichen along his horn buds.",
    perkSummary: "+1.2m gull defense · inherits Mairi × Torquil grooming",
    coatHex: PALETTE.coatSiennaHex,
    woolAccentHex: PALETTE.coatGingerHex,
    glbCoatTint: PALETTE.glbTintSienna,
    glbProportion: [0.98, 0.96, 0.96] as readonly [number, number, number],
    hornStyle: "calfBuds" as const,
    scale: 0.76,
    hornSpan: 0.56,
    fringeLength: 0.98,
    baseValue: 26,
    startingFriendliness: 28,
    seaweedAffinity: 1.15,
    gullChaseBonus: 1.2,
    calmRadiusBonus: 0.25,
    fairPerkMultiplier: 1.04,
    lineageInheritance: 0.44,
    farmHomeX: -0.9,
    farmHomeZ: -31.8,
    homeX: -2.8,
    homeZ: -1.8,
    speed: 3.55,
  },
  peatling: {
    name: "Peatling",
    generation: 2 as const,
    parents: ["mairi", "torquil"] as readonly string[],
    quirkTitle: "Tide-Staring",
    quirkNote: "Counts every breaking wave aloud in deadpan.",
    perkSummary: "+8% Fair multiplier · inherits Mairi × Torquil grooming",
    coatHex: PALETTE.coatHoneyHex,
    woolAccentHex: PALETTE.coatSiennaHex,
    glbCoatTint: PALETTE.glbTintWheaten,
    glbProportion: [0.96, 0.95, 0.95] as readonly [number, number, number],
    hornStyle: "calfBuds" as const,
    scale: 0.74,
    hornSpan: 0.52,
    fringeLength: 1.02,
    baseValue: 26,
    startingFriendliness: 26,
    seaweedAffinity: 1.22,
    gullChaseBonus: 0.6,
    calmRadiusBonus: 0.3,
    fairPerkMultiplier: 1.08,
    lineageInheritance: 0.48,
    farmHomeX: 2.3,
    farmHomeZ: -31.6,
    homeX: 3.4,
    homeZ: -2.2,
    speed: 3.5,
  },
  heather: {
    name: "Heather",
    generation: 3 as const,
    parents: ["bramble", "peatling"] as readonly string[],
    quirkTitle: "Wool-Titan",
    quirkNote: "Gen 3 grand-calf with twice her weight in felted fringe.",
    perkSummary: "+18% Fair multiplier · +0.85m Calm aura · cascades G1→G2→G3 pedigree",
    coatHex: PALETTE.coatCreamHex,
    woolAccentHex: PALETTE.coatHoneyHex,
    glbCoatTint: PALETTE.glbTintCream,
    glbProportion: [0.94, 0.93, 0.94] as readonly [number, number, number],
    hornStyle: "calfBuds" as const,
    scale: 0.62,
    hornSpan: 0.42,
    fringeLength: 1.18,
    baseValue: 24,
    startingFriendliness: 32,
    seaweedAffinity: 1.28,
    gullChaseBonus: 0.8,
    calmRadiusBonus: 0.85,
    fairPerkMultiplier: 1.18,
    lineageInheritance: 0.62,
    farmHomeX: 0.6,
    farmHomeZ: -30.2,
    homeX: 0.2,
    homeZ: -0.4,
    speed: 3.7,
  },
});

export type CowKind = keyof typeof COWS;
export const COW_KINDS: readonly CowKind[] = idsOf(COWS);
