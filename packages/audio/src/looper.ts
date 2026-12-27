import { clamp01, damp, SeededRng } from "@demos/core";
import { type Hit, type LoopScore, scoreLoop } from "./groove.ts";
import { chordAt, noteOf } from "./harmony.ts";
import { BAR, type MusicSeed } from "./seed.ts";

/** The parts a player can add to the loop, and the notes of the chord each may take. */
const POOLS = {
  accel: { notes: [0, 2, 4, 7], octave: 1 },
  brake: { notes: [0, 0, -3], octave: 1 },
  shoot: { notes: [4, 7, 9], octave: 2 },
  hit: { notes: [0, 4, 7], octave: 2 },
  pickup: { notes: [7, 9, 11, 14], octave: 3 },
  boost: { notes: [7, 9, 11], octave: 2 },
  warp: { notes: [9, 11, 14], octave: 2 },
  shatter: { notes: [7, 11, 14], octave: 2 },
} as const;
export type PhraseAction = keyof typeof POOLS;
export const PHRASE_ACTIONS = Object.keys(POOLS) as PhraseAction[];

/** One step of the player's loop. */
export interface PhraseNote {
  action: PhraseAction;
  /** Scale steps above the root of whatever chord it is played under. */
  degree: number;
  octave: number;
  strength: number;
}

/** The loop as the band sees it. */
export interface PhraseShape {
  /** Sixteenths in the loop. */
  length: number;
  occupiedSteps: readonly number[];
  /** Steps with room for an answer: free, and not the last one before the player's next hit. */
  openPocketSteps: readonly number[];
  /** For each step, whether the player leans on it. */
  accentMask: readonly boolean[];
  /** Share of steps taken. */
  density: number;
  /** 0 to 1, how much of a loop there is to play around. */
  phraseEnergy: number;
}

export interface LooperOptions {
  bars?: 1 | 2;
  /** What a hit keeps of its strength from one bar to the next. */
  keep?: number;
  /** Below this it is gone. */
  floor?: number;
  /** Most hits in one bar. The weakest makes way. */
  most?: number;
}

interface Slot {
  action: PhraseAction;
  degree: number;
  offset: number;
  strength: number;
  /** Counted from the start of the tune: the step it was played on. */
  born: number;
}

const ACCENT = 0.72;
/** Sixteenths for which a press still counts as just played. */
const FRESH = 4;

/**
 * Turns what a player does into a loop. Each press lands on the nearest sixteenth and comes round again, a little
 * quieter every bar, until it is played again or fades out. The same presses always make the same loop.
 */
export class ActionPhraseLooper {
  readonly length: number;
  private readonly tune: MusicSeed;
  private readonly keep: number;
  private readonly floor: number;
  private readonly most: number;
  private readonly slots: (Slot | null)[];
  private step = 0;
  /** Presses lately, halved every bar. Steady play of n a bar swings between n and 2n. */
  private pressure = 0;
  private quality = 0;
  private seen: { shape: PhraseShape; score: LoopScore } | null = null;

  constructor(tune: MusicSeed, { bars = 2, keep = 0.82, floor = 0.16, most = 6 }: LooperOptions = {}) {
    this.tune = tune;
    this.length = bars * BAR;
    this.keep = keep;
    this.floor = floor;
    this.most = most;
    this.slots = Array.from({ length: this.length }, () => null);
  }

  /** Takes a press at a moment, in beats since the tune began. Returns the step it landed on. */
  capture(action: PhraseAction, beats: number, velocity = 1): number {
    this.advance(beats);
    const exact = beats * 4;
    const born = Math.round(exact);
    const at = this.slotOf(born);
    const strength = clamp01(velocity);
    const old = this.slots[at];
    const duplicate = old !== null && old.born === born && old.action === action;
    if (!duplicate) this.pressure++;
    this.seen = null;
    if (strength < this.floor) return at;
    if (old && old.action !== action && old.strength > strength) return at;
    const { notes } = POOLS[action];
    const degree = new SeededRng(this.tune.seed).fork(`phrase/${action}/${at}`).pick(notes);
    // Playing the same thing in the same place is how a loop is held, so it builds up.
    const again = old?.action === action && !duplicate ? old.strength * 0.4 : 0;
    this.slots[at] = { action, degree, offset: exact - born, strength: clamp01(strength + again), born };
    this.thin(Math.floor(at / BAR), at);
    return at;
  }

  /** Moves time on. Every new bar wears the loop down. Going backwards does nothing. */
  advance(beats: number): void {
    const to = Math.floor(beats * 4);
    if (!(to > this.step)) return;
    const bars = Math.floor(to / BAR) - Math.floor(this.step / BAR);
    const steps = to - this.step;
    this.step = to;
    if (bars > 0) {
      this.pressure *= 0.5 ** bars;
      this.slots.forEach((s, i) => {
        if (s && (s.strength *= this.keep ** bars) < this.floor) this.slots[i] = null;
      });
      this.seen = null;
    }
    this.quality = damp(this.quality, this.loopScore.total, 0.09, steps);
  }

  /** What the loop plays on a step. A hit is not echoed in the pass it was played in: the player has just heard it. */
  noteAt(step: number): PhraseNote | null {
    const s = this.slots[this.slotOf(step)];
    if (!s || (this.step - s.born < FRESH && this.near(step) === s.born)) return null;
    return { action: s.action, degree: s.degree, octave: POOLS[s.action].octave, strength: s.strength };
  }

  /** What is held on one step of the loop, for drawing it. */
  peek(slot: number): Pick<PhraseNote, "action" | "strength"> | null {
    return this.slots[this.slotOf(slot)] ?? null;
  }

  /** The pitch of a note of the loop on a step, as a MIDI number. It follows the chords. */
  midiAt(note: PhraseNote, step: number): number {
    return noteOf(this.tune, chordAt(this.tune, step) + note.degree, note.octave);
  }

  get shape(): PhraseShape {
    return this.read().shape;
  }
  /** How good the loop is right now, part by part. */
  get loopScore(): LoopScore {
    return this.read().score;
  }
  /** The score with its corners rounded off, 0 to 1. This is what a game should reward. */
  get grooveQuality(): number {
    return this.quality;
  }

  clear(): void {
    this.slots.fill(null);
    this.pressure = this.quality = 0;
    this.seen = null;
  }

  private slotOf(step: number): number {
    return ((step % this.length) + this.length) % this.length;
  }

  /** The step nearest to now that falls on the same slot. The band's clock and the player's may be whole loops apart. */
  private near(step: number): number {
    const half = this.length / 2;
    return this.step + this.slotOf(step - this.step + half) - half;
  }

  private thin(bar: number, keep: number): void {
    const from = bar * BAR;
    const taken = this.slots.slice(from, from + BAR).flatMap((s, i) => (s && from + i !== keep ? [{ i: from + i, strength: s.strength }] : []));
    if (taken.length < this.most) return;
    this.slots[taken.reduce((a, b) => (b.strength < a.strength ? b : a)).i] = null;
  }

  private read(): { shape: PhraseShape; score: LoopScore } {
    if (this.seen) return this.seen;
    const { slots, length } = this;
    const hits = slots.flatMap((s, step): Hit[] => (s ? [{ step, action: s.action, offset: s.offset, strength: s.strength }] : []));
    const taken = (i: number) => slots[i % length] !== null;
    const shape: PhraseShape = {
      length,
      occupiedSteps: hits.map((h) => h.step),
      openPocketSteps: slots.flatMap((s, i) => (s || taken(i + 1) ? [] : [i])),
      accentMask: slots.map((s) => (s?.strength ?? 0) >= ACCENT),
      density: hits.length / length,
      phraseEnergy: clamp01((hits.reduce((n, h) => n + h.strength, 0) / length) * 5),
    };
    this.seen = { shape, score: scoreLoop(hits, length, this.pressure / 1.5) };
    return this.seen;
  }
}
