import { computeDuckingFactor } from "@demos/audio";
import { clamp01 } from "@demos/core";

/** −12 dB from the old `out * sea * 0.5` waterline bed. */
export const OCEAN_BED = 0.5 * 10 ** (-12 / 20);

/** Full surf inside this range of the waterline. */
export const OCEAN_FULL_M = 15;
/** Equal-power fade reaches silence here. */
export const OCEAN_SILENT_M = 72;

export interface OceanMixInput {
  sea: number;
  under: number;
  engineEnergy: number;
  transientDuck: number;
  voiceActive: boolean;
  occlusion?: number;
}

export interface OceanMix {
  gain: number;
  cutoffHz: number;
}

/** Equal-power shoreline curve: 1 within 15 m, 0 by ~72 m. */
export function oceanDistanceGain(distanceM: number): number {
  const d = Math.max(0, distanceM);
  if (d <= OCEAN_FULL_M) return 1;
  if (d >= OCEAN_SILENT_M) return 0;
  const t = (d - OCEAN_FULL_M) / (OCEAN_SILENT_M - OCEAN_FULL_M);
  return Math.cos(t * Math.PI * 0.5);
}

/** Cliffs and height above the sea take more of the surf away. */
export function oceanCliffGain(heightAboveSea: number): number {
  const h = Math.max(0, heightAboveSea);
  if (h <= 2.2) return 1;
  return clamp01(1 - (h - 2.2) / 26);
}

/** Waterline presence from shore distance, cliff height, biome carry, and city occlusion. */
export function oceanPresence(distanceM: number, heightAboveSea: number, biomeSea: number, occlusion = 0): number {
  return oceanDistanceGain(distanceM) * oceanCliffGain(heightAboveSea) * clamp01(biomeSea) * (1 - 0.7 * clamp01(occlusion));
}

/** Ocean bus gain and distance low-pass. Vehicles, gunfire and speech duck the bed. */
export function oceanMix(input: OceanMixInput): OceanMix {
  const presence = clamp01(input.sea);
  const occlusion = clamp01(input.occlusion ?? 0);
  const foreground = Math.max(input.transientDuck, input.engineEnergy * 0.72);
  const duck = Math.min(computeDuckingFactor(foreground, 11), input.voiceActive ? 0.32 : 1);
  const gain = (1 - clamp01(input.under)) * presence * OCEAN_BED * duck;
  const cutoffHz = (780 + presence * 6400) * (1 - 0.55 * occlusion);
  return { gain, cutoffHz };
}
