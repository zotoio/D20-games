import { idsOf, table } from "@demos/core";

export type MutationKind = keyof typeof MUTATIONS;
export type BrushKind = keyof typeof BRUSHES;
export type WeirdAnomalyKind = keyof typeof WEIRD_ANOMALIES;
export type StageId = keyof typeof STAGES;

export interface MutationDef {
  readonly label: string;
  readonly shortTag: string;
  readonly summary: string;
  readonly fairMultiplier: number;
  readonly accentHex: number;
  /** Automatic wool-lightning zap radius (0 if none). */
  readonly zapRadius: number;
  readonly zapInterval: number;
  readonly zapDamage: number;
  /** Tide-treat magnet radius (0 if none). */
  readonly magnetRadius: number;
  /** Sea-mist hazard slow radius & speed multiplier. */
  readonly slowRadius: number;
  readonly slowFactor: number;
  /** Extra damage/dazzle multiplier vs Judge-o-Matic boss springs & spotlight stun. */
  readonly dazzleBossBonus: number;
  readonly dazzleRadius: number;
  /** Cloud-Fluff hover altitude (metres) & immunity to ground mower/shear blades & tide drag. */
  readonly hoverHeight: number;
  readonly groundHazardImmune: boolean;
}

/**
 * Four heritable, visually rendered weird Highland cow lineage mutations.
 * Inherited & stackable across Gen 1 -> Gen 2 -> Gen 3+ calves!
 */
export const MUTATIONS = table({
  staticPuffball: {
    label: "Static Puffball Coat",
    shortTag: "STATIC",
    summary: "Statically-charged wool halo that casually electrocutes trespassing lawnware",
    fairMultiplier: 1.24,
    accentHex: 0x74c6ff,
    zapRadius: 4.6,
    zapInterval: 2.1,
    zapDamage: 1,
    magnetRadius: 0,
    slowRadius: 0,
    slowFactor: 1,
    dazzleBossBonus: 1,
    dazzleRadius: 0,
    hoverHeight: 0,
    groundHazardImmune: false,
  },
  kelpCrown: {
    label: "Kelp-Crowned Mystic",
    shortTag: "KELP",
    summary: "Soggy emerald sea-kelp tiara; magnetises tide buns and shrouds rivals in damp confusion",
    fairMultiplier: 1.22,
    accentHex: 0x2fd68e,
    zapRadius: 0,
    zapInterval: 99,
    zapDamage: 0,
    magnetRadius: 6.4,
    slowRadius: 5.8,
    slowFactor: 0.56,
    dazzleBossBonus: 1,
    dazzleRadius: 0,
    hoverHeight: 0,
    groundHazardImmune: false,
  },
  braidedBangs: {
    label: "Braided Show-Bangs",
    shortTag: "BRAIDED",
    summary: "Unreasonably regal braided fringe with brass bell tassels (1.5x Fair Value; blinds snobbish judges)",
    fairMultiplier: 1.5,
    accentHex: 0xecc452,
    zapRadius: 0,
    zapInterval: 99,
    zapDamage: 0,
    magnetRadius: 0,
    slowRadius: 0,
    slowFactor: 1,
    dazzleBossBonus: 1.5,
    dazzleRadius: 8.2,
    hoverHeight: 0,
    groundHazardImmune: false,
  },
  cloudLevitator: {
    label: "Cloud-Fluff Levitator",
    shortTag: "CLOUD",
    summary: "So aggressively fluffy she hovers above the turf, serenely ignoring mower blades and gravity",
    fairMultiplier: 1.32,
    accentHex: 0xf4eee2,
    zapRadius: 0,
    zapInterval: 99,
    zapDamage: 0,
    magnetRadius: 0,
    slowRadius: 0,
    slowFactor: 1,
    dazzleBossBonus: 1,
    dazzleRadius: 0,
    hoverHeight: 0.44,
    groundHazardImmune: true,
  },
});

export const MUTATION_KINDS: readonly MutationKind[] = idsOf(MUTATIONS);

export interface BrushDef {
  readonly hotkey: 1 | 2 | 3;
  readonly label: string;
  readonly shortLabel: string;
  readonly note: string;
  readonly groomMult: number;
  readonly friendlinessMult: number;
  /** Extra AoE sweep radius to detangle multiple nearby cows at once (0 = single target). */
  readonly wideSweepRadius: number;
  /** Static spark burst & charge boost (grants / supercharges Static Puffball halos!). */
  readonly staticChargeBoost: number;
  /** Chance per brush stroke to fling a fresh salted kelp treat nearby. */
  readonly kelpFlingChance: number;
  /** Preferred weird mutation rolled when this brush awakens a mutation on a fully fluffed cow. */
  readonly favoredMutation: MutationKind | null;
  readonly handleHex: number;
  readonly bristleHex: number;
  readonly accentHex: number;
}

/** Three swappable weird tactile brushes (hotkeys 1 / 2 / 3). */
export const BRUSHES = table({
  oakBoar: {
    hotkey: 1 as const,
    label: "Oiled-Oak Boar Brush",
    shortLabel: "1: Oak Boar",
    note: "Honest oiled-oak boar bristles; classic parting, golden lint & Braided Show-Bangs shine",
    groomMult: 1.0,
    friendlinessMult: 1.0,
    wideSweepRadius: 0,
    staticChargeBoost: 0,
    kelpFlingChance: 0,
    favoredMutation: "braidedBangs" as const,
    handleHex: 0x5c3e26,
    bristleHex: 0xd9c29c,
    accentHex: 0xecc452,
  },
  amberStatic: {
    hotkey: 2 as const,
    label: "Amber Static Comb",
    shortLabel: "2: Amber Static",
    note: "Statically irresponsible amber comb; supercharges wool-lightning halos at 60 fps",
    groomMult: 0.92,
    friendlinessMult: 1.05,
    wideSweepRadius: 0,
    staticChargeBoost: 1.0,
    kelpFlingChance: 0,
    favoredMutation: "staticPuffball" as const,
    handleHex: 0xd98a2b,
    bristleHex: 0x74c6ff,
    accentHex: 0x74c6ff,
  },
  driftwoodKelp: {
    hotkey: 3 as const,
    label: "Driftwood Kelp-Whisk",
    shortLabel: "3: Kelp-Whisk",
    note: "Salt-bleached kelp-whisk; detangles neighbouring cows at once & flings questionable sea-buns",
    groomMult: 0.86,
    friendlinessMult: 0.95,
    wideSweepRadius: 4.9,
    staticChargeBoost: 0,
    kelpFlingChance: 0.65,
    favoredMutation: "kelpCrown" as const,
    handleHex: 0x7d6e58,
    bristleHex: 0x3b8c64,
    accentHex: 0x2fd68e,
  },
});

export const BRUSH_KINDS: readonly BrushKind[] = idsOf(BRUSHES);

export interface WeirdAnomalyDef {
  readonly label: string;
  readonly summary: string;
  readonly tintHex: number;
  readonly tideTreatBoost: number;
  readonly buoyCount: number;
  readonly zapBoost: number;
  readonly angerBoost: number;
  readonly gullSquadron: boolean;
  readonly gullSpeedMult: number;
  readonly mowerSpeedMult: number;
  readonly spawnRateMult: number;
}

/** Weird Tide Events (Stage 3) and escalating Endless Weird Mode anomalies (Stage 5). */
export const WEIRD_ANOMALIES = table({
  biolumKelp: {
    label: "Bioluminescent Kelp Surge",
    summary: "Suspiciously luminous sea-treats & rolling red drift-buoys wash ashore!",
    tintHex: 0x2fd68e,
    tideTreatBoost: 2.2,
    buoyCount: 3,
    zapBoost: 1.0,
    angerBoost: 1.0,
    gullSquadron: false,
    gullSpeedMult: 1.0,
    mowerSpeedMult: 1.0,
    spawnRateMult: 1.0,
  },
  staticFog: {
    label: "Static Wool Fog",
    summary: "Every wool fibre stands straight up — Static halos overdrive & Anger builds faster!",
    tintHex: 0x74c6ff,
    tideTreatBoost: 1.0,
    buoyCount: 0,
    zapBoost: 1.75,
    angerBoost: 1.4,
    gullSquadron: false,
    gullSpeedMult: 1.0,
    mowerSpeedMult: 1.0,
    spawnRateMult: 1.15,
  },
  gullEclipse: {
    label: "Gull Eclipse",
    summary: "A disciplined V-formation of Kleptomaniac Gulls descends for your snacks & fringes!",
    tintHex: 0xf4eee2,
    tideTreatBoost: 1.15,
    buoyCount: 0,
    zapBoost: 1.0,
    angerBoost: 1.15,
    gullSquadron: true,
    gullSpeedMult: 1.38,
    mowerSpeedMult: 1.0,
    spawnRateMult: 1.05,
  },
  turboBrass: {
    label: "Turbo Brass Armada",
    summary: "Over-caffeinated Brass Leaf-Blowers & Hedge-Shears invade in dubious formation!",
    tintHex: 0xd99b38,
    tideTreatBoost: 1.0,
    buoyCount: 1,
    zapBoost: 1.1,
    angerBoost: 1.25,
    gullSquadron: false,
    gullSpeedMult: 1.0,
    mowerSpeedMult: 1.25,
    spawnRateMult: 1.45,
  },
});

export const WEIRD_ANOMALY_KINDS: readonly WeirdAnomalyKind[] = idsOf(WEIRD_ANOMALIES);

export interface StageDef {
  readonly index: number;
  readonly numberLabel: string;
  readonly name: string;
  readonly subtitle: string;
  readonly description: string;
  readonly hasFarmIntro: boolean;
  readonly isEndless: boolean;
  readonly hasBoss: boolean;
  readonly patchesGoal: number;
  readonly minFairValueGoal: number;
  readonly tideDeadlineSec: number;
  readonly enableLeafBlower: boolean;
  readonly enableHedgeShears: boolean;
  readonly enableTideEvents: boolean;
  readonly enableGullSquadron: boolean;
  readonly maxActiveMowers: number;
  readonly mowerSpawnInterval: number;
  readonly rivalStartingScore: number;
  readonly startingMutationCount: number;
}

/** Full 5-stage campaign + Endless Weird Mode. */
export const STAGES = table({
  croft_dawn: {
    index: 0,
    numberLabel: "Stage 1",
    name: "Croft Dawn",
    subtitle: "Morning Fringe Emergency & Early Tin Mowers",
    description:
      "Part tangled wool at the croft, awaken your first questionable coastal mutation, mend 8 meadow scars, and march north before the tide.",
    hasFarmIntro: true,
    isEndless: false,
    hasBoss: false,
    patchesGoal: 8,
    minFairValueGoal: 145,
    tideDeadlineSec: 175,
    enableLeafBlower: false,
    enableHedgeShears: false,
    enableTideEvents: false,
    enableGullSquadron: false,
    maxActiveMowers: 3,
    mowerSpawnInterval: 11.5,
    rivalStartingScore: 55,
    startingMutationCount: 0,
  },
  coastal_pasture: {
    index: 1,
    numberLabel: "Stage 2",
    name: "Coastal Pasture",
    subtitle: "Rogue Brass Leaf-Blowers & Clacking Hedge-Shears",
    description:
      "Outwit swirling brass leaf-blower buggies and mechanical hedge-shears obsessed with ruining your cows' prized fringes.",
    hasFarmIntro: false,
    isEndless: false,
    hasBoss: false,
    patchesGoal: 8,
    minFairValueGoal: 205,
    tideDeadlineSec: 185,
    enableLeafBlower: true,
    enableHedgeShears: true,
    enableTideEvents: false,
    enableGullSquadron: false,
    maxActiveMowers: 4,
    mowerSpawnInterval: 9.6,
    rivalStartingScore: 78,
    startingMutationCount: 1,
  },
  tidal_beach: {
    index: 2,
    numberLabel: "Stage 3",
    name: "Tidal Beach",
    subtitle: "Weird Tide Surges, Drift-Buoys & Kleptomaniac Gulls",
    description:
      "Harvest bioluminescent sea-treats, sidestep rolling red buoys, and launch V-formation gull squadrons with Synchronized Moo Shockwaves.",
    hasFarmIntro: false,
    isEndless: false,
    hasBoss: false,
    patchesGoal: 8,
    minFairValueGoal: 255,
    tideDeadlineSec: 190,
    enableLeafBlower: true,
    enableHedgeShears: true,
    enableTideEvents: true,
    enableGullSquadron: true,
    maxActiveMowers: 4,
    mowerSpawnInterval: 9.2,
    rivalStartingScore: 95,
    startingMutationCount: 2,
  },
  fair_championship: {
    index: 3,
    numberLabel: "Stage 4 · BOSS",
    name: "Golden Bell Championship",
    subtitle: "Boss: Lord Archibald's Judge-o-Matic Carriage",
    description:
      "Dethrone Lord Archibald's velvet-hatted tartan judging contraption! Dodge monocle spotlights & red disqualification ribbons and snap all 6 brass springs.",
    hasFarmIntro: false,
    isEndless: false,
    hasBoss: true,
    patchesGoal: 5,
    minFairValueGoal: 220,
    tideDeadlineSec: 210,
    enableLeafBlower: true,
    enableHedgeShears: true,
    enableTideEvents: true,
    enableGullSquadron: false,
    maxActiveMowers: 3,
    mowerSpawnInterval: 11.0,
    rivalStartingScore: 110,
    startingMutationCount: 2,
  },
  endless_weird: {
    index: 4,
    numberLabel: "Stage 5 · ENDLESS",
    name: "Endless Weird Mode",
    subtitle: "Escalating Coastal Anomalies & Pedigree Hall of Fame",
    description:
      "Endure escalating waves of Static Wool Fog, Gull Eclipses, Kelp Surges & Turbo Brass Armadas to immortalise your weirdest lineage.",
    hasFarmIntro: false,
    isEndless: true,
    hasBoss: false,
    patchesGoal: 999,
    minFairValueGoal: 0,
    tideDeadlineSec: 9999,
    enableLeafBlower: true,
    enableHedgeShears: true,
    enableTideEvents: true,
    enableGullSquadron: true,
    maxActiveMowers: 5,
    mowerSpawnInterval: 8.2,
    rivalStartingScore: 90,
    startingMutationCount: 2,
  },
});

export const STAGE_IDS: readonly StageId[] = idsOf(STAGES);

/** Boss definition for Stage 4: Lord Archibald's Judge-o-Matic Carriage. */
export const JUDGE_BOSS = {
  name: "Lord Archibald's Judge-o-Matic",
  maxSprings: 6,
  radius: 2.55,
  patrolSpeed: 2.6,
  spotlightRange: 10.8,
  spotlightHalfAngle: 0.34,
  spotlightSweepSpeed: 0.95,
  ribbonCooldown: 3.3,
  ribbonSpeed: 10.4,
  ribbonRange: 14.0,
  ribbonRadius: 0.65,
  springBonusScore: 95,
  defeatBonusScore: 420,
  taunts: [
    "DISQUALIFIED FOR EXCESSIVE FLUFF!",
    "UNLICENSED SEA-KELP TIARA DETECTED!",
    "PREPOSTEROUSLY SYMMETRICAL BANGS!",
    "THAT CALF IS LEVITATING — ILLEGAL!",
    "MY MONOCLE! MY IMPORTED BRASS COILS!",
    "UNTHINKABLE! RING THE GOLDEN BELL, THEN!",
  ] as readonly string[],
} as const;

export const BLOOM_CALF_NAMES: readonly string[] = [
  "Thistle",
  "Kelpie",
  "Barnaby",
  "Lichen",
];
