import { begin, type Campaign } from "@demos/campaign";
import { hashString, SeededRng } from "@demos/core";
import { CIRCUIT_IDS, CIRCUITS, type CircuitId } from "./circuits.ts";
import { DIMENSION_IDS, DIMENSIONS } from "./dimensions.ts";
import { UPGRADE_IDS, type UpgradeId } from "./shop.ts";

export type Tour = Campaign<UpgradeId>;
export const freshTour = (seed: number): Tour => begin(seed, UPGRADE_IDS);

/** One race of a phase. The next one starts at the line, without stopping, for whoever wins it. */
export interface StageDef {
  name: string;
  laps: number;
  /** The place that wins it. */
  goal: number;
  /** Share of extra pace the rivals have. */
  edge: number;
  /** Chance that someone who was hurled or swallowed comes back angry. */
  wrath: number;
}
export const STAGES: readonly StageDef[] = [
  { name: "Opening", laps: 1, goal: 3, edge: -0.02, wrath: 0.5 },
  { name: "Hunt", laps: 2, goal: 2, edge: 0, wrath: 0.7 },
  { name: "Crown", laps: 2, goal: 1, edge: 0.01, wrath: 0.9 },
];

/** What each further phase adds to the pace of the rivals and to their temper, and where that stops. */
const HARDER = { edge: 0.008, most: 0.04, wrath: 0.05 } as const;
export const stageOf = (phase: number, stage: number): StageDef => {
  const s = STAGES[Math.min(STAGES.length - 1, Math.max(0, stage))]!;
  return { ...s, edge: s.edge + Math.min(HARDER.most, phase * HARDER.edge), wrath: Math.min(1, s.wrath + phase * HARDER.wrath) };
};

export interface PhaseDef {
  circuit: CircuitId;
  seed: number;
  name: string;
}
/** Where a phase is raced. The first three are the circuits as they come, and after that every one has a road of its own. */
export function phaseOf(seed: number, phase: number): PhaseDef {
  const circuit = CIRCUIT_IDS[phase % CIRCUIT_IDS.length]!;
  const rng = new SeededRng(hashString(`${seed}/phase ${phase}`));
  return { circuit, seed: phase < CIRCUIT_IDS.length ? CIRCUITS[circuit].seed : rng.int(1, 999_999_999), name: DIMENSIONS[rng.pick(DIMENSION_IDS)].name };
}
