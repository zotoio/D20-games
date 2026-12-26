import { type MusicSeed, musicSeed } from "@demos/audio";
import type { CircuitDef } from "./circuits.ts";

/**
 * The music of a circuit. On its own seed it is the tune written in the table. Any other seed writes a new one, with its
 * own key, mode, chords, rhythm and tempo, near enough to the original to belong to the place.
 */
export const tuneOf = (def: CircuitDef, seed: number): MusicSeed => {
  const { name, bpm, root, scale, chords, arp, groove } = def;
  return seed === def.seed
    ? musicSeed(seed, { key: name, authored: { bpm, root, scale, chords, arp, groove } })
    : musicSeed(seed, { key: name, bpm: [bpm - 7, bpm + 7], root: [root - 3, root + 4], groove });
};
