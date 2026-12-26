import { clamp01, damp, lerp } from "@demos/core";
import { BANDS, type Beat, stillBeat } from "../content/beat.ts";
import type { Step } from "./score.ts";

const LOW = 38;
const HIGH = 13000;
/** Quietest level that counts, dB, and how much is added per octave so that high notes get their share. */
const FLOOR = -82;
const TILT = 3;

/** First bin of each band, and one past the last. Every band has at least one bin of its own. */
export function bandEdges(bins: number, rate: number): number[] {
  const width = rate / 2 / bins;
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.round((LOW * (HIGH / LOW) ** (i / BANDS)) / width));
  for (let i = 1; i <= BANDS; i++) edges[i] = Math.max(edges[i]!, edges[i - 1]! + 1);
  return edges.map((e) => Math.min(e, bins));
}

/** Folds a spectrum in decibels into 16 bands from 0 to 1. Silence and rubbish both come out as 0. */
export function foldBands(spectrum: Float32Array, rate: number, out: Float32Array): void {
  const edges = bandEdges(spectrum.length, rate);
  for (let b = 0; b < BANDS; b++) {
    let top = -Infinity;
    for (let i = edges[b]!; i < edges[b + 1]!; i++) if (spectrum[i]! > top) top = spectrum[i]!;
    const level = (top + TILT * (b / BANDS) * Math.log2(HIGH / LOW) - FLOOR) / -FLOOR;
    out[b] = Number.isFinite(level) ? clamp01(level) : 0;
  }
}

/** What the bands would be for one step of the score, for when nothing can be heard yet. */
export function imagine(step: Step, since: number, out: Float32Array): void {
  const fall = (rate: number) => Math.exp(-since * rate);
  for (let b = 0; b < BANDS; b++) {
    const k = b / (BANDS - 1);
    let v = 0.08;
    if (step.kick) v += 0.85 * fall(7) * clamp01(1 - k * 4);
    if (step.bass) v += 0.5 * fall(5) * clamp01(1 - Math.abs(k - 0.2) * 5);
    if (step.groove?.sub) v += 0.7 * fall(4) * clamp01(1 - k * 5);
    if (step.groove?.loop) v += 0.3 * fall(7) * clamp01(1 - Math.abs(k - 0.45) * 5);
    if (step.arp !== null) v += 0.5 * fall(6) * clamp01(1 - Math.abs(k - 0.35 - (step.arp % 12) / 40) * 6);
    if (step.snare) v += 0.55 * fall(9) * clamp01(1 - Math.abs(k - 0.65) * 3);
    if (step.hat) v += 0.45 * fall(14) * clamp01(k * 3 - 1.9);
    out[b] = clamp01(v);
  }
}

/** 1 on the beat, falling away before the next one. `beats` counts from the start of the tune. */
export const pulseAt = (beats: number): number => (Number.isFinite(beats) ? Math.exp(-(((beats % 1) + 1) % 1) * 4.2) : 0);

/** Turns raw bands into something worth drawing: quick to rise, slow to fall, and level whatever the loudness. */
export class Listener {
  readonly beat: Beat = stillBeat();
  private peak = 0.5;

  hear(raw: Float32Array, beats: number, dt: number): Beat {
    const { beat } = this;
    let top = 0;
    for (const v of raw) top = Math.max(top, v);
    this.peak = top > this.peak ? top : Math.max(0.35, damp(this.peak, top, 0.25, dt));
    for (let i = 0; i < BANDS; i++) {
      // The quiet half of the range is mostly the tail of the last note, so it is pushed down.
      const want = clamp01((raw[i]! / this.peak - 0.35) / 0.65) ** 1.4;
      const was = beat.bands[i]!;
      beat.bands[i] = damp(was, want, want > was ? 34 : 7, dt);
    }
    const mean = (a: number, b: number) => {
      let sum = 0;
      for (let i = a; i < b; i++) sum += beat.bands[i]!;
      return sum / (b - a);
    };
    beat.bass = mean(0, 4);
    beat.mid = mean(4, 10);
    beat.high = mean(10, BANDS);
    beat.pulse = pulseAt(beats) * lerp(0.55, 1, beat.bass);
    return beat;
  }
}
