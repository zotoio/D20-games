/** Entry module compatible with Open Game Studio's `run_bots.mjs` 40-seed balance checker. */
import { bots as rawBots } from "./bots.ts";
import { createSim as createSimRaw, type BeachSim, type SimInput } from "./sim.ts";

/** Beach contest only — bots skip the farmyard intro so the 40-seed gates stay focused on core loop balance. */
export function createSim(seed: number): BeachSim {
  return createSimRaw(seed, { skipIntro: true });
}

export const bots: Record<"idle" | "careful" | "greedy", (sim: BeachSim) => SimInput> = rawBots;
