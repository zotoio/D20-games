import { hashString, SeededRng } from "@demos/core";

/** Seven-note scales, so that a chord is always every other step. */
export const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
} as const satisfies Record<string, readonly number[]>;
export type ModeId = keyof typeof MODES;

const PROGRESSIONS = [
  [0, 5, 3, 4],
  [0, 3, 5, 4],
  [0, 5, 2, 6],
  [0, 3, 0, 4],
  [0, 6, 5, 4],
  [0, 2, 5, 3],
  [0, 4, 5, 3],
] as const;
const ARPS = [
  [0, -1, 1, 2, -1, 3, 2, -1],
  [3, 2, 1, 0, 2, 1, 0, -1],
  [0, 2, 1, 3, -1, 2, 1, -1],
  [0, 1, 2, 3, 2, 1],
  [0, 2, 3, 1, 3, 2],
  [0, -1, 2, -1, 3, 1, -1, 2],
] as const;

/** Sixteenths in a bar. */
export const BAR = 16;

/** What makes one track that track. Players bend it, and nothing they do replaces it. */
export interface MusicSeed {
  readonly seed: number;
  readonly bpm: number;
  /** Root of the bass, as a MIDI number. */
  readonly root: number;
  readonly mode: ModeId | "custom";
  /** Semitones above the root. */
  readonly scale: readonly number[];
  /** Chord roots in scale steps, one bar each. */
  readonly chords: readonly number[];
  /** Which note of the chord each sixteenth plays, or -1 for a rest. */
  readonly arp: readonly number[];
  readonly groove: "four" | "broken";
  /** The track's own rhythm over one bar. Answers to the player lean on it. */
  readonly motif: readonly boolean[];
  /** How its synths are built, each 0 to 1. */
  readonly voice: { readonly bright: number; readonly wide: number; readonly grit: number };
}

export interface MusicSeedOptions {
  /** Keeps two tracks apart when they are given the same seed. */
  key?: string;
  bpm?: readonly [number, number];
  root?: readonly [number, number];
  modes?: readonly ModeId[];
  groove?: MusicSeed["groove"];
  /** Anything written by hand. It wins over what the seed would choose. */
  authored?: Partial<Omit<MusicSeed, "seed" | "mode">>;
}

const modeOf = (scale: readonly number[]): MusicSeed["mode"] => (Object.keys(MODES) as ModeId[]).find((m) => MODES[m].join() === scale.join()) ?? "custom";

/** The same seed and options always give the same track. Each part has a stream of its own, so one more draw never moves another. */
export function musicSeed(seed: number | string, options: MusicSeedOptions = {}): MusicSeed {
  const { key = "", bpm = [112, 142], root = [31, 40], modes = Object.keys(MODES) as ModeId[], groove, authored = {} } = options;
  const n = typeof seed === "string" ? hashString(seed) : seed >>> 0;
  const rng = (part: string) => new SeededRng(n).fork(`${key}/${part}`);
  const hits = rng("motif");
  // Never on the first step: that belongs to the kick.
  const motif = Array.from({ length: BAR }, (_, i) => i > 0 && hits.chance(i % 4 === 2 ? 0.7 : i % 4 === 0 ? 0.3 : 0.42));
  if (!motif.some(Boolean)) motif[6] = true;
  const voice = rng("voice");
  const scale = authored.scale ?? MODES[rng("mode").pick(modes)];
  return {
    bpm: rng("bpm").int(...bpm),
    root: rng("root").int(...root),
    chords: rng("chords").pick(PROGRESSIONS),
    arp: rng("arp").pick(ARPS),
    groove: groove ?? rng("groove").pick(["four", "broken"] as const),
    motif,
    voice: { bright: voice.range(0.25, 0.9), wide: voice.range(0.2, 0.9), grit: voice.range(0.15, 0.85) },
    ...authored,
    seed: n,
    scale,
    mode: modeOf(scale),
  };
}
