import { hashString, SeededRng } from "@demos/core";

/**
 * An endless row of numbered things, of which only the last `size` are kept. The objects are made once and filled again,
 * so a run of any length allocates nothing new, and each is filled from its own seed, so number 40 is the same whether the
 * 39 before it were made or not.
 */
export class Chunks<T> {
  /** Number of the oldest one kept, and one past the newest. */
  first = 0;
  end = 0;
  readonly slots: readonly T[];
  private readonly fill: (slot: T, k: number, rng: SeededRng) => void;
  private seed = 0;

  constructor(size: number, blank: () => T, fill: (slot: T, k: number, rng: SeededRng) => void) {
    this.slots = Array.from({ length: size }, blank);
    this.fill = fill;
  }

  /** Starts again from number 0. */
  restart(seed: number): void {
    this.seed = seed;
    this.first = this.end = 0;
  }

  /** Makes the next one, in the place of the oldest if there is no room. */
  push(): T {
    const k = this.end++;
    this.first = Math.max(0, this.end - this.slots.length);
    const slot = this.slots[k % this.slots.length]!;
    this.fill(slot, k, new SeededRng(hashString(`${this.seed}/${k}`)));
    return slot;
  }

  at(k: number): T | null {
    return k >= this.first && k < this.end ? this.slots[k % this.slots.length]! : null;
  }

  /** The ones kept, oldest first. */
  *[Symbol.iterator](): IterableIterator<T> {
    for (let k = this.first; k < this.end; k++) yield this.slots[k % this.slots.length]!;
  }
}
