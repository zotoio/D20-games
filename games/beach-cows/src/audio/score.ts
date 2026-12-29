import {
  type ActionPlan,
  BAR,
  chordAt,
  LiveSession,
  MusicalActionBus,
  type MusicSeed,
  musicSeed,
  noteOf,
  type StepGroove,
} from "@demos/audio";
import { clamp01 } from "@demos/core";
import { BEACH_ACTIONS, type BeachActionId } from "../content/audio.ts";

/** Live gameplay mood fed into the adaptive beach soundtrack. */
export interface BeachMood {
  readonly scene: "intro" | "play" | "over";
  /** 0 (calm coastal grazing) to 1 (rival shotgun aiming / hungry cows / active chases). */
  readonly danger: number;
  /** 0 (low tide) to 1 (peak high tide surge). */
  readonly tideLevel: number;
  /** True while any defensive cow is actively chasing a seagull. */
  readonly chasing: boolean;
  /** True while any competing farmer is telegraphing a shotgun shot. */
  readonly aiming: boolean;
}

export interface BeachStep {
  readonly kick: number;
  readonly snare: number;
  readonly hat: number;
  readonly bass: { readonly midi: number; readonly strength: number } | null;
  readonly pluck: { readonly midi: number; readonly strength: number } | null;
  readonly pad: readonly number[] | null;
  readonly cutoffHz: number;
  readonly groove: StepGroove | null;
}

const CALM_KICK = "x.......x.......";
const ACTIVE_KICK = "x...x...x...x...";
const ACTIVE_SNARE = "....x.......x...";
const CALM_HAT = "..x...x...x...x.";
const ACTIVE_HAT = "x.x.x.x.x.x.x.x.";

const hit = (pattern: string, step: number): boolean => pattern[step] === "x";

/** Deterministic coastal MusicSeed for a beach round. */
export function beachMusicSeed(seed: number): MusicSeed {
  return musicSeed(seed, {
    key: "beach-cows",
    bpm: [104, 114],
    root: [36, 43],
    modes: ["mixolydian", "ionian"],
    groove: "four",
  });
}

/** Pure adaptive music score built on `@demos/audio`. Runs without Web Audio for unit tests. */
export class BeachScore {
  readonly tune: MusicSeed;
  readonly session: LiveSession;
  readonly actions: MusicalActionBus<BeachActionId>;

  constructor(seed: number) {
    this.tune = beachMusicSeed(seed);
    this.session = new LiveSession(this.tune);
    this.actions = new MusicalActionBus(this.tune, BEACH_ACTIONS);
  }

  /** Plans a scale-tuned musical response for a game event and records it in the live looper. */
  trigger(id: BeachActionId, beats: number, strength = 1, lift = 0): ActionPlan<BeachActionId> {
    const def = BEACH_ACTIONS[id];
    this.session.act(def, strength);
    return this.actions.plan(id, beats, strength, lift);
  }

  /** Advances adaptive groove state from gameplay mood. */
  update(dt: number, beats: number, mood: BeachMood): void {
    const energy = clamp01(mood.danger * 0.8 + (mood.chasing ? 0.25 : 0) + (mood.aiming ? 0.3 : 0));
    const live = mood.scene === "play" || mood.scene === "intro";
    this.session.update(dt, beats, {
      throttle: live ? (mood.scene === "intro" ? 0.18 : 0.25) + energy * (mood.scene === "intro" ? 0.45 : 0.75) : 0,
      brake: mood.aiming ? 0.6 : 0,
      drifting: mood.chasing,
      engine: energy,
      chain: clamp01(0.2 + energy * 0.6),
      gauge: clamp01(mood.tideLevel * 0.4 + energy * 0.6),
    });
  }

  /** Computes the notes and percussion for one 16th-note step. */
  at(step: number, mood: BeachMood): BeachStep {
    const { tune } = this;
    const i = ((step % BAR) + BAR) % BAR;
    const chord = chordAt(tune, step);
    const groove = mood.scene === "play" || mood.scene === "intro" ? this.session.at(step) : null;
    const intensity =
      mood.scene === "over"
        ? 0.1
        : mood.scene === "intro"
          ? clamp01(0.18 + mood.danger * 0.55 + (mood.chasing ? 0.2 : 0))
          : clamp01(mood.danger * 0.85 + (mood.chasing ? 0.25 : 0) + (mood.aiming ? 0.3 : 0));

    const kickPattern = intensity >= 0.32 ? ACTIVE_KICK : CALM_KICK;
    const kick = hit(kickPattern, i) ? (mood.scene === "over" ? 0.35 : 0.55 + intensity * 0.45) : 0;
    const snare = intensity >= 0.28 && hit(ACTIVE_SNARE, i) ? clamp01(0.3 + intensity * 0.65) : mood.aiming && i === 14 ? 0.55 : 0;
    const hatPattern = intensity >= 0.45 ? ACTIVE_HAT : CALM_HAT;
    const hat = hit(hatPattern, i) ? (i % 4 === 2 ? 0.55 : 0.3) * (groove?.hat ?? 1) : 0;

    // Warm island bass on anchor beats; adds bouncy off-beat notes as intensity rises.
    const bassStep = i === 0 || i === 8 || (intensity >= 0.25 && (i === 6 || i === 14)) || (intensity >= 0.55 && i === 10);
    const bassDegree = i === 0 ? 0 : i === 8 ? 4 : i === 6 ? 2 : 0;
    const bass = bassStep
      ? {
          midi: noteOf(tune, chord + bassDegree, 0),
          strength: clamp01((0.55 + intensity * 0.35) * (groove?.bass ?? 1)),
        }
      : null;

    // Breezy arpeggio pluck that leaves space for the player's own action loop.
    const arpDegree = tune.arp[step % tune.arp.length]!;
    const chordTones = [0, 2, 4, 7];
    const ownPluck = arpDegree >= 0 ? noteOf(tune, chord + chordTones[arpDegree % chordTones.length]!, 2) : null;
    const pluckMidi = groove?.loop ? null : (groove?.answer ?? ownPluck);
    const pluck = pluckMidi !== null ? { midi: pluckMidi, strength: mood.scene === "over" ? 0.35 : 0.5 + intensity * 0.35 } : null;

    // Chord pad on bar downbeat, adding a bright 7th when danger or shotgun aiming is active.
    const pad =
      i === 0
        ? [
            noteOf(tune, chord, 1),
            noteOf(tune, chord + 2, 2),
            noteOf(tune, chord + 4, 2),
            ...(intensity >= 0.4 ? [noteOf(tune, chord + 6, 2)] : []),
          ]
        : null;

    const cutoffHz = 520 + intensity * 2100 + mood.tideLevel * 380;
    return { kick, snare, hat, bass, pluck, pad, cutoffHz, groove };
  }
}
