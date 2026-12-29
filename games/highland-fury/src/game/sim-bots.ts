import { bots } from "./bots.ts";
import { createSim as createBaseSim } from "./sim.ts";

/**
 * Entry point for D20 `run_bots.mjs` 40-seed balance checks.
 * Starts bots at the beach contest so `idle` faces active mowers/tide/hunger immediately
 * (while unit tests separately verify the full farmyard intro -> beach -> win flow!).
 */
export function createSim(seed: number) {
  const sim = createBaseSim(seed);
  sim.skipToBeach();
  return sim;
}

export { bots };
