import { clamp01, hash2 } from "@demos/core";
import type { ActionDef } from "./actions.ts";
import { ActionAdaptiveState, type Modulation } from "./adaptive.ts";
import { BuildAndDrop } from "./drop.ts";
import { chordAt, noteOf } from "./harmony.ts";
import { ActionPhraseLooper, type LooperOptions, type PhraseAction } from "./looper.ts";
import { BAR, type MusicSeed } from "./seed.ts";

/** What the player's hands and machine are doing now. */
export interface Playing {
  /** 0 to 1. */
  throttle: number;
  brake: number;
  /** A drift, or whatever else a game counts as digging in. */
  drifting: boolean;
  engine: number;
  /** 0 to 1, how far a held combo has come. */
  chain: number;
  /** 0 to 1, how full the boost is. */
  gauge: number;
}

/** What one sixteenth owes to the player. A score lays this over the bar it would have played anyway. */
export interface StepGroove {
  /** The player's loop, or null. */
  loop: { action: PhraseAction; midi: number; strength: number } | null;
  /** The band's answer in an open pocket, as a MIDI number. */
  answer: number | null;
  /** How loud the track's own bass and hats should be, 0 to 1. */
  bass: number;
  hat: number;
  /** Snare hits of the roll, and how hard. */
  roll: { hits: 0 | 1 | 2; strength: number };
  /** Notes of the ultra-bass, lowest first, or null outside a drop. */
  sub: { midi: number; octave: number; long: boolean; strength: number } | null;
  /** How far the build has wound up, and how much of a drop is left, 0 to 1. */
  build: number;
  drop: number;
  mod: Modulation;
}

const DROP_STEPS = [0, 6, 10, 13];
const SUB_LOW = 26;
/** How far a build must have come before a lesser boost sets it off. */
const SPARK = 0.7;

/** Puts a note where big speakers move and small ones still sound: 37 to 73 Hz. */
export const subOf = (midi: number): number => SUB_LOW + ((((midi - SUB_LOW) % 12) + 12) % 12);

/**
 * One player playing one track. It hears what they do, keeps their loop, scores it, winds up the build and lets the drop
 * go. It makes no sound and needs no clock of its own, so rules and tests can run it, and a band can read it.
 */
export class LiveSession {
  readonly tune: MusicSeed;
  readonly looper: ActionPhraseLooper;
  readonly adaptive = new ActionAdaptiveState();
  readonly drop = new BuildAndDrop();
  private beats = 0;
  private was = { gas: true, brake: false, drifting: false };

  constructor(tune: MusicSeed, options?: LooperOptions) {
    this.tune = tune;
    this.looper = new ActionPhraseLooper(tune, options);
  }

  /** Something happened, as the game's own table describes it. */
  act(def: ActionDef, strength = 1): void {
    this.adaptive.hit(def, strength);
    if (def.phrase) this.looper.capture(def.phrase, this.beats, strength);
  }

  /** The big boost: always a drop. */
  unleash(): boolean {
    return this.drop.fire(this.beats);
  }
  /** A lesser boost: a drop only when the build is nearly there. */
  spark(): boolean {
    return this.drop.fire(this.beats, SPARK);
  }

  /** Moves on to `beats` and returns what the player's hands have just started, if anything. */
  update(dt: number, beats: number, p: Playing): PhraseAction[] {
    const { was, looper } = this;
    this.beats = beats;
    looper.advance(beats);
    const began: PhraseAction[] = [];
    // The gap between the two levels keeps a trembling trigger from counting twice.
    const gas = was.gas ? p.throttle > 0.25 : p.throttle > 0.6;
    const brake = was.brake ? p.brake > 0.2 : p.brake > 0.5;
    if (gas && !was.gas) began.push("accel");
    if ((brake && !was.brake) || (p.drifting && !was.drifting)) began.push("brake");
    this.was = { gas, brake, drifting: p.drifting };
    for (const a of began) looper.capture(a, beats, 0.85);
    this.adaptive.update(dt, { engine: p.engine, chain: p.chain }, looper.shape);
    this.drop.update(dt, beats, looper.grooveQuality, p.gauge);
    return began;
  }

  /** Everything the player changes about one sixteenth of the tune. */
  at(step: number): StepGroove {
    const { tune, looper, drop } = this;
    const mod = this.adaptive.now;
    const { shape } = looper;
    const i = ((step % BAR) + BAR) % BAR;
    const slot = ((step % shape.length) + shape.length) % shape.length;
    const chord = chordAt(tune, step);
    const note = looper.noteAt(step);
    const taken = shape.occupiedSteps.includes(slot);
    const lead = shape.accentMask[slot] ?? false;
    const falling = drop.drop;
    // The track's own rhythm decides where it would rather answer, and the seed decides the rest.
    const chance = shape.occupiedSteps.length > 0 && shape.openPocketSteps.includes(slot) ? mod.answer * (tune.motif[i] ? 0.85 : 0.3) : 0;
    const answers = hash2(step, 11, tune.seed) < chance;
    return {
      loop: note && { action: note.action, midi: looper.midiAt(note, step), strength: note.strength },
      answer: answers ? noteOf(tune, chord + [2, 4, 6, 7, 9][Math.floor(hash2(slot, 23, tune.seed) * 5)]!, 3) : null,
      bass: clamp01(1 - (taken ? (lead ? 0.6 : 0.4) * mod.syncopation : 0) - mod.duck * 0.3 - falling * 0.4),
      hat: clamp01(1 - (taken ? (lead ? 0.75 : 0.5) * mod.syncopation : 0)),
      roll: { hits: drop.rollAt(step), strength: 0.25 + 0.5 * drop.build },
      sub: falling > 0.02 && DROP_STEPS.includes(i) ? { midi: subOf(noteOf(tune, chord)), octave: 12, long: i === 0, strength: falling * (i === 0 ? 1 : 0.75) } : null,
      build: drop.build,
      drop: falling,
      mod,
    };
  }
}
