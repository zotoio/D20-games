import type { ActionDef } from "@demos/audio";

/**
 * Everything that happens in a race, as a part in the band: which notes of the chord it takes, how far it may lean into
 * the beat, and what it adds to the player's loop. `audio/foley.ts` says what each one is made of.
 */
export const ACTS = {
  drop: { notes: [0], octave: 0, grid: 1, late: 45, phrase: null, energy: { impact: 1 } },
  // The countdown is a signal before it is music, so it never waits.
  count: { notes: [0, 7], octave: 2, grid: 1, late: 0, phrase: null, energy: {} },
  go: { notes: [0, 4, 7], octave: 3, grid: 1, late: 0, phrase: null, energy: {} },
  accel: { notes: [0, 4, 7], octave: 1, grid: 0.5, late: 25, phrase: "accel", energy: { chain: 0.12 } },
  brake: { notes: [4, 0], octave: 1, grid: 0.5, late: 25, phrase: "brake", energy: { impact: 0.1 } },
  tier: { notes: [0, 4], octave: 3, grid: 0.5, late: 30, phrase: null, energy: { chain: 0.25 } },
  boost: { notes: [7, 0], octave: 1, grid: 0.5, late: 30, phrase: "shoot", energy: { chain: 0.4, fire: 0.2 } },
  pad: { notes: [0, 7], octave: 2, grid: 0.5, late: 30, phrase: "boost", energy: { chain: 0.3 } },
  overdrive: { notes: [0, 4, 7, 11, 14], octave: 2, grid: 0.5, late: 35, phrase: "boost", energy: { chain: 1, impact: 0.6 } },
  ring: { notes: [0, 2, 4, 7, 9], octave: 3, grid: 0.5, late: 35, phrase: "warp", energy: { chain: 0.35 } },
  crystal: { notes: [7, 9, 11, 14], octave: 3, grid: 0.5, late: 28, phrase: "pickup", energy: { impact: 0.25, chain: 0.2 } },
  barrier: { notes: [0, 4, 7, 9, 11, 14], octave: 3, grid: 0.5, late: 25, phrase: "shatter", energy: { impact: 0.8 } },
  pillar: { notes: [0, 4, 7], octave: 1, cycle: true, grid: 0.5, late: 28, phrase: "shatter", energy: { impact: 0.4 } },
  gate: { notes: [0, 4, 7, 11], octave: 3, grid: 0.5, late: 30, phrase: "pickup", energy: { chain: 0.25 } },
  // Kinetic: short, low in the chord, one note at a time, so that a burst is a riff.
  shot: { notes: [0, 4, 7, 4, 0, 2, 7, 9], octave: 2, cycle: true, grid: 0.5, late: 28, phrase: "shoot", energy: { fire: 0.18 } },
  hit: { notes: [0, 4, 7], octave: 2, cycle: true, grid: 0.5, late: 25, phrase: "hit", energy: { impact: 0.3 } },
  parry: { notes: [7, 11, 14], octave: 3, grid: 0.5, late: 25, phrase: "hit", energy: { impact: 0.4, chain: 0.2 } },
  calm: { notes: [0, 4, 7, 11], octave: 2, grid: 0.5, late: 35, phrase: "hit", energy: { chain: 0.6 } },
  // Of the mind: long, high and wide.
  push: { notes: [0, 7, 11], octave: 2, grid: 0.5, late: 35, phrase: "shoot", energy: { impact: 0.6 } },
  missile: { notes: [0, 2, 7, 9], octave: 3, grid: 0.5, late: 35, phrase: "shoot", energy: { fire: 0.4 } },
  portal: { notes: [0, 7, 9, 14], octave: 1, grid: 0.5, late: 40, phrase: "warp", energy: { impact: 0.8 } },
  crash: { notes: [0, 4], octave: 0, grid: 0.5, late: 35, phrase: "hit", energy: { impact: 0.7 } },
  // A warning never waits.
  warn: { notes: [6, 4], octave: 2, grid: 1, late: 0, phrase: null, energy: {} },
  hurt: { notes: [2, 0], octave: 1, grid: 1, late: 0, phrase: null, energy: { impact: 0.3 } },
  stage: { notes: [0, 4, 7, 9, 11, 14], octave: 2, grid: 1, late: 40, phrase: null, energy: { chain: 1 } },
  buy: { notes: [0, 4, 7], octave: 3, grid: 1, late: 0, phrase: null, energy: {} },
  jump: { notes: [0, 9], octave: 1, grid: 0.5, late: 30, phrase: null, energy: { chain: 0.15 } },
  land: { notes: [7, 0], octave: 0, grid: 0.5, late: 20, phrase: null, energy: { impact: 0.2 } },
  wall: { notes: [], octave: 0, grid: 1, late: 0, phrase: null, energy: { impact: 0.15 } },
  bump: { notes: [4, 0], octave: 1, grid: 1, late: 0, phrase: null, energy: { impact: 0.15 } },
  draft: { notes: [0, 4, 9], octave: 2, grid: 1, late: 40, phrase: null, energy: { chain: 0.2 } },
  up: { notes: [4, 7], octave: 2, grid: 0.5, late: 30, phrase: null, energy: { chain: 0.1 } },
  down: { notes: [4, 2], octave: 2, grid: 0.5, late: 30, phrase: null, energy: {} },
  lap: { notes: [0, 4, 7, 11], octave: 2, grid: 1, late: 40, phrase: null, energy: { chain: 0.3 } },
  best: { notes: [4, 7, 9, 11, 14], octave: 2, grid: 1, late: 40, phrase: null, energy: { chain: 0.5 } },
  finish: { notes: [0, 4, 7, 4, 7, 11, 14], octave: 2, grid: 1, late: 40, phrase: null, energy: { chain: 0.6 } },
  tick: { notes: [0], octave: 4, grid: 1, late: 0, phrase: null, energy: {} },
  choose: { notes: [0, 4], octave: 3, grid: 1, late: 0, phrase: null, energy: {} },
} as const satisfies Record<string, ActionDef>;
export type SoundId = keyof typeof ACTS;
