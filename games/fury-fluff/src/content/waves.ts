import type { MowerKind, RivalKind } from "./entities.ts";

export interface WaveBurst {
  readonly delaySec: number;
  readonly mowers: readonly MowerKind[];
  readonly rivals: readonly RivalKind[];
}

/** Data-driven wave rosters so simulation code never hardcodes entity IDs. */
export const WAVES = {
  phase1MowerOrder: ["trimmer", "trimmer", "trimmer", "mulcher"] as readonly MowerKind[],
  phase1RivalOrder: ["grump", "bristle"] as readonly RivalKind[],
  finalWaveBursts: [
    {
      delaySec: 0,
      mowers: ["mulcher", "trimmer", "trimmer", "trimmer"],
      rivals: ["grump", "bristle"],
    },
    {
      delaySec: 16,
      mowers: ["mulcher", "trimmer", "trimmer", "trimmer"],
      rivals: ["bristle"],
    },
    {
      delaySec: 32,
      mowers: ["mulcher", "mulcher", "trimmer", "trimmer"],
      rivals: ["grump"],
    },
  ] as readonly WaveBurst[],
} as const;
