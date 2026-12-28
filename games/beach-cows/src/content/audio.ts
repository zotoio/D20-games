import type { ActionDef } from "@demos/audio";

/** Musical actions routed through `@demos/audio` `MusicalActionBus` and `LiveSession`. */
export const BEACH_ACTIONS = {
  pickup: { notes: [0, 4], octave: 3, grid: 0.5, late: 25, phrase: "pickup", energy: { chain: 0.16 } },
  feed: { notes: [0, 2, 4, 7], octave: 3, grid: 0.5, late: 28, phrase: "pickup", energy: { chain: 0.32 } },
  seaweedFeed: { notes: [0, 4, 7, 11], octave: 3, grid: 0.5, late: 28, phrase: "warp", energy: { chain: 0.45, fire: 0.15 } },
  brush: { notes: [2, 4, 7], octave: 3, grid: 0.5, late: 22, phrase: "pickup", energy: { chain: 0.24 } },
  calfBorn: { notes: [0, 4, 7, 9, 12], octave: 3, grid: 0.5, late: 30, phrase: "warp", energy: { chain: 0.65 } },
  dash: { notes: [4, 7], octave: 2, grid: 0.5, late: 18, phrase: "boost", energy: { chain: 0.18 } },
  cowChase: { notes: [0, 4, 7], octave: 2, grid: 0.5, late: 25, phrase: "accel", energy: { chain: 0.25, fire: 0.15 } },
  gullSteal: { notes: [6, 3], octave: 3, grid: 0.5, late: 20, phrase: "brake", energy: { impact: 0.2 } },
  tideWash: { notes: [4, 2, 0], octave: 2, grid: 1, late: 35, phrase: "brake", energy: { impact: 0.18 } },
  shotgunWarn: { notes: [6, 7], octave: 2, grid: 0.5, late: 20, phrase: "shoot", energy: { fire: 0.35 } },
  shotgunBlast: { notes: [0, 4], octave: 0, grid: 0.5, late: 15, phrase: "shatter", energy: { impact: 0.75, fire: 0.35 } },
  playerHit: { notes: [0, 3], octave: 1, grid: 0.5, late: 0, phrase: "hit", energy: { impact: 0.9 } },
  cowLost: { notes: [4, 2, 0], octave: 1, grid: 1, late: 30, phrase: "brake", energy: { impact: 0.6 } },
  roundWin: { notes: [0, 2, 4, 7, 9, 11], octave: 3, grid: 0.5, late: 30, phrase: "warp", energy: { chain: 0.9 } },
  roundLose: { notes: [4, 3, 2, 0], octave: 1, grid: 1, late: 30, phrase: "brake", energy: { impact: 0.7 } },
} as const satisfies Record<string, ActionDef>;

export type BeachActionId = keyof typeof BEACH_ACTIONS;
