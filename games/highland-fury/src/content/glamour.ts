import { coatGradeOf } from "./cows.ts";

export type GlamourTier = "none" | "shades" | "crown";

/** Maps Highland coat grades onto Beach Cows glamour tells, recast as wool-felt fair kit. */
export function glamourTierOf(groomed: number): GlamourTier {
  const grade = coatGradeOf(groomed);
  if (grade === "Golden Fleece") return "crown";
  if (grade === "Show-Fluffed") return "shades";
  return "none";
}

export function glamourLabel(tier: GlamourTier): string {
  if (tier === "crown") return "Show-Ring Crown";
  if (tier === "shades") return "Coastal Shades";
  return "";
}

/** Witty Seaside Fair judge verdict for the Golden Bell card. */
export function fairJudgeVerdict(params: {
  readonly herdValue: number;
  readonly crownedCows: number;
  readonly shadedCows: number;
  readonly mutations: number;
  readonly mooShockwaves: number;
}): string {
  if (params.crownedCows >= 2) {
    return 'Judge\'s Verdict: "Unreasonably fluffy bangs. The crown stays on. Best in Pasture."';
  }
  if (params.shadedCows >= 2) {
    return 'Judge\'s Verdict: "Coastal shades on a Highland fringe? Several seagulls wept."';
  }
  if (params.mutations >= 2) {
    return 'Judge\'s Verdict: "A tartan-clad heir with a kelp crown? Instant Seaside Fair legend."';
  }
  if (params.mooShockwaves >= 1) {
    return 'Judge\'s Verdict: "That herd moo rattled the teacups. Ring the Golden Bell!"';
  }
  if (params.herdValue >= 180) {
    return 'Judge\'s Verdict: "Impeccable coastal moo-mentum. Ring the Golden Bell!"';
  }
  return 'Judge\'s Verdict: "A tidy Highland showing. The Golden Bell is yours."';
}
