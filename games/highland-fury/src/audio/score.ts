import {
  type ActionPlan,
  BAR,
  chordAt,
  type EngineNote,
  EnginePart,
  LiveSession,
  MusicalActionBus,
  type MusicSeed,
  musicSeed,
  noteOf,
  type StepGroove,
} from "@demos/audio";
import { clamp01 } from "@demos/core";
import { HIGHLAND_ACTIONS, type HighlandActionId } from "../content/audio.ts";

/** Live gameplay mood fed into Highland Fury's adaptive organic coastal soundtrack. */
export interface HighlandMood {
  readonly scene: "title" | "intro" | "play" | "over";
  readonly danger: number;
  readonly anger: number;
  readonly tideLevel: number;
  readonly calming: boolean;
  readonly raging: boolean;
  readonly telegraphing: boolean;
}

export interface HighlandStep {
  readonly kick: number;
  readonly snare: number;
  readonly hat: number;
  readonly bass: { readonly midi: number; readonly strength: number } | null;
  readonly pluck: { readonly midi: number; readonly strength: number } | null;
  readonly drone: readonly number[] | null;
  readonly engine: EngineNote | null;
  readonly cutoffHz: number;
  readonly windGain: number;
  readonly groove: StepGroove | null;
}

const CALM_KICK = "x.......x.......";
const GROOVE_KICK = "x..x..x.x...x...";
const GROOVE_SNARE = "....x..x....x...";
const CALM_HAT = "..x...x...x...x.";
const RAGE_HAT = "x.xxx.x.x.xxx.x.";

const hit = (pattern: string, step: number): boolean => pattern[step] === "x";

/** Deterministic coastal folk-weird MusicSeed for a Highland Fury round. */
export function highlandMusicSeed(seed: number): MusicSeed {
  return musicSeed(`highland-fury-${seed}`, {
    key: "highland-coast",
    bpm: [110, 120],
    root: [36, 43],
    modes: ["mixolydian", "dorian"],
    groove: "four",
  });
}

/** Pure adaptive music score built on `@demos/audio`. Runs without Web Audio for unit tests. */
export class HighlandScore {
  readonly tune: MusicSeed;
  readonly session: LiveSession;
  readonly actions: MusicalActionBus<HighlandActionId>;
  readonly enginePart: EnginePart;

  constructor(seed: number) {
    this.tune = highlandMusicSeed(seed);
    this.session = new LiveSession(this.tune, { bars: 2, keep: 0.84, floor: 0.16, most: 6 });
    this.actions = new MusicalActionBus(this.tune, HIGHLAND_ACTIONS);
    this.enginePart = new EnginePart(this.tune);
  }

  trigger(id: HighlandActionId, beats: number, strength = 1, lift = 0): ActionPlan<HighlandActionId> {
    const def = HIGHLAND_ACTIONS[id];
    this.session.act(def, strength);
    return this.actions.plan(id, beats, strength, lift);
  }

  update(dt: number, beats: number, mood: HighlandMood): void {
    const energy = clamp01(
      mood.danger * 0.65 +
        mood.anger * 0.45 +
        (mood.raging ? 0.4 : 0) +
        (mood.telegraphing ? 0.25 : 0) -
        (mood.calming ? 0.25 : 0),
    );
    const active = mood.scene === "play" || mood.scene === "intro";
    const throttle = active ? (mood.scene === "intro" ? 0.16 : 0.24) + energy * 0.76 : 0.08;

    this.session.update(dt, beats, {
      throttle,
      brake: mood.calming ? 0.55 : 0,
      drifting: mood.raging || mood.telegraphing,
      engine: energy,
      chain: clamp01(0.2 + energy * 0.7),
      gauge: clamp01(mood.anger * 0.65 + mood.tideLevel * 0.35),
    });
  }

  at(step: number, mood: HighlandMood): HighlandStep {
    const { tune } = this;
    const i = ((step % BAR) + BAR) % BAR;
    const chord = chordAt(tune, step);
    const active = mood.scene === "play" || mood.scene === "intro";
    const groove = active ? this.session.at(step) : null;

    const rawIntensity =
      mood.scene === "over"
        ? 0.1
        : mood.scene === "title"
          ? 0.14
          : mood.scene === "intro"
            ? clamp01(0.16 + mood.danger * 0.4 + mood.anger * 0.25)
            : clamp01(
                0.2 +
                  mood.danger * 0.55 +
                  mood.anger * 0.4 +
                  (mood.raging ? 0.35 : 0) -
                  (mood.calming ? 0.22 : 0),
              );

    const kickPattern = rawIntensity >= 0.42 ? GROOVE_KICK : CALM_KICK;
    const kick =
      mood.scene === "title"
        ? i === 0
          ? 0.28
          : 0
        : hit(kickPattern, i)
          ? clamp01(0.45 + rawIntensity * 0.52)
          : 0;

    const snare =
      rawIntensity >= 0.36 && hit(GROOVE_SNARE, i)
        ? clamp01(0.25 + rawIntensity * 0.65)
        : mood.telegraphing && i === 14
          ? 0.52
          : 0;

    const hatPattern = rawIntensity >= 0.52 ? RAGE_HAT : CALM_HAT;
    const hat =
      mood.scene === "title"
        ? 0
        : hit(hatPattern, i)
          ? clamp01((i % 4 === 2 ? 0.48 : 0.26) * (groove?.hat ?? 1))
          : 0;

    const bassStep =
      i === 0 ||
      i === 8 ||
      (rawIntensity >= 0.3 && (i === 6 || i === 14)) ||
      (rawIntensity >= 0.55 && (i === 3 || i === 11));
    const bassDegree = i === 0 ? 0 : i === 8 ? 4 : i === 6 || i === 11 ? 2 : 5;
    const bass = bassStep
      ? {
          midi: noteOf(tune, chord + bassDegree, 0),
          strength: clamp01((0.48 + rawIntensity * 0.42) * (groove?.bass ?? 1)),
        }
      : null;

    const arpDegree = tune.arp[step % tune.arp.length]!;
    const chordTones = [0, 2, 4, 6];
    const ownPluck = arpDegree >= 0 ? noteOf(tune, chord + chordTones[arpDegree % chordTones.length]!, 2) : null;
    const pluckMidi = groove?.loop ? null : (groove?.answer ?? ownPluck);
    const pluck =
      pluckMidi !== null
        ? { midi: pluckMidi, strength: mood.scene === "title" ? 0.34 : clamp01(0.42 + rawIntensity * 0.42) }
        : null;

    const drone =
      i === 0
        ? [
            noteOf(tune, chord, 1),
            noteOf(tune, chord + 4, 1),
            noteOf(tune, chord + 2, 2),
            ...(rawIntensity >= 0.48 ? [noteOf(tune, chord + 6, 2)] : []),
          ]
        : null;

    // Chord-locked mower/anger bass synth part when danger or anger rises!
    const engine =
      active && (mood.anger > 0.25 || mood.danger > 0.35)
        ? this.enginePart.at(
            step,
            {
              rpm: clamp01(0.2 + mood.anger * 0.55 + mood.danger * 0.35),
              throttle: clamp01(0.25 + rawIntensity * 0.75),
              brake: mood.calming ? 0.6 : 0,
              load: mood.danger,
              boost: mood.raging ? 1 : 0,
              charge: mood.anger,
              slip: mood.telegraphing ? 0.5 : 0,
              airborne: false,
              still: false,
            },
            { bass: bass?.midi ?? null, sub: !groove?.sub, loud: clamp01(0.22 + rawIntensity * 0.42) },
          )
        : null;

    const cutoffHz = 480 + rawIntensity * 2200 + mood.tideLevel * 320 - (mood.calming ? 320 : 0);
    const windGain = clamp01(0.14 + mood.tideLevel * 0.16 + (mood.scene === "intro" ? 0.06 : 0));

    return { kick, snare, hat, bass, pluck, drone, engine, cutoffHz: Math.max(280, cutoffHz), windGain, groove };
  }
}
