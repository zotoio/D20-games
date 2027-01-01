import type { CircuitId } from "./circuits.ts";
import type { CraftId } from "./crafts.ts";
import { type ComfortId, type EffectLevels, startLevels } from "./effects.ts";

/** What the player has chosen, kept between visits. Camera steering is left out on purpose: it is asked for every time. */
export interface Settings {
  comfort: ComfortId;
  levels: EffectLevels;
  volume: number;
  muted: boolean;
  circuit: CircuitId;
  craft: CraftId;
  /** What was typed as a seed for each circuit. Empty means the circuit's own. */
  seeds: Record<CircuitId, string>;
  /** Experimental Blood WebAssembly. Off unless the player turns it on. */
  bloodWasm: boolean;
}

export const SEED_LENGTH = 24;

export const firstSettings = (comfort: ComfortId): Settings => ({
  comfort,
  levels: startLevels(comfort),
  volume: 0.7,
  muted: false,
  circuit: "canyon",
  craft: "halcyon",
  seeds: { canyon: "", mirage: "", astral: "" },
  bloodWasm: false,
});
