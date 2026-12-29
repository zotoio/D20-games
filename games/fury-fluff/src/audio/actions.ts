import { type ActionDef, type MusicSeed, musicSeed } from "@demos/audio";

/** Deterministic track identity for Fury Fluff's meadow soundtrack. */
export function createMeadowMusicSeed(seed: number): MusicSeed {
  return musicSeed(`fury-fluff-meadow-${seed}`, {
    key: "meadow",
    bpm: [120, 130],
    root: [36, 41],
    modes: ["mixolydian", "lydian", "dorian"],
    groove: "four",
  });
}

/** Gameplay actions mapped onto musical chord degrees, rhythm pockets, and live phrase loop slots. */
export const FLUFF_ACTIONS = {
  pickup: {
    notes: [4, 7, 9, 11],
    octave: 3,
    cycle: true,
    grid: 0.5,
    late: 26,
    phrase: "pickup",
    energy: { chain: 0.25 },
  },
  plant: {
    notes: [0, 4, 7, 11],
    octave: 2,
    grid: 0.5,
    late: 32,
    phrase: "warp",
    energy: { chain: 0.45 },
  },
  dodge: {
    notes: [2, 7, 9],
    octave: 2,
    cycle: true,
    grid: 0.5,
    late: 24,
    phrase: "accel",
    energy: { chain: 0.3, fire: 0.15 },
  },
  taunt: {
    notes: [7, 11],
    octave: 3,
    grid: 0.5,
    late: 26,
    phrase: "shoot",
    energy: { fire: 0.28 },
  },
  puffCharge: {
    notes: [0, 4, 7],
    octave: 1,
    grid: 0.5,
    late: 22,
    phrase: "boost",
    energy: { fire: 0.55, impact: 0.65, chain: 0.4 },
  },
  mowerBonk: {
    notes: [0, 7, 14],
    octave: 1,
    grid: 0.5,
    late: 24,
    phrase: "hit",
    energy: { impact: 0.6 },
  },
  rivalCrash: {
    notes: [0, 4, 7, 11, 14],
    octave: 2,
    grid: 0.5,
    late: 24,
    phrase: "shatter",
    energy: { impact: 0.95, chain: 0.5 },
  },
  crateBreak: {
    notes: [4, 7, 9],
    octave: 2,
    grid: 0.5,
    late: 26,
    phrase: "shatter",
    energy: { impact: 0.45 },
  },
  hurt: {
    notes: [0, 1],
    octave: 1,
    grid: 1,
    late: 0,
    phrase: "brake",
    energy: { impact: 0.4 },
  },
  finalWave: {
    notes: [0, 4, 7, 11],
    octave: 1,
    grid: 1,
    late: 35,
    phrase: null,
    energy: { fire: 0.7 },
  },
  win: {
    notes: [0, 4, 7, 11, 14],
    octave: 2,
    grid: 1,
    late: 0,
    phrase: null,
    energy: { chain: 1 },
  },
  lose: {
    notes: [7, 4, 2, 0],
    octave: 1,
    grid: 1,
    late: 0,
    phrase: null,
    energy: {},
  },
} as const satisfies Record<string, ActionDef>;

export type FluffActionId = keyof typeof FLUFF_ACTIONS;
