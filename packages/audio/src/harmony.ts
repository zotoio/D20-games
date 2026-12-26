import { BAR, type MusicSeed } from "./seed.ts";

export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** A note of the scale as a MIDI number. Steps may run past the octave, either way. */
export function noteOf(tune: MusicSeed, degree: number, octave = 0): number {
  const n = tune.scale.length;
  return tune.root + 12 * (octave + Math.floor(degree / n)) + tune.scale[((degree % n) + n) % n]!;
}

/** Root of the chord that a sixteenth falls under, in scale steps. */
export const chordAt = (tune: MusicSeed, step: number): number => {
  const n = tune.chords.length;
  return tune.chords[((Math.floor(step / BAR) % n) + n) % n]!;
};

/** True for every note of the scale, in any octave. */
export const inKey = (tune: MusicSeed, midi: number): boolean => tune.scale.includes((((midi - tune.root) % 12) + 12) % 12);

/** Turns a change of pitch given as a ratio into the nearest number of scale steps, so that it stays in key. */
export const liftOf = (tune: MusicSeed, ratio: number): number => (ratio > 0 ? Math.round(Math.log2(ratio) * tune.scale.length) : 0);
