import { Voice } from "./voice.ts";

type Recipe = (seed: number) => Float32Array<ArrayBuffer>;
const v = (s: number, seed: number) => new Voice(s, seed);

const step = (low: number, gain: number, high = 0): Recipe => (s) =>
  v(0.2, s).noise({ low: low * (0.85 + (s % 5) * 0.07), high, decay: 0.032, gain }).noise({ at: 0.05, low: low * 1.6, high: 300, decay: 0.02, gain: gain * 0.4 }).tone({ f: 92, to: 52, decay: 0.024, gain: gain * 0.5 }).done();
const chime = (notes: readonly number[], gap: number, decay: number, gain: number): Recipe => (s) => {
  const o = v(notes.length * gap + decay * 5, s);
  notes.forEach((f, i) => o.tone({ at: i * gap, f, decay, gain, attack: 0.006 }).tone({ at: i * gap, f: f * 2.01, decay: decay * 0.5, gain: gain * 0.3 }));
  return o.done();
};
/** A servo: a whine that starts, holds and stops against something. */
const motor = (seconds: number, f: number, gain: number, thud: number): Recipe => (s) =>
  v(seconds + 0.5, s)
    .tone({ f: f * 0.7, to: f, sweep: 0.12, decay: seconds * 0.7, gain, attack: 0.08, shape: "saw", fm: 0.02, ratio: 0.21 })
    .noise({ low: f * 6, high: 200, decay: seconds * 0.5, gain: gain * 1.4, attack: 0.05 })
    .tone({ at: seconds, f: 95, to: 42, decay: 0.09, gain: thud })
    .noise({ at: seconds, low: 1100, decay: 0.05, gain: thud * 0.8 })
    .done(1.2);

/** Name to recipe, number of variations, and loudness. Everything the ship and the worlds do is made here. */
export const SOUNDS: Readonly<Record<string, readonly [Recipe, number, number]>> = {
  "fire-pulse": [(s) => v(0.4, s).tone({ f: 1250 + (s % 4) * 50, to: 190, sweep: 0.045, decay: 0.07, gain: 0.8, shape: "saw", fm: 0.25 }).noise({ low: 3200, to: 500, high: 300, decay: 0.05, gain: 0.9 }).tone({ f: 150, to: 60, decay: 0.06, gain: 0.9 }).done(1.4), 4, 0.4],
  "fire-cannon": [(s) => v(0.8, s).noise({ low: 4600, to: 320, sweep: 0.05, decay: 0.1, gain: 2.3 }).tone({ f: 175, to: 40, sweep: 0.04, decay: 0.13, gain: 1.7 }).noise({ at: 0.06, low: 620, decay: 0.16, gain: 0.7 }).click(0.24, 0.2, 900).done(1.8), 4, 0.6],
  "fire-lance": [(s) => v(1.3, s).tone({ f: 2900, to: 170, sweep: 0.07, decay: 0.2, gain: 0.7, shape: "saw", fm: 0.4 }).noise({ low: 8000, to: 500, sweep: 0.1, decay: 0.16, gain: 1.3 }).tone({ f: 110, to: 32, sweep: 0.07, decay: 0.3, gain: 1.3 }).tone({ at: 0.05, f: 1090, decay: 0.3, gain: 0.1, fm: 0.02 }).done(1.5), 3, 0.6],
  "fire-raider": [(s) => v(0.32, s).tone({ f: 860 + (s % 4) * 40, to: 210, sweep: 0.05, decay: 0.07, gain: 0.9, shape: "square", fm: 0.3 }).noise({ low: 2600, high: 500, decay: 0.04, gain: 0.8 }).done(1.2), 4, 0.36],
  "fire-sentry": [(s) => v(0.45, s).tone({ f: 540, to: 84, sweep: 0.05, decay: 0.09, gain: 1, shape: "square", fm: 0.2 }).noise({ low: 2400, to: 380, decay: 0.07, gain: 1.4 }).done(1.6), 3, 0.5],
  "fire-cutter": [(s) => v(0.3, s).tone({ f: 1500, to: 420, sweep: 0.03, decay: 0.05, gain: 0.7, shape: "saw", fm: 0.4 }).noise({ low: 6200, high: 1500, decay: 0.05, gain: 0.8 }).done(1.1), 3, 0.38],
  hit: [(s) => v(0.12, s).tone({ f: 1500, decay: 0.016, gain: 0.6, shape: "tri" }).noise({ low: 5600, high: 2000, decay: 0.012, gain: 0.6 }).done(), 3, 0.35],
  "shield-hit": [(s) => v(0.5, s).tone({ f: 880, to: 390, decay: 0.1, gain: 0.5, fm: 0.4 }).noise({ low: 4200, high: 900, decay: 0.07, gain: 0.7 }).done(), 3, 0.42],
  "hull-hit": [(s) => v(0.9, s).tone({ f: 130, to: 44, decay: 0.12, gain: 1.5 }).noise({ low: 2200, to: 260, decay: 0.12, gain: 1.8 }).tone({ f: 415 + (s % 3) * 40, decay: 0.16, gain: 0.3, fm: 0.8, ratio: 2.3 }).done(1.4), 4, 0.7],
  explosion: [(s) => v(2.8, s).noise({ low: 3600, to: 120, sweep: 0.15, decay: 0.4, gain: 2.6 }).tone({ f: 105, to: 24, sweep: 0.13, decay: 0.45, gain: 1.9 }).noise({ at: 0.12, low: 420, to: 80, sweep: 0.5, decay: 0.65, gain: 1.6 }).done(1.7), 3, 0.85],
  hurt: [(s) => v(0.4, s).tone({ f: 165, to: 66, decay: 0.08, gain: 1.2 }).noise({ low: 850, decay: 0.06, gain: 1.4 }).done(1.3), 3, 0.6],
  alarm: [(s) => { const o = v(1.7, s); for (let i = 0; i < 3; i++) o.tone({ at: i * 0.5, f: 610, to: 560, decay: 0.12, gain: 0.5, attack: 0.012, shape: "tri" }).tone({ at: i * 0.5 + 0.16, f: 460, decay: 0.14, gain: 0.45, attack: 0.012, shape: "tri" }); return o.done(0.9); }, 1, 0.42],
  contact: [chime([523, 466], 0.17, 0.2, 0.4), 1, 0.42],
  "sentry-wake": [(s) => v(1.6, s).tone({ f: 70, to: 240, sweep: 0.5, decay: 0.45, gain: 0.7, attack: 0.1, shape: "saw", fm: 0.3, ratio: 0.12 }).click(0.7, 0.6, 700).click(0.86, 0.6, 900).tone({ at: 1, f: 720, decay: 0.12, gain: 0.35, shape: "square" }).done(1.2), 2, 0.6],
  gear: [motor(1.5, 170, 0.3, 1.1), 1, 0.45],
  airlock: [(s) => v(2.6, s).noise({ low: 5200, to: 900, sweep: 0.5, high: 500, decay: 0.45, gain: 0.9, attack: 0.03 }).tone({ at: 0.55, f: 90, to: 128, sweep: 0.2, decay: 0.7, gain: 0.35, attack: 0.1, shape: "saw", fm: 0.02 }).tone({ at: 1.75, f: 100, to: 44, decay: 0.1, gain: 1.2 }).noise({ at: 1.75, low: 1200, decay: 0.06, gain: 0.9 }).done(1.2), 1, 0.55],
  clang: [(s) => v(1.4, s).tone({ f: 210, decay: 0.3, gain: 0.6, fm: 0.6, ratio: 2.71 }).tone({ f: 88, to: 50, decay: 0.12, gain: 1.4 }).noise({ low: 2400, decay: 0.07, gain: 1.3 }).done(1.3), 3, 0.6],
  clamp: [(s) => v(1.2, s).tone({ f: 120, to: 46, decay: 0.1, gain: 1.5 }).noise({ low: 1500, decay: 0.05, gain: 1.2 }).click(0.28, 0.5, 800).tone({ at: 0.28, f: 260, decay: 0.2, gain: 0.25, fm: 0.5, ratio: 2.3 }).noise({ at: 0.4, low: 3600, high: 800, decay: 0.14, gain: 0.4, attack: 0.05 }).done(1.2), 2, 0.6],
  touchdown: [(s) => v(1.5, s).tone({ f: 78, to: 30, decay: 0.18, gain: 1.7 }).noise({ low: 900, to: 180, sweep: 0.2, decay: 0.25, gain: 1.4 }).tone({ at: 0.12, f: 190, to: 130, decay: 0.12, gain: 0.25, fm: 0.4 }).done(1.3), 2, 0.75],
  liftoff: [(s) => v(2.4, s).noise({ low: 260, to: 1900, sweep: 0.5, decay: 0.7, gain: 1.6, attack: 0.25 }).tone({ f: 44, to: 82, sweep: 0.6, decay: 0.8, gain: 0.9, attack: 0.2 }).done(1.3), 1, 0.65],
  torch: [(s) => v(4, s).noise({ low: 140, to: 1200, sweep: 0.9, decay: 1.2, gain: 1.9, attack: 0.5 }).tone({ f: 30, to: 58, sweep: 0.8, decay: 1.4, gain: 1.2, attack: 0.4 }).tone({ f: 420, to: 1240, sweep: 0.9, decay: 0.6, gain: 0.08, attack: 0.5, shape: "saw" }).done(1.4), 1, 0.75],
  cryo: [(s) => v(3.6, s).noise({ low: 6800, to: 1200, sweep: 0.9, high: 1400, decay: 0.8, gain: 0.8, attack: 0.15 }).tone({ f: 392, to: 196, sweep: 0.8, decay: 1, gain: 0.3, attack: 0.2 }).tone({ f: 588, to: 294, sweep: 0.8, decay: 0.8, gain: 0.18, attack: 0.2 }).tone({ at: 0.1, f: 74, to: 44, decay: 0.3, gain: 0.8 }).done(), 1, 0.6],
  "step-deck": [(s) => v(0.24, s).noise({ low: 1900, high: 200, decay: 0.024, gain: 1 }).tone({ f: 320 + (s % 5) * 19, decay: 0.035, gain: 0.13, fm: 0.5 }).tone({ f: 96, to: 56, decay: 0.026, gain: 0.7 }).done(), 5, 0.36],
  "step-grit": [step(1300, 1, 180), 5, 0.4],
  "step-rock": [step(1700, 0.9, 200), 5, 0.4],
  "step-ice": [(s) => v(0.26, s).noise({ low: 5200, to: 2300, high: 900, decay: 0.045, gain: 1.1 }).noise({ at: 0.05, low: 6400, high: 2500, decay: 0.03, gain: 0.5 }).tone({ f: 105, to: 60, decay: 0.02, gain: 0.5 }).done(), 5, 0.42],
  switch: [(s) => v(0.12, s).click(0, 0.5, 1700).click(0.035, 0.3, 1100).done(), 2, 0.34],
  deny: [(s) => v(0.4, s).tone({ f: 196, decay: 0.07, gain: 0.5, shape: "tri" }).tone({ at: 0.12, f: 147, decay: 0.11, gain: 0.5, shape: "tri" }).done(0.9), 1, 0.5],
  chime: [chime([523, 659, 784], 0.11, 0.26, 0.3), 1, 0.4],
  cash: [chime([880, 1175], 0.07, 0.12, 0.3), 1, 0.38],
  ping: [(s) => v(1.8, s).tone({ f: 1180, decay: 0.36, gain: 0.4, attack: 0.004 }).tone({ at: 0.42, f: 1180, decay: 0.26, gain: 0.12 }).tone({ at: 0.84, f: 1180, decay: 0.2, gain: 0.05 }).done(), 1, 0.4],
  sweep: [(s) => { const o = v(5, s); for (let i = 0; i < 9; i++) o.tone({ at: i * 0.45, f: 440 * 2 ** ([0, 3, 7, 10, 12, 15, 12, 10, 7][i]! / 12), decay: 0.22, gain: 0.2, attack: 0.02 }); return o.noise({ low: 1500, to: 3400, sweep: 2, high: 1100, decay: 1.4, gain: 0.25, attack: 0.6 }).done(); }, 1, 0.4],
  stow: [(s) => v(0.9, s).click(0, 0.5, 800).noise({ at: 0.04, low: 1500, to: 480, sweep: 0.2, high: 180, decay: 0.16, gain: 0.8, attack: 0.04 }).tone({ at: 0.32, f: 86, to: 50, decay: 0.08, gain: 1 }).done(), 2, 0.5],
  repair: [(s) => { const o = v(1.3, s); for (let i = 0; i < 6; i++) o.click(i * 0.055, 0.35, 1300 + i * 60); return o.tone({ at: 0.5, f: 392, to: 523, sweep: 0.1, decay: 0.2, gain: 0.32 }).tone({ at: 0.62, f: 784, decay: 0.2, gain: 0.2 }).done(); }, 1, 0.5],
  refine: [(s) => v(2.6, s).noise({ low: 900, to: 2600, sweep: 0.7, high: 200, decay: 0.6, gain: 0.9, attack: 0.15 }).tone({ f: 62, to: 118, sweep: 0.6, decay: 0.7, gain: 0.6, attack: 0.1, shape: "saw", fm: 0.05 }).tone({ at: 1.5, f: 660, decay: 0.24, gain: 0.28 }).done(1.2), 1, 0.5],
  chip: [(s) => v(0.22, s).noise({ low: 4800, high: 1100, decay: 0.025, gain: 1.1 }).tone({ f: 1900 + (s % 5) * 170, decay: 0.05, gain: 0.22, fm: 0.3, ratio: 2.4 }).done(), 5, 0.34],
  crumble: [(s) => { const o = v(1.3, s); for (let i = 0; i < 7; i++) o.noise({ at: i * 0.07 * (1 + (s % 3) * 0.1), low: 2600 - i * 230, high: 240, decay: 0.06, gain: 1.2 - i * 0.1 }); return o.tone({ f: 92, to: 42, decay: 0.12, gain: 1 }).done(1.2); }, 3, 0.55],
  rover: [(s) => v(1.1, s).click(0, 0.4, 700).tone({ at: 0.08, f: 55, to: 128, sweep: 0.2, decay: 0.35, gain: 0.55, attack: 0.05, shape: "saw", fm: 0.05 }).noise({ at: 0.05, low: 900, decay: 0.12, gain: 0.7 }).done(1.2), 1, 0.5],
  ice: [(s) => v(2.2, s).tone({ f: 1500, to: 190, sweep: 0.05, decay: 0.2, gain: 0.6, fm: 0.25, ratio: 0.5 }).noise({ low: 6800, to: 900, high: 500, decay: 0.09, gain: 1.6 }).tone({ at: 0.16, f: 760, to: 120, sweep: 0.12, decay: 0.4, gain: 0.35, fm: 0.2 }).noise({ at: 0.3, low: 420, decay: 0.4, gain: 0.8 }).done(1.3), 4, 0.7],
  geyser: [(s) => v(3.4, s).noise({ low: 700, to: 4600, sweep: 0.4, high: 260, decay: 0.8, gain: 1.6, attack: 0.18 }).tone({ f: 52, to: 36, decay: 0.7, gain: 1, attack: 0.1 }).done(1.2), 2, 0.7],
  rumble: [(s) => v(3.2, s).noise({ low: 190, to: 70, sweep: 0.8, decay: 0.9, gain: 3, attack: 0.3 }).tone({ f: 38, to: 27, decay: 0.9, gain: 0.8, attack: 0.3 }).done(1.2), 2, 0.7],
  thunder: [(s) => v(5.5, s).noise({ low: 7200, to: 800, sweep: 0.06, high: 420, decay: 0.09, gain: 2.3 }).noise({ at: 0.1, low: 900, to: 110, sweep: 0.5, decay: 0.7, gain: 2.5 }).tone({ at: 0.08, f: 66, to: 27, sweep: 0.3, decay: 0.8, gain: 1.2 }).noise({ at: 1.2 + (s % 3) * 0.2, low: 320, to: 80, sweep: 0.8, decay: 0.9, gain: 1.7, attack: 0.25 }).done(1.5), 3, 0.9],
  tick: [(s) => v(0.06, s).tone({ f: 1400, decay: 0.01, gain: 0.3 }).done(), 1, 0.22],
};
