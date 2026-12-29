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

/** Distinct adaptive musical states for Highland Fury's organic coastal soundtrack. */
export type MusicalState = "croft" | "grooming" | "raid" | "rage" | "fanfare";

/** Live gameplay mood fed into Highland Fury's adaptive organic coastal soundtrack. */
export interface HighlandMood {
  readonly scene: "title" | "intro" | "play" | "over";
  readonly danger: number;
  readonly anger: number;
  readonly tideLevel: number;
  readonly calming: boolean;
  readonly raging: boolean;
  readonly telegraphing: boolean;
  readonly grooming?: boolean;
  readonly victorious?: boolean;
}

export interface HighlandStep {
  readonly state: MusicalState;
  readonly kick: number;
  readonly snare: number;
  readonly hat: number;
  readonly tinClatter: number;
  readonly bass: { readonly midi: number; readonly strength: number } | null;
  readonly pluck: { readonly midi: number; readonly strength: number } | null;
  readonly fanfare: { readonly midi: number; readonly strength: number } | null;
  readonly drone: readonly number[] | null;
  readonly engine: EngineNote | null;
  readonly cutoffHz: number;
  readonly windGain: number;
  readonly groove: StepGroove | null;
}

const CROFT_KICK = "x.......x.......";
const GROOM_KICK = "x.....x.x...x...";
const RAID_KICK = "x..x..x.x..x..x.";
const RAGE_KICK = "x.xx..x.x.xx..x.";
const GROOM_SNARE = "....x.......x..x";
const RAID_SNARE = "....x..x....x..x";
const TIN_CLATTER = "..x..x..x..x.xx.";
const CALM_HAT = "..x...x...x...x.";
const GROOM_HAT = "..x.x.x...x.x.x.";
const RAGE_HAT = "x.xxx.x.x.xxx.x.";
const FANFARE_STEPS = [0, 2, 4, 6, 8, 10, 12, 14] as const;
const FANFARE_DEGREES = [0, 2, 4, 7, 4, 5, 7, 9] as const;

const hit = (pattern: string, step: number): boolean => pattern[step] === "x";

/** Resolves the active adaptive soundtrack state from live gameplay mood. */
export function resolveMusicalState(mood: HighlandMood): MusicalState {
  if (mood.victorious) return "fanfare";
  if (mood.raging) return "rage";
  if (mood.scene === "play" && (mood.danger >= 0.34 || mood.telegraphing)) return "raid";
  if (mood.grooming && (mood.scene === "intro" || mood.scene === "play")) return "grooming";
  if (mood.scene === "play" && mood.anger >= 0.55) return "raid";
  return "croft";
}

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

/** Pure 5-state adaptive music score built on `@demos/audio`. Runs without Web Audio for unit tests. */
export class HighlandScore {
  readonly tune: MusicSeed;
  readonly session: LiveSession;
  readonly actions: MusicalActionBus<HighlandActionId>;
  readonly enginePart: EnginePart;
  lastState: MusicalState = "croft";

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
    const state = resolveMusicalState(mood);
    this.lastState = state;
    const energy = clamp01(
      mood.danger * 0.65 +
        mood.anger * 0.45 +
        (state === "rage" ? 0.45 : state === "raid" ? 0.28 : state === "grooming" ? 0.16 : 0) +
        (mood.telegraphing ? 0.25 : 0) -
        (mood.calming ? 0.25 : 0),
    );
    const active = mood.scene === "play" || mood.scene === "intro" || state === "fanfare";
    const throttle = active ? (state === "croft" ? 0.16 : state === "grooming" ? 0.34 : 0.42) + energy * 0.58 : 0.08;

    this.session.update(dt, beats, {
      throttle,
      brake: mood.calming ? 0.55 : 0,
      drifting: state === "rage" || mood.telegraphing,
      engine: energy,
      chain: clamp01(0.2 + energy * 0.7),
      gauge: clamp01(mood.anger * 0.65 + mood.tideLevel * 0.35),
    });
  }

  at(step: number, mood: HighlandMood): HighlandStep {
    const { tune } = this;
    const i = ((step % BAR) + BAR) % BAR;
    const chord = chordAt(tune, step);
    const state = resolveMusicalState(mood);
    this.lastState = state;
    const active = mood.scene === "play" || mood.scene === "intro" || state === "fanfare";
    const groove = active ? this.session.at(step) : null;

    const rawIntensity =
      state === "fanfare"
        ? 0.68
        : state === "rage"
          ? 0.96
          : state === "raid"
            ? clamp01(0.54 + mood.danger * 0.35 + mood.anger * 0.18)
            : state === "grooming"
              ? 0.42
              : mood.scene === "over"
                ? 0.1
                : mood.scene === "title"
                  ? 0.14
                  : clamp01(0.16 + mood.danger * 0.3 + mood.anger * 0.2 - (mood.calming ? 0.1 : 0));

    const kickPattern =
      state === "rage"
        ? RAGE_KICK
        : state === "raid"
          ? RAID_KICK
          : state === "grooming" || state === "fanfare"
            ? GROOM_KICK
            : CROFT_KICK;

    const kick =
      mood.scene === "title"
        ? i === 0
          ? 0.28
          : 0
        : hit(kickPattern, i)
          ? clamp01(0.45 + rawIntensity * 0.52)
          : 0;

    const snare =
      state === "raid" || state === "rage"
        ? hit(RAID_SNARE, i)
          ? clamp01(0.32 + rawIntensity * 0.62)
          : 0
        : state === "grooming" && hit(GROOM_SNARE, i)
          ? 0.38
          : mood.telegraphing && i === 14
            ? 0.52
            : 0;

    // Urgent boxy weathered-tin clatter percussion during mower raids & Rage Charge!
    const tinClatter =
      (state === "raid" || state === "rage") && hit(TIN_CLATTER, i)
        ? clamp01(0.28 + mood.danger * 0.52 + (state === "rage" ? 0.2 : 0))
        : 0;

    const hatPattern =
      state === "rage" || state === "raid"
        ? RAGE_HAT
        : state === "grooming" || state === "fanfare"
          ? GROOM_HAT
          : CALM_HAT;
    const hat =
      mood.scene === "title"
        ? 0
        : hit(hatPattern, i)
          ? clamp01((i % 4 === 2 ? 0.48 : 0.26) * (groove?.hat ?? 1))
          : 0;

    const bassStep =
      i === 0 ||
      i === 8 ||
      (state !== "croft" && (i === 6 || i === 14)) ||
      ((state === "raid" || state === "rage") && (i === 3 || i === 11));
    const bassDegree = i === 0 ? 0 : i === 8 ? 4 : i === 6 || i === 11 ? 2 : 5;
    const bass = bassStep
      ? {
          midi: noteOf(tune, chord + bassDegree, 0),
          strength: clamp01((0.48 + rawIntensity * 0.44) * (groove?.bass ?? 1)),
        }
      : null;

    const arpDegree = tune.arp[step % tune.arp.length]!;
    const chordTones = state === "grooming" ? [0, 2, 4, 5, 7] : [0, 2, 4, 6];
    const ownPluck = arpDegree >= 0 ? noteOf(tune, chord + chordTones[arpDegree % chordTones.length]!, 2) : null;
    const pluckMidi = groove?.loop ? null : (groove?.answer ?? ownPluck);
    const pluck =
      pluckMidi !== null
        ? {
            midi: pluckMidi,
            strength:
              mood.scene === "title"
                ? 0.34
                : state === "grooming"
                  ? 0.68
                  : clamp01(0.42 + rawIntensity * 0.42),
          }
        : null;

    // Seaside Fair Golden Bell victory fanfare lead!
    const fanfareIdx = FANFARE_STEPS.indexOf(i as (typeof FANFARE_STEPS)[number]);
    const fanfare =
      state === "fanfare" && fanfareIdx >= 0
        ? {
            midi: noteOf(tune, chord + FANFARE_DEGREES[fanfareIdx]!, 2),
            strength: 0.82,
          }
        : null;

    const drone =
      i === 0
        ? [
            noteOf(tune, chord, 1),
            noteOf(tune, chord + 4, 1),
            noteOf(tune, chord + 2, 2),
            ...(state === "grooming" || state === "fanfare" ? [noteOf(tune, chord + 5, 2)] : []),
            ...(rawIntensity >= 0.5 ? [noteOf(tune, chord + 6, 2)] : []),
          ]
        : null;

    // Chord-locked mower/anger bass synth part during mower raids & Highland Rage Charge!
    const engine =
      active && (state === "raid" || state === "rage" || mood.anger > 0.28 || mood.danger > 0.32)
        ? this.enginePart.at(
            step,
            {
              rpm: clamp01(0.22 + mood.anger * 0.55 + mood.danger * 0.35),
              throttle: clamp01(0.28 + rawIntensity * 0.72),
              brake: mood.calming ? 0.6 : 0,
              load: mood.danger,
              boost: state === "rage" ? 1 : 0,
              charge: mood.anger,
              slip: mood.telegraphing ? 0.55 : 0,
              airborne: false,
              still: false,
            },
            { bass: bass?.midi ?? null, sub: !groove?.sub, loud: clamp01(0.25 + rawIntensity * 0.45) },
          )
        : null;

    const cutoffHz =
      state === "rage"
        ? 3100
        : state === "fanfare"
          ? 2700
          : 480 + rawIntensity * 2200 + mood.tideLevel * 320 - (mood.calming ? 320 : 0);
    const windGain = clamp01(
      0.14 + mood.tideLevel * 0.16 + (state === "croft" ? 0.08 : 0) - (state === "fanfare" ? 0.06 : 0),
    );

    return {
      state,
      kick,
      snare,
      hat,
      tinClatter,
      bass,
      pluck,
      fanfare,
      drone,
      engine,
      cutoffHz: Math.max(280, cutoffHz),
      windGain,
      groove,
    };
  }
}
