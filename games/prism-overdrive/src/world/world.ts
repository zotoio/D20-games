import { SeededRng, hashString } from "@demos/core";
import { CIRCUITS, type CircuitId } from "../content/circuits.ts";
import { raise, type Architecture } from "./architecture.ts";
import { Clearance } from "./clearance.ts";
import { Ground } from "./ground.ts";
import { scatter, type Scatter } from "./scatter.ts";
import { Track } from "./track.ts";

/** Everything about a circuit that follows from its seed. */
export interface World {
  id: CircuitId;
  seed: number;
  track: Track;
  clear: Clearance;
  ground: Ground;
  architecture: Architecture;
  scatter: Scatter;
}

export function buildWorld(id: CircuitId, seed: number): World {
  const track = new Track(CIRCUITS[id], seed);
  const clear = new Clearance(track);
  const ground = new Ground(track);
  const rng = new SeededRng(hashString(`${id}/${seed}`));
  return { id, seed, track, clear, ground, architecture: raise(track, clear, rng.fork("architecture")), scatter: scatter(track, ground, clear, rng.fork("scatter")) };
}

/** Turns what a player types into a seed. Digits are used as they are, and words are hashed. */
export function readSeed(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  return /^\d{1,9}$/.test(t) ? Number(t) : hashString(t.toUpperCase().slice(0, 40)) % 1_000_000_000;
}
