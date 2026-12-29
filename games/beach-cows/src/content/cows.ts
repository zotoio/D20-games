import { idsOf } from "@demos/core";

export interface CowDef {
  readonly name: string;
  /** Farmyard breakfast anchor, in metres. */
  readonly farmHomeX: number;
  readonly farmHomeZ: number;
  /** Beach grazing anchor, in metres. */
  readonly homeX: number;
  readonly homeZ: number;
  /** Starting hunger level (0..100). */
  readonly startHunger: number;
  /** Hunger lost per second during the beach contest. */
  readonly drainPerSecond: number;
  /** Hunger drain multiplier during the calm farmyard intro (keeps tutorial forgiving). */
  readonly introDrainFactor: number;
  /** Calm grazing walk speed, in m/s. */
  readonly grazeSpeed: number;
  /** Defensive chase speed when pursuing a seagull, in m/s. */
  readonly chaseSpeed: number;
  /** Radius within which the cow spots a food-stealing seagull, in metres. */
  readonly gullDetectRadius: number;
  /** Grey-box coat base colour (hex). */
  readonly coatColor: number;
  /** Grey-box patch colour (hex). */
  readonly patchColor: number;
}

/** Three cows: farm breakfast above the coast, then the Seaside Fair beach contest. */
export const COWS = {
  buttercup: {
    name: "Buttercup",
    farmHomeX: -4.5,
    farmHomeZ: -31.5,
    homeX: -8.5,
    homeZ: -2.2,
    startHunger: 78,
    drainPerSecond: 2.15,
    introDrainFactor: 0.35,
    grazeSpeed: 2.4,
    chaseSpeed: 9.2,
    gullDetectRadius: 10.5,
    coatColor: 0xf4efe6,
    patchColor: 0x3a3430,
  },
  clover: {
    name: "Clover",
    farmHomeX: 0.2,
    farmHomeZ: -30.2,
    homeX: 0,
    homeZ: -4.2,
    startHunger: 84,
    drainPerSecond: 2.05,
    introDrainFactor: 0.35,
    grazeSpeed: 2.3,
    chaseSpeed: 9.0,
    gullDetectRadius: 10.5,
    coatColor: 0xeee4d3,
    patchColor: 0x7c5030,
  },
  barnaby: {
    name: "Barnaby",
    farmHomeX: 4.8,
    farmHomeZ: -31.2,
    homeX: 8.5,
    homeZ: -2.0,
    startHunger: 80,
    drainPerSecond: 2.1,
    introDrainFactor: 0.35,
    grazeSpeed: 2.5,
    chaseSpeed: 9.4,
    gullDetectRadius: 10.5,
    coatColor: 0xeae7e0,
    patchColor: 0x4c4c48,
  },
} as const satisfies Record<string, CowDef>;

export type CowKind = keyof typeof COWS;
export const COW_KINDS: readonly CowKind[] = idsOf(COWS);
