import { clamp01, damp } from "@demos/core";
import type { ActionDef } from "./actions.ts";
import type { PhraseShape } from "./looper.ts";

/** What the player's machine is doing, each 0 to 1. */
export interface Drive {
  engine: number;
  /** A combo or a drift being held. */
  chain: number;
}

/** How the band should bend towards the player. Every number is 0 to 1 unless it says otherwise. */
export interface Modulation {
  /** Chance that the band answers in an open pocket. */
  answer: number;
  /** How far the track's own bass steps back for the engine. */
  duck: number;
  /** Octaves to add to the filter, 0 to 1.2. */
  cutoff: number;
  /** Resonance to add, 0 to 4. */
  q: number;
  /** How much the groove leaves the player's steps free and pushes the ones between. */
  syncopation: number;
  /** How far the chords reach for sevenths. */
  tension: number;
}

export const plain = (): Modulation => ({ answer: 0, duck: 0, cutoff: 0, q: 0, syncopation: 0, tension: 0 });

/** How fast each kind of energy fades, per second. */
const FADE = { fire: 1.1, chain: 0.45, impact: 1.8 } as const;
const EASE = 6;

/** Remembers what the player has been doing for a few seconds, and says how the music should answer. */
export class ActionAdaptiveState {
  readonly energy = { fire: 0, chain: 0, impact: 0 };
  readonly now: Modulation = plain();

  hit({ energy }: Pick<ActionDef, "energy">, strength = 1): void {
    for (const k of ["fire", "chain", "impact"] as const) this.energy[k] = clamp01(this.energy[k] + (energy[k] ?? 0) * clamp01(strength));
  }

  update(dt: number, { engine, chain }: Drive, phrase: Pick<PhraseShape, "phraseEnergy" | "density">): Modulation {
    const { energy, now } = this;
    for (const k of ["fire", "chain", "impact"] as const) energy[k] *= Math.exp(-FADE[k] * dt);
    const flow = clamp01(Math.max(energy.chain, chain));
    const busy = clamp01(energy.fire * 0.6 + energy.impact * 0.6 + flow * 0.4);
    const want: Modulation = {
      // A crowded loop has no need of an answer.
      answer: clamp01(phrase.phraseEnergy * 0.7 + energy.impact * 0.3 + energy.chain * 0.25) * clamp01(1.3 - phrase.density * 1.6),
      duck: clamp01(engine * 0.5 + flow * 0.2 + energy.impact * 0.25),
      cutoff: clamp01(flow * 0.6 + engine * 0.2 + energy.fire * 0.3) * 1.2,
      q: clamp01(flow * 0.7 + energy.fire * 0.3) * 4,
      syncopation: clamp01(phrase.phraseEnergy * 0.8 + busy * 0.2),
      tension: clamp01(flow * 0.5 + busy * 0.4),
    };
    for (const k of Object.keys(want) as (keyof Modulation)[]) now[k] = damp(now[k], want[k], EASE, dt);
    return now;
  }
}
