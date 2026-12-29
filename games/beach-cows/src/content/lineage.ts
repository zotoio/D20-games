import { clamp, idsOf, type SeededRng } from "@demos/core";

export interface LineageTraitDef {
  readonly label: string;
  readonly summary: string;
  readonly valueFactor: number;
  readonly friendshipGainFactor: number;
  readonly glossGainFactor: number;
  readonly feedScoreFactor: number;
  readonly chaseRangeFactor: number;
  readonly badgeColor: string;
}

/** Data-driven inheritable lineage traits shared across generations. */
export const LINEAGE_TRAITS = {
  silkyCoat: {
    label: "Silky Coat",
    summary: "Gains show-ring gloss faster when brushed",
    valueFactor: 1.18,
    friendshipGainFactor: 1.1,
    glossGainFactor: 1.38,
    feedScoreFactor: 1.05,
    chaseRangeFactor: 1.0,
    badgeColor: "#f3d58d",
  },
  warmHeart: {
    label: "Warm Heart",
    summary: "Builds deep friendship faster from every brush",
    valueFactor: 1.16,
    friendshipGainFactor: 1.38,
    glossGainFactor: 1.12,
    feedScoreFactor: 1.08,
    chaseRangeFactor: 1.0,
    badgeColor: "#f5a7b8",
  },
  boldChaser: {
    label: "Bold Chaser",
    summary: "Spots and chases seagulls from farther away",
    valueFactor: 1.14,
    friendshipGainFactor: 1.08,
    glossGainFactor: 1.04,
    feedScoreFactor: 1.04,
    chaseRangeFactor: 1.28,
    badgeColor: "#8ed8f8",
  },
  seaweedGourmet: {
    label: "Seaweed Gourmet",
    summary: "Awards extra Seaside Fair score on every meal",
    valueFactor: 1.2,
    friendshipGainFactor: 1.08,
    glossGainFactor: 1.08,
    feedScoreFactor: 1.26,
    chaseRangeFactor: 1.0,
    badgeColor: "#8be0a4",
  },
  velvetFringe: {
    label: "Velvet Fringe",
    summary: "Shaggy bangs part effortlessly into instant coastal shades",
    valueFactor: 1.26,
    friendshipGainFactor: 1.18,
    glossGainFactor: 1.48,
    feedScoreFactor: 1.06,
    chaseRangeFactor: 1.02,
    badgeColor: "#ff9ed2",
  },
  surfRoyalty: {
    label: "Surf Royalty",
    summary: "Born for the runway — charms fair judges and scares gulls",
    valueFactor: 1.32,
    friendshipGainFactor: 1.24,
    glossGainFactor: 1.22,
    feedScoreFactor: 1.24,
    chaseRangeFactor: 1.22,
    badgeColor: "#6bf0e8",
  },
  goldenPedigree: {
    label: "Golden Pedigree",
    summary: "Prized multi-generation champion bloodline",
    valueFactor: 1.42,
    friendshipGainFactor: 1.28,
    glossGainFactor: 1.32,
    feedScoreFactor: 1.22,
    chaseRangeFactor: 1.16,
    badgeColor: "#ffd452",
  },
} as const satisfies Record<string, LineageTraitDef>;

export type LineageTraitId = keyof typeof LINEAGE_TRAITS;
export const LINEAGE_TRAIT_IDS: readonly LineageTraitId[] = idsOf(LINEAGE_TRAITS);

export interface LineageRecord {
  readonly id: string;
  readonly name: string;
  readonly generation: number;
  readonly parentIds: [string, string] | null;
  readonly trait: LineageTraitId;
  readonly coatColor: number;
  readonly patchColor: number;
  readonly friendship: number;
  readonly gloss: number;
  readonly value: number;
  readonly isCalf: boolean;
}

export const CALF_NAMES: readonly string[] = [
  "Sir Moomalot",
  "Duchess Kelp",
  "Captain Fringe",
  "Loch Fizz",
  "Tartan Wave",
  "Biscuit McFluff",
  "Baroness Gloss",
  "Pebble",
  "Lord Bramble",
  "Scone",
  "Marigold",
  "Barnacle Bob",
  "Pip",
  "Sunny",
];

/** Witty Seaside Fair judge's verdict for the victory card based on grooming & lineage feats. */
export function fairJudgeVerdict(herdValue: number, calvesBorn: number, brushStrokes: number): string {
  if (herdValue >= 2800 && calvesBorn >= 2) {
    return "Judge's Verdict: \"Unreasonably glossy bangs. The shades stay on. Best in Beach.\"";
  }
  if (brushStrokes >= 8) {
    return "Judge's Verdict: \"Mirror-finish Highland fringe. Several seagulls wept.\"";
  }
  if (calvesBorn >= 1) {
    return "Judge's Verdict: \"A tartan-clad heir on the sand? Instant Seaside Fair legend.\"";
  }
  return "Judge's Verdict: \"Impeccable coastal moo-mentum. Ring the Golden Bell!\"";
}

/** Computes fair-market Gold value from base value, friendship, coat gloss, generation, and trait. */
export function computeCowValue(params: {
  readonly baseValue: number;
  readonly friendship: number;
  readonly gloss: number;
  readonly generation: number;
  readonly trait: LineageTraitId;
}): number {
  const def = LINEAGE_TRAITS[params.trait];
  const f = clamp(params.friendship, 0, 100) / 100;
  const g = clamp(params.gloss, 0, 1);
  const gen = Math.max(1, params.generation);
  const friendshipMult = 1 + f * 1.85;
  const glossMult = 1 + g * 0.65;
  const genMult = 1 + (gen - 1) * 0.35;
  return Math.round(params.baseValue * friendshipMult * glossMult * genMult * def.valueFactor);
}

/** Deterministic RGB blend between two hex coat colours with subtle natural variation. */
export function blendHexColor(a: number, b: number, t: number): number {
  const k = clamp(t, 0, 1);
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

/** Deterministically breeds a calf lineage record inheriting friendship, gloss, coat, and traits from two parents. */
export function breedCalfRecord(params: {
  readonly rng: SeededRng;
  readonly parentA: LineageRecord;
  readonly parentB: LineageRecord;
  readonly existingNames: ReadonlySet<string>;
  readonly baseValue: number;
  readonly calfIndex: number;
}): LineageRecord {
  const { rng, parentA, parentB, existingNames, baseValue, calfIndex } = params;
  const generation = Math.min(12, Math.max(parentA.generation, parentB.generation) + 1);
  const available = CALF_NAMES.filter((n) => !existingNames.has(n));
  const baseName = available.length > 0 ? rng.pick(available) : `${rng.pick(CALF_NAMES)} ${generation}`;

  const avgFriendship = (parentA.friendship + parentB.friendship) * 0.5;
  const avgGloss = (parentA.gloss + parentB.gloss) * 0.5;
  const inheritedFriendship = clamp(Math.round(avgFriendship * 0.62 + rng.range(4, 10)), 28, 86);
  const inheritedGloss = clamp(Number((avgGloss * 0.58 + 0.12).toFixed(2)), 0.18, 0.85);

  let trait: LineageTraitId;
  if (avgFriendship >= 82 || generation >= 3) {
    trait = "goldenPedigree";
  } else if (avgGloss >= 0.72 && rng.next() < 0.45) {
    trait = "velvetFringe";
  } else if (parentA.trait !== parentB.trait && rng.next() < 0.45) {
    trait = rng.next() < 0.55 ? "surfRoyalty" : "seaweedGourmet";
  } else {
    trait = rng.next() < 0.5 ? parentA.trait : parentB.trait;
  }

  const coatColor = blendHexColor(parentA.coatColor, parentB.coatColor, rng.range(0.3, 0.7));
  const patchColor = blendHexColor(parentA.patchColor, parentB.patchColor, rng.range(0.25, 0.75));
  const value = computeCowValue({
    baseValue,
    friendship: inheritedFriendship,
    gloss: inheritedGloss,
    generation,
    trait,
  });

  return {
    id: `gen${generation}-calf-${calfIndex}`,
    name: baseName,
    generation,
    parentIds: [parentA.id, parentB.id],
    trait,
    coatColor,
    patchColor,
    friendship: inheritedFriendship,
    gloss: inheritedGloss,
    value,
    isCalf: true,
  };
}
