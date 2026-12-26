import { clamp01, damp, smoothstep } from "@demos/core";
import { BAR } from "./seed.ts";

/** `rest`, then `build` while loop and gauge climb, `peak` when both are full, `drop` when it breaks. */
export type DropPhase = "rest" | "build" | "peak" | "drop";

const BUILD_AT = 0.3;
const PEAK_AT = 0.9;
/** A peak nobody spends breaks by itself, once. The gauge must be spent to below this before that can happen again. */
const REARM = 0.6;
/** How far the build goes until then, so that the roll does not run on for ever. */
const HELD = 0.6;
/** Beats a drop lasts. */
const LENGTH = 8;
/** The weakest a drop can be. */
const LEAST = 0.45;

/**
 * Winds the music up as the player's loop and boost gauge fill, and lets it go when the boost is fired. A full gauge with
 * no loop behind it does not build, and neither does a good loop with nothing in the gauge.
 */
export class BuildAndDrop {
  phase: DropPhase = "rest";
  /** 0 to 1, how far the build has wound up. */
  build = 0;
  /** How strong the last drop was, 0.45 to 1. */
  strength = 0;
  /** How many there have been. A listener can tell a new one by this. */
  drops = 0;
  private began = -Infinity;
  private beats = 0;
  private armed = true;
  private peaked = -1;

  /** 1 as a drop lands, fading to 0 when it is over. */
  get drop(): number {
    return this.phase === "drop" ? this.strength * (1 - smoothstep(0.88, 1, (this.beats - this.began) / LENGTH)) : 0;
  }

  update(dt: number, beats: number, groove: number, gauge: number): void {
    const bar = Math.floor((beats * 4) / BAR);
    const before = Math.floor((this.beats * 4) / BAR);
    this.beats = beats;
    if (this.phase === "drop") {
      if (beats - this.began < LENGTH) return;
      this.phase = "rest";
    }
    if (gauge < REARM) this.armed = true;
    const want = (this.armed ? 1 : HELD) * clamp01(gauge) ** 1.1 * (0.2 + 0.8 * clamp01(groove / 0.7));
    this.build = damp(this.build, want, want > this.build ? 1.6 : 3, dt);
    const high = this.build >= PEAK_AT;
    if (!high) this.peaked = -1;
    else if (this.peaked < 0) this.peaked = bar;
    this.phase = high ? "peak" : this.build >= BUILD_AT ? "build" : "rest";
    // Left alone at the top, it holds for a whole bar and breaks on the next first beat.
    if (high && bar > before && bar > this.peaked + 1) this.fire(beats);
  }

  /** The player has let the boost go. `needs` is how far the build must have come for that to count. */
  fire(beats: number, needs = 0): boolean {
    if (this.phase === "drop" || this.build < needs) return false;
    this.strength = Math.max(LEAST, this.build);
    this.phase = "drop";
    this.began = this.beats = beats;
    this.build = 0;
    this.armed = false;
    this.peaked = -1;
    this.drops++;
    return true;
  }

  /** Snare hits in a sixteenth: none, every other one, every one, then two. */
  rollAt(step: number): 0 | 1 | 2 {
    const { build } = this;
    if (this.phase === "drop" || build < 0.45) return 0;
    if (build < 0.62) return step % 4 === 0 ? 1 : 0;
    if (build < 0.78) return step % 2 === 0 ? 1 : 0;
    return build < PEAK_AT ? 1 : 2;
  }
}
