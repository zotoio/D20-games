import { clamp01 } from "@demos/core";
import { chordAt, noteOf } from "./harmony.ts";
import type { PhraseAction } from "./looper.ts";
import type { MusicSeed } from "./seed.ts";

/** One thing a player can do, as an instrument. A game keeps a table of these. */
export interface ActionDef {
  /** Scale steps above the root of the chord. 0, 2, 4, 7, 9, 11 and 14 are notes of the chord. */
  notes: readonly number[];
  octave: number;
  /** One note a time, going round, instead of all of them. For things that repeat quickly. */
  cycle?: boolean;
  /** The grid it leans towards, in sixteenths. 0.5 is a thirty-second. */
  grid: number;
  /** Longest it may wait for the grid, in milliseconds. 0 for what must never wait. */
  late: number;
  /** What it counts as in the player's loop, or null to stay out of it. */
  phrase: PhraseAction | null;
  /** What it adds to the player's energy: firing, a chain of good moves, or a blow. */
  energy: { fire?: number; chain?: number; impact?: number };
}

/** The most any action may wait, whatever its table says. Longer than this and a button feels broken. */
export const LATEST = 45;

export const RACING_ACTIONS = {
  boost: { notes: [0, 4, 7], octave: 2, grid: 0.5, late: 30, phrase: "shoot", energy: { chain: 0.4, fire: 0.2 } },
  tier: { notes: [7, 11], octave: 2, grid: 0.5, late: 30, phrase: null, energy: { chain: 0.25 } },
  warp: { notes: [0, 2, 4, 7, 9], octave: 3, grid: 0.5, late: 35, phrase: "warp", energy: { chain: 0.35 } },
  pickup: { notes: [7, 9, 11, 14], octave: 3, grid: 0.5, late: 28, phrase: "pickup", energy: { chain: 0.2 } },
  shatter: { notes: [7, 9, 11, 14], octave: 3, grid: 0.5, late: 28, phrase: "shatter", energy: { impact: 0.35, chain: 0.1 } },
  smash: { notes: [0, 4, 9, 14], octave: 2, grid: 0.5, late: 25, phrase: "shatter", energy: { impact: 0.8 } },
  jump: { notes: [0, 4], octave: 1, grid: 0.5, late: 30, phrase: null, energy: { chain: 0.15 } },
} as const satisfies Record<string, ActionDef>;

export const COMBAT_ACTIONS = {
  shot: { notes: [0, 4, 7, 4], octave: 2, cycle: true, grid: 0.5, late: 28, phrase: "shoot", energy: { fire: 0.22 } },
  burst: { notes: [0, 2, 4, 7, 9, 7], octave: 2, cycle: true, grid: 0.5, late: 25, phrase: "shoot", energy: { fire: 0.12 } },
  beam: { notes: [0, 4, 7], octave: 2, grid: 1, late: 40, phrase: "shoot", energy: { fire: 0.35 } },
  impact: { notes: [0, 7], octave: 1, grid: 0.5, late: 25, phrase: "hit", energy: { impact: 0.3 } },
  explosion: { notes: [0, 4], octave: 0, grid: 1, late: 45, phrase: "shatter", energy: { impact: 1 } },
  reload: { notes: [4, 7], octave: 2, grid: 1, late: 45, phrase: "brake", energy: {} },
} as const satisfies Record<string, ActionDef>;

export interface ActionPlan<Id extends string = string> {
  id: Id;
  /** Seconds to wait before it sounds. Never more than the table allows. */
  delay: number;
  /** MIDI numbers, lowest first unless the table says otherwise. */
  notes: readonly number[];
  strength: number;
}

/** Seconds until the next line of the grid, or 0 when that is further off than `late` milliseconds. */
export function pocket(beats: number, bpm: number, grid: number, late: number): number {
  if (!(late > 0) || !(grid > 0) || !Number.isFinite(beats)) return 0;
  const steps = (beats * 4) / grid;
  const left = Math.ceil(steps - 1e-6) - steps;
  const wait = (Math.max(0, left) * grid * 15) / bpm;
  return wait * 1000 <= Math.min(late, LATEST) ? wait : 0;
}

/** Tunes what players do to the chord of the moment, and lets it lean into the beat where that costs nothing they could feel. */
export class MusicalActionBus<Id extends string> {
  private readonly defs: Readonly<Record<Id, ActionDef>>;
  private readonly tune: MusicSeed;
  private readonly turns = new Map<Id, number>();

  constructor(tune: MusicSeed, defs: Readonly<Record<Id, ActionDef>>) {
    this.tune = tune;
    this.defs = defs;
  }

  /** `beats` is where the music is now. `lift` moves it by scale steps. */
  plan(id: Id, beats: number, strength = 1, lift = 0): ActionPlan<Id> {
    const { tune } = this;
    const def = this.defs[id];
    const delay = pocket(beats, tune.bpm, def.grid, def.late);
    const chord = chordAt(tune, Math.floor((beats + (delay * tune.bpm) / 60) * 4 + 1e-6));
    const turn = this.turns.get(id) ?? 0;
    this.turns.set(id, turn + 1);
    const degrees = def.cycle ? [def.notes[turn % def.notes.length]!] : def.notes;
    return { id, delay, strength: clamp01(strength), notes: degrees.map((d) => noteOf(tune, chord + d + lift, def.octave)) };
  }
}
