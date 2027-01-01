import { computeDuckingFactor } from "@demos/audio";
import { clamp01 } from "@demos/core";

/** −12 dB from the old `out * sea * 0.5` waterline bed. */
export const OCEAN_BED = 0.5 * 10 ** (-12 / 20);

export interface OceanMixInput {
  sea: number;
  under: number;
  engineEnergy: number;
  transientDuck: number;
  voiceActive: boolean;
}

export interface OceanMix {
  gain: number;
  cutoffHz: number;
}

/** Waterline presence: full at the shore, almost gone a few metres inland or uphill. */
export function oceanPresence(heightAboveSea: number, biomeSea: number): number {
  const waterline = clamp01(1 - Math.max(0, heightAboveSea) / 3.4);
  return waterline * waterline * clamp01(biomeSea);
}

/** Ocean bus gain and distance low-pass. Vehicles, gunfire and speech duck the bed. */
export function oceanMix(input: OceanMixInput): OceanMix {
  const presence = clamp01(input.sea);
  const foreground = Math.max(input.transientDuck, input.engineEnergy * 0.72);
  const duck = Math.min(computeDuckingFactor(foreground, 11), input.voiceActive ? 0.32 : 1);
  const gain = (1 - clamp01(input.under)) * presence * OCEAN_BED * duck;
  const cutoffHz = 780 + presence * 6400;
  return { gain, cutoffHz };
}
