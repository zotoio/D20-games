import { SeededRng, clamp } from "@demos/core";
import { SPECIES } from "../content/species/index.ts";
import { VOCAL_EVENTS, type VocalEvent } from "./wildlife-vocals.ts";

export const RATE = 44100;
const TAU = Math.PI * 2;

/** Tiny offline synthesiser. Every sound is a function of time written into a buffer once, then replayed. */
class Voice {
  readonly out: Float32Array;
  private readonly rng: SeededRng;

  constructor(seconds: number, seed: number) {
    this.out = new Float32Array(Math.ceil(seconds * RATE));
    this.rng = new SeededRng(seed);
  }

  /** Swept oscillator with exponential decay. */
  tone(o: { at?: number; f: number; to?: number; sweep?: number; decay: number; gain: number; attack?: number; shape?: "sine" | "saw" | "square" | "tri"; fm?: number; fmRatio?: number }): this {
    const start = Math.floor((o.at ?? 0) * RATE);
    let phase = 0;
    let mod = 0;
    const attack = o.attack ?? 0.002;
    for (let i = start; i < this.out.length; i++) {
      const t = (i - start) / RATE;
      const f = o.to === undefined ? o.f : o.to + (o.f - o.to) * Math.exp(-t / (o.sweep ?? 0.05));
      mod += (f * (o.fmRatio ?? 1.41)) / RATE;
      phase += (f * (1 + (o.fm ?? 0) * Math.sin(TAU * mod))) / RATE;
      const p = phase - Math.floor(phase);
      const s = o.shape === "saw" ? p * 2 - 1 : o.shape === "square" ? (p < 0.5 ? 1 : -1) : o.shape === "tri" ? 1 - 4 * Math.abs(p - 0.5) : Math.sin(TAU * phase);
      const e = Math.min(1, t / attack) * Math.exp(-t / o.decay);
      if (t > o.decay * 8) break;
      this.out[i]! += s * e * o.gain;
    }
    return this;
  }

  /** Filtered noise burst. Cutoffs can sweep. */
  noise(o: { at?: number; low: number; lowTo?: number; high?: number; sweep?: number; decay: number; gain: number; attack?: number; q?: number }): this {
    const start = Math.floor((o.at ?? 0) * RATE);
    let lp = 0;
    let bp = 0;
    let hp = 0;
    let last = 0;
    const attack = o.attack ?? 0.001;
    const hpk = o.high ? Math.exp((-TAU * o.high) / RATE) : 0;
    for (let i = start; i < this.out.length; i++) {
      const t = (i - start) / RATE;
      if (t > o.decay * 8) break;
      const f = o.lowTo === undefined ? o.low : o.lowTo + (o.low - o.lowTo) * Math.exp(-t / (o.sweep ?? 0.08));
      const k = clamp(2 * Math.sin((Math.PI * Math.min(f, RATE / 6.5)) / RATE), 0, 0.95);
      const n = this.rng.next() * 2 - 1;
      lp += k * bp;
      bp += k * (n - lp - (o.q ?? 1) * bp);
      let s = lp;
      if (o.high) {
        hp = hpk * (hp + s - last);
        last = s;
        s = hp;
      }
      this.out[i]! += s * Math.min(1, t / attack) * Math.exp(-t / o.decay) * o.gain;
    }
    return this;
  }

  click(at: number, gain: number, f = 2400): this {
    return this.tone({ at, f, to: f * 0.4, sweep: 0.004, decay: 0.007, gain, shape: "square" }).noise({ at, low: 5200, decay: 0.008, gain });
  }

  /** Soft-clips and fades the tail so nothing pops. */
  done(drive = 1): Float32Array {
    const n = this.out.length;
    const fade = Math.min(n, Math.floor(RATE * 0.02));
    for (let i = 0; i < n; i++) this.out[i] = Math.tanh(this.out[i]! * drive) * (i > n - fade ? (n - i) / fade : 1);
    return this.out;
  }
}

type Recipe = (seed: number) => Float32Array;
const v = (s: number, seed: number) => new Voice(s, seed);

const step = (low: number, gain: number, high = 0): Recipe => (s) => v(0.16, s).noise({ low: low * (0.85 + (s % 5) * 0.07), high, decay: 0.03, gain }).noise({ at: 0.045, low: low * 1.6, high: 300, decay: 0.018, gain: gain * 0.4 }).tone({ f: 95, to: 55, decay: 0.022, gain: gain * 0.5 }).done();
const reload = (parts: readonly [number, number, number][]): Recipe => (s) => {
  const o = v(Math.max(...parts.map((p) => p[0])) + 0.2, s);
  for (const [at, g, f] of parts) o.click(at, g, f).noise({ at, low: f * 1.2, high: 500, decay: 0.03, gain: g * 0.8 });
  return o.done();
};
const chime = (notes: readonly number[], gap: number, decay: number, gain: number): Recipe => (s) => {
  const o = v(notes.length * gap + decay * 5, s);
  notes.forEach((f, i) => o.tone({ at: i * gap, f, decay, gain, attack: 0.004 }).tone({ at: i * gap, f: f * 2.01, decay: decay * 0.5, gain: gain * 0.35 }));
  return o.done();
};

/** Name to [recipe, number of variations, loudness]. */
export const SOUNDS: Record<string, readonly [Recipe, number, number]> = {
  "fire-pistol": [(s) => v(0.42, s).noise({ low: 3800, lowTo: 420, sweep: 0.018, decay: 0.035, gain: 1.15 }).tone({ f: 140, to: 48, sweep: 0.025, decay: 0.08, gain: 1.15 }).tone({ f: 62, to: 28, sweep: 0.04, decay: 0.12, gain: 0.7 }).click(0.004, 0.55, 1800).done(1.35), 5, 0.52],
  "fire-rifle": [(s) => v(0.72, s).noise({ low: 3600, lowTo: 260, sweep: 0.02, decay: 0.04, gain: 1.35 }).tone({ f: 110, to: 36, sweep: 0.028, decay: 0.12, gain: 1.55 }).tone({ f: 54, to: 22, sweep: 0.05, decay: 0.18, gain: 1.25 }).click(0.005, 0.7, 1600).noise({ at: 0.02, low: 480, lowTo: 90, sweep: 0.16, decay: 0.2, gain: 0.7 }).done(1.45), 6, 0.62],
  "fire-hmg": [(s) => v(1.15, s).noise({ low: 4200, lowTo: 180, sweep: 0.02, decay: 0.05, gain: 2.05 }).tone({ f: 78, to: 24, sweep: 0.03, decay: 0.2, gain: 2.7 }).tone({ f: 42, to: 16, sweep: 0.07, decay: 0.34, gain: 2.85 }).tone({ f: 24, to: 12, sweep: 0.09, decay: 0.42, gain: 2.15 }).tone({ f: 980, to: 220, sweep: 0.016, decay: 0.03, gain: 0.16, shape: "saw" }).click(0.006, 1.05, 1540).click(0.038, 0.95, 620).noise({ at: 0.028, low: 520, lowTo: 70, sweep: 0.22, decay: 0.36, gain: 1.2 }).done(2.05), 6, 0.88],
  "fire-flame": [(s) => v(0.6, s).noise({ low: 1400, lowTo: 500, sweep: 0.3, decay: 0.3, gain: 1.35, attack: 0.06 }).noise({ low: 3200, high: 1200, decay: 0.2, gain: 0.35, attack: 0.05 }).tone({ f: 62, to: 48, decay: 0.25, gain: 0.4, attack: 0.05 }).done(1.1), 4, 0.5],
  "fire-crackle": [(s) => v(0.22, s).noise({ low: 4200, high: 900, decay: 0.05, gain: 0.9 }).click(0.04, 0.35, 1400).noise({ at: 0.08, low: 1600, decay: 0.06, gain: 0.5 }).done(), 4, 0.4],
  "fire-roar": [(s) => v(1.4, s).noise({ low: 700, lowTo: 220, sweep: 0.8, decay: 0.7, gain: 1.4, attack: 0.25 }).tone({ f: 48, to: 36, decay: 0.6, gain: 0.5, attack: 0.2 }).done(1.1), 3, 0.5],
  "fire-scatter": [(s) => v(1.05, s).noise({ low: 5600, lowTo: 280, sweep: 0.045, decay: 0.13, gain: 2.7 }).tone({ f: 150, to: 32, sweep: 0.035, decay: 0.16, gain: 1.95 }).tone({ f: 68, to: 28, sweep: 0.05, decay: 0.2, gain: 1.35 }).noise({ at: 0.05, low: 620, decay: 0.24, gain: 0.85 }).click(0.4, 0.4, 1400).click(0.54, 0.44, 980).done(1.85), 5, 0.78],
  "fire-rail": [(s) => v(1.45, s).tone({ f: 3400, to: 160, sweep: 0.05, decay: 0.18, gain: 0.78, shape: "saw", fm: 0.5 }).noise({ low: 9200, lowTo: 420, sweep: 0.08, decay: 0.16, gain: 1.75 }).tone({ f: 96, to: 26, sweep: 0.07, decay: 0.36, gain: 1.55 }).tone({ at: 0.06, f: 1240, decay: 0.32, gain: 0.14, fm: 0.02 }).noise({ at: 0.08, low: 500, decay: 0.28, gain: 0.5 }).done(1.65), 4, 0.8],
  "fire-arc": [(s) => v(0.78, s).tone({ f: 220, to: 52, sweep: 0.055, decay: 0.12, gain: 1.65 }).tone({ f: 78, to: 30, sweep: 0.06, decay: 0.16, gain: 1.15 }).noise({ low: 1900, lowTo: 340, decay: 0.09, gain: 1.45 }).click(0.3, 0.26, 860).done(1.45), 4, 0.76],
  "fire-turret": [(s) => v(0.35, s).noise({ low: 4200, lowTo: 500, sweep: 0.02, decay: 0.05, gain: 1.9 }).tone({ f: 210, to: 55, sweep: 0.02, decay: 0.07, gain: 1.4 }).done(1.8), 4, 0.5],
  "fire-drone": [(s) => v(0.3, s).tone({ f: 1500 + (s % 4) * 60, to: 280, sweep: 0.05, decay: 0.07, gain: 0.8, shape: "saw", fm: 0.3 }).noise({ low: 3000, high: 700, decay: 0.03, gain: 0.7 }).done(1.2), 3, 0.42],
  "fire-mech": [(s) => v(0.4, s).tone({ f: 620, to: 95, sweep: 0.04, decay: 0.09, gain: 1.1, shape: "square", fm: 0.2 }).noise({ low: 2600, lowTo: 400, decay: 0.07, gain: 1.4 }).done(1.6), 3, 0.5],
  explosion: [(s) => v(2.4, s).noise({ low: 3800, lowTo: 130, sweep: 0.13, decay: 0.34, gain: 2.6 }).tone({ f: 110, to: 26, sweep: 0.12, decay: 0.4, gain: 1.9 }).noise({ at: 0.12, low: 420, lowTo: 90, sweep: 0.5, decay: 0.6, gain: 1.6 }).noise({ at: 0.3, low: 4000, high: 1400, decay: 0.25, gain: 0.16, attack: 0.1 }).done(1.7), 3, 0.9],
  emp: [(s) => v(1.6, s).tone({ f: 90, to: 1400, sweep: 0.3, decay: 0.24, gain: 0.7, shape: "saw", fm: 0.8, fmRatio: 0.11 }).tone({ f: 2200, to: 60, sweep: 0.14, decay: 0.4, gain: 0.7, fm: 0.3 }).noise({ low: 7000, lowTo: 300, sweep: 0.3, decay: 0.3, gain: 0.7 }).done(1.3), 2, 0.8],
  "relay-down": [(s) => v(4.5, s).tone({ f: 420, to: 24, sweep: 0.9, decay: 1.5, gain: 0.8, shape: "saw", fm: 0.12 }).tone({ f: 210, to: 12, sweep: 1, decay: 1.6, gain: 0.8 }).noise({ low: 2200, lowTo: 80, sweep: 0.8, decay: 1.1, gain: 1 }).tone({ at: 1.2, f: 62, to: 30, sweep: 0.2, decay: 0.7, gain: 1.3 }).done(1.2), 1, 0.9],
  empty: [(s) => v(0.1, s).click(0, 0.7, 1700).done(), 1, 0.5],
  swap: [(s) => v(0.4, s).noise({ low: 1500, high: 300, decay: 0.07, gain: 0.6, attack: 0.03 }).click(0.2, 0.4, 1300).done(), 2, 0.4],
  "reload-pistol": [reload([[0.12, 0.4, 1600], [0.55, 0.55, 1200], [0.95, 0.45, 1800]]), 1, 0.42],
  "reload-rifle": [reload([[0.2, 0.5, 1400], [0.98, 0.7, 1000], [1.35, 0.6, 1900], [1.43, 0.5, 1500]]), 1, 0.5],
  "reload-hmg": [reload([[0.3, 0.55, 700], [1.4, 0.6, 800], [2.4, 0.7, 1100], [3.0, 0.5, 900]]), 1, 0.58],
  "reload-flame": [reload([[0.25, 0.5, 600], [1.2, 0.55, 500], [2.2, 0.6, 900]]), 1, 0.5],
  "reload-scatter": [reload([[0.25, 0.4, 900], [0.6, 0.45, 1000], [0.95, 0.45, 1100], [1.3, 0.45, 1200], [1.75, 0.7, 1500], [1.86, 0.7, 1100]]), 1, 0.5],
  "reload-rail": [reload([[0.25, 0.6, 700], [1.3, 0.7, 800], [1.95, 0.6, 2300]]), 1, 0.55],
  "reload-arc": [reload([[0.2, 0.6, 800], [0.8, 0.4, 700], [1.2, 0.4, 700], [1.6, 0.4, 700], [2.2, 0.8, 1000]]), 1, 0.55],
  hit: [(s) => v(0.09, s).tone({ f: 1750, decay: 0.014, gain: 0.7, shape: "tri" }).noise({ low: 6000, high: 2500, decay: 0.008, gain: 0.5 }).done(), 2, 0.4],
  crit: [(s) => v(0.22, s).tone({ f: 2350, decay: 0.035, gain: 0.6, shape: "tri" }).tone({ at: 0.03, f: 3130, decay: 0.05, gain: 0.45 }).done(), 1, 0.45],
  kill: [(s) => v(0.28, s).tone({ f: 1480, decay: 0.028, gain: 0.85, shape: "tri" }).tone({ at: 0.035, f: 2220, decay: 0.05, gain: 0.7, shape: "tri" }).tone({ f: 92, to: 42, decay: 0.07, gain: 1.15 }).noise({ low: 4200, high: 900, decay: 0.04, gain: 0.7 }).done(), 1, 0.62],
  gore: [(s) => v(0.32, s).noise({ low: 1800, lowTo: 280, decay: 0.08, gain: 1.35 }).tone({ f: 140, to: 48, decay: 0.07, gain: 0.7 }).noise({ at: 0.04, low: 900, high: 200, decay: 0.1, gain: 0.8 }).done(1.15), 3, 0.58],
  scrap: [(s) => v(0.4, s).noise({ low: 3400, lowTo: 400, decay: 0.09, gain: 1.3 }).tone({ f: 620, to: 180, decay: 0.08, gain: 0.45, fm: 0.6 }).tone({ f: 1800, to: 400, decay: 0.05, gain: 0.22 }).done(1.1), 3, 0.55],
  hurt: [(s) => v(0.35, s).tone({ f: 170, to: 70, decay: 0.07, gain: 1.2 }).noise({ low: 900, decay: 0.05, gain: 1.4 }).done(1.3), 3, 0.7],
  "hurt-shield": [(s) => v(0.35, s).tone({ f: 940, to: 420, decay: 0.07, gain: 0.5, fm: 0.4 }).noise({ low: 4200, high: 900, decay: 0.05, gain: 0.7 }).done(), 3, 0.5],
  death: [(s) => v(2.6, s).tone({ f: 220, to: 38, sweep: 0.5, decay: 0.8, gain: 1, shape: "tri" }).noise({ low: 900, lowTo: 90, sweep: 0.6, decay: 0.7, gain: 1.2 }).done(1.2), 1, 0.8],
  jump: [(s) => v(0.2, s).noise({ low: 800, high: 150, decay: 0.04, gain: 0.8, attack: 0.01 }).done(), 2, 0.35],
  jet: [(s) => v(0.5, s).noise({ low: 3600, lowTo: 900, sweep: 0.12, high: 300, decay: 0.12, gain: 1.4, attack: 0.012 }).tone({ f: 130, to: 210, sweep: 0.1, decay: 0.1, gain: 0.5, shape: "saw" }).done(), 2, 0.55],
  land: [(s) => v(0.3, s).tone({ f: 120, to: 48, decay: 0.06, gain: 1.4 }).noise({ low: 1100, decay: 0.05, gain: 1.1 }).done(), 2, 0.6],
  "step-soil": [step(700, 1.1), 5, 0.42],
  "step-stone": [step(1700, 0.9, 200), 5, 0.4],
  "step-metal": [(s) => v(0.2, s).noise({ low: 2300, high: 250, decay: 0.022, gain: 1 }).tone({ f: 410 + (s % 5) * 23, decay: 0.03, gain: 0.16, fm: 0.5 }).tone({ f: 100, to: 60, decay: 0.02, gain: 0.5 }).done(), 5, 0.4],
  "step-water": [(s) => v(0.34, s).noise({ low: 2600, lowTo: 900, sweep: 0.06, high: 400, decay: 0.07, gain: 1.1, attack: 0.012 }).tone({ at: 0.05, f: 500, to: 900, decay: 0.03, gain: 0.16 }).done(), 4, 0.45],
  splash: [(s) => v(1.1, s).noise({ low: 3400, lowTo: 500, sweep: 0.2, high: 250, decay: 0.22, gain: 1.8, attack: 0.012 }).done(), 1, 0.7],
  burn: [(s) => v(0.4, s).noise({ low: 6500, high: 1800, decay: 0.12, gain: 1.4, attack: 0.02 }).done(), 2, 0.5],
  plate: [(s) => v(0.8, s).tone({ f: 520, decay: 0.16, gain: 0.5, fm: 0.7, fmRatio: 2.71 }).tone({ f: 1130, decay: 0.1, gain: 0.35, fm: 0.4 }).noise({ low: 3000, decay: 0.06, gain: 1.2 }).done(1.2), 2, 0.6],
  crash: [(s) => v(0.95, s).noise({ low: 2900, lowTo: 260, decay: 0.14, gain: 2.0 }).tone({ f: 145, to: 42, decay: 0.14, gain: 1.5 }).tone({ f: 680, decay: 0.14, gain: 0.36, fm: 0.85, fmRatio: 2.3 }).noise({ at: 0.12, low: 5600, high: 1400, decay: 0.14, gain: 0.4 }).done(1.35), 3, 0.72],
  "crash-light": [(s) => v(0.45, s).noise({ low: 2200, lowTo: 420, decay: 0.06, gain: 1.2 }).tone({ f: 185, to: 68, decay: 0.06, gain: 0.9 }).tone({ f: 520, decay: 0.06, gain: 0.22, fm: 0.5, fmRatio: 1.9 }).done(1.1), 3, 0.52],
  "crash-heavy": [(s) => v(1.5, s).noise({ low: 3600, lowTo: 180, decay: 0.24, gain: 2.4 }).tone({ f: 118, to: 28, decay: 0.24, gain: 1.9 }).tone({ f: 740, decay: 0.22, gain: 0.42, fm: 1.0, fmRatio: 2.47 }).noise({ at: 0.16, low: 6200, high: 1200, decay: 0.26, gain: 0.52 }).done(1.45), 3, 0.85],
  suspension: [(s) => v(0.42, s).tone({ f: 96, to: 42, decay: 0.09, gain: 1.5 }).noise({ low: 760, decay: 0.055, gain: 0.9 }).tone({ at: 0.05, f: 310, to: 210, decay: 0.065, gain: 0.16 }).done(), 3, 0.62],
  "suspension-bottom": [(s) => v(0.55, s).tone({ f: 125, to: 32, decay: 0.12, gain: 1.9 }).tone({ at: 0.01, f: 420, to: 180, decay: 0.08, gain: 0.36, fm: 0.65, fmRatio: 2.1 }).noise({ low: 1400, lowTo: 280, decay: 0.09, gain: 1.2 }).done(1.3), 2, 0.78],
  shift: [(s) => v(0.28, s).click(0, 0.55, 580).noise({ at: 0.03, low: 1100, high: 280, decay: 0.04, gain: 0.45 }).click(0.09, 0.42, 820).done(), 2, 0.42],
  blowoff: [(s) => v(0.55, s).noise({ low: 5200, lowTo: 2100, sweep: 0.18, high: 1200, decay: 0.14, gain: 0.95, attack: 0.01, q: 1.8 }).tone({ f: 3100, to: 1900, sweep: 0.15, decay: 0.11, gain: 0.08 }).done(), 2, 0.46],
  mount: [(s) => v(0.4, s).click(0, 0.4, 700).noise({ low: 900, decay: 0.05, gain: 0.8 }).click(0.16, 0.5, 1100).done(), 1, 0.5],
  horn: [(s) => v(0.75, s).tone({ f: 294, decay: 0.5, gain: 0.4, attack: 0.02, shape: "saw" }).tone({ f: 370, decay: 0.5, gain: 0.4, attack: 0.02, shape: "saw" }).done(1.2), 1, 0.55],
  "horn-high": [(s) => v(0.6, s).tone({ f: 740, decay: 0.35, gain: 0.35, attack: 0.01, shape: "square" }).tone({ f: 932, decay: 0.35, gain: 0.3, attack: 0.01, shape: "square" }).done(), 1, 0.4],
  pounce: [(s) => v(0.6, s).tone({ f: 260, to: 640, sweep: 0.12, decay: 0.12, gain: 0.7, shape: "saw", fm: 0.5, fmRatio: 0.31 }).noise({ low: 2400, high: 500, decay: 0.12, gain: 0.8, attack: 0.03 }).done(1.2), 2, 0.6],
  slash: [(s) => v(0.4, s).noise({ low: 7000, lowTo: 1200, sweep: 0.05, high: 900, decay: 0.07, gain: 1.6 }).tone({ f: 170, to: 80, decay: 0.05, gain: 1 }).done(), 2, 0.65],
  stomp: [(s) => v(0.6, s).tone({ f: 78, to: 34, decay: 0.11, gain: 1.7 }).noise({ low: 600, decay: 0.07, gain: 1.2 }).tone({ at: 0.02, f: 240, decay: 0.07, gain: 0.16, fm: 0.8 }).done(1.2), 3, 0.7],
  alert: [(s) => v(0.5, s).tone({ f: 620, decay: 0.07, gain: 0.5, shape: "square" }).tone({ at: 0.11, f: 930, decay: 0.12, gain: 0.5, shape: "square" }).done(0.8), 1, 0.4],
  alarm: [(s) => v(2.2, s).tone({ f: 180, to: 330, sweep: 0.5, decay: 0.8, gain: 0.5, shape: "saw", attack: 0.2, fm: 0.05, fmRatio: 0.02 }).tone({ f: 90, to: 165, sweep: 0.5, decay: 0.8, gain: 0.7, attack: 0.2, shape: "tri" }).done(1.1), 1, 0.6],
  "bot-down": [(s) => v(0.5, s).noise({ low: 1100, decay: 0.08, gain: 1 }).tone({ f: 700, to: 180, sweep: 0.12, decay: 0.12, gain: 0.35 }).done(), 2, 0.6],
  click: [(s) => v(0.06, s).click(0, 0.6, 2200).done(), 1, 0.35],
  hover: [(s) => v(0.05, s).tone({ f: 1250, decay: 0.01, gain: 0.3 }).done(), 1, 0.2],
  denied: [(s) => v(0.35, s).tone({ f: 170, decay: 0.06, gain: 0.6, shape: "square" }).tone({ at: 0.1, f: 130, decay: 0.09, gain: 0.6, shape: "square" }).done(0.8), 1, 0.45],
  crate: [(s) => v(0.8, s).click(0, 0.6, 900).noise({ at: 0.05, low: 1700, lowTo: 500, sweep: 0.2, high: 200, decay: 0.16, gain: 0.8, attack: 0.05 }).tone({ at: 0.3, f: 90, decay: 0.08, gain: 0.8 }).done(), 1, 0.6],
  throw: [(s) => v(0.35, s).noise({ low: 1500, lowTo: 500, high: 200, decay: 0.09, gain: 1, attack: 0.03 }).click(0, 0.3, 2600).done(), 1, 0.45],
  pickup: [chime([784, 1175], 0.055, 0.06, 0.4), 1, 0.4],
  discover: [chime([392, 587, 784], 0.11, 0.3, 0.32), 1, 0.45],
  med: [(s) => v(0.8, s).noise({ low: 4800, high: 1500, decay: 0.12, gain: 0.7, attack: 0.02 }).tone({ at: 0.12, f: 440, to: 660, sweep: 0.15, decay: 0.2, gain: 0.35 }).done(), 1, 0.5],
  shield: [(s) => v(1, s).tone({ f: 260, to: 780, sweep: 0.25, decay: 0.28, gain: 0.45, fm: 0.05, attack: 0.02 }).tone({ f: 520, to: 1560, sweep: 0.25, decay: 0.2, gain: 0.2, attack: 0.02 }).done(), 1, 0.5],
  "hack-tick": [(s) => v(0.05, s).tone({ f: 1480, decay: 0.008, gain: 0.35, shape: "square" }).done(), 1, 0.16],
  "hack-good": [chime([660, 990], 0.05, 0.09, 0.45), 1, 0.45],
  "hack-bad": [(s) => v(0.5, s).tone({ f: 230, to: 90, decay: 0.12, gain: 0.7, shape: "saw" }).noise({ low: 2500, decay: 0.06, gain: 0.5 }).done(), 1, 0.45],
  "thunder-near": [(s) => v(5.5, s).noise({ low: 7500, lowTo: 900, sweep: 0.06, high: 500, decay: 0.09, gain: 2.6 }).noise({ at: 0.09, low: 5200, lowTo: 500, sweep: 0.09, high: 300, decay: 0.12, gain: 2 }).noise({ at: 0.16, low: 900, lowTo: 110, sweep: 0.5, decay: 0.7, gain: 2.6 }).tone({ at: 0.12, f: 70, to: 28, sweep: 0.3, decay: 0.8, gain: 1.3 }).noise({ at: 1.1, low: 340, lowTo: 80, sweep: 0.8, decay: 0.9, gain: 1.7, attack: 0.25 }).noise({ at: 2.3, low: 220, lowTo: 70, decay: 0.8, gain: 1.4, attack: 0.4 }).done(1.6), 2, 1],
  "thunder-far": [(s) => v(7, s).noise({ low: 330, lowTo: 90, sweep: 1, decay: 1, gain: 2.4, attack: 0.35 }).noise({ at: 1.2 + (s % 3) * 0.3, low: 260, lowTo: 70, sweep: 1, decay: 1, gain: 2.2, attack: 0.5 }).noise({ at: 3, low: 170, decay: 1, gain: 1.8, attack: 0.6 }).done(1.3), 3, 0.7],
  "call-chirp": [(s) => { const o = v(0.7, s); for (let i = 0; i < 2 + (s % 3); i++) o.tone({ at: i * 0.13, f: 2300 + (s % 5) * 160, to: 3300 - i * 170, sweep: 0.03, decay: 0.028, gain: 0.5, attack: 0.008 }); return o.done(); }, 4, 0.35],
  "call-squeak": [(s) => v(0.4, s).tone({ f: 1500, to: 2500 + (s % 3) * 200, sweep: 0.05, decay: 0.05, gain: 0.5, attack: 0.01, fm: 0.12, fmRatio: 0.5 }).tone({ at: 0.14, f: 2100, to: 1400, decay: 0.045, gain: 0.4, attack: 0.008 }).done(), 3, 0.35],
  "call-growl": [(s) => v(1.3, s).tone({ f: 92 + (s % 3) * 6, to: 66, sweep: 0.5, decay: 0.32, gain: 0.9, attack: 0.09, shape: "saw", fm: 0.55, fmRatio: 0.27 }).noise({ low: 620, lowTo: 260, sweep: 0.4, decay: 0.28, gain: 0.9, attack: 0.1 }).done(1.3), 3, 0.55],
  "call-grunt": [(s) => v(0.7, s).tone({ f: 128, to: 82, sweep: 0.08, decay: 0.08, gain: 0.9, attack: 0.02, shape: "saw", fm: 0.3, fmRatio: 0.4 }).noise({ low: 720, decay: 0.07, gain: 0.8, attack: 0.02 }).tone({ at: 0.24, f: 112, to: 76, decay: 0.07, gain: 0.7, attack: 0.02, shape: "saw", fm: 0.3 }).done(), 3, 0.5],
  "call-hiss": [(s) => v(1.1, s).noise({ low: 7800, high: 2200, decay: 0.26, gain: 1.2, attack: 0.1 }).noise({ at: 0.05, low: 3400, high: 1200, decay: 0.16, gain: 0.4, attack: 0.1 }).done(), 2, 0.42],
  "call-click": [(s) => { const o = v(0.6, s); for (let i = 0; i < 5 + (s % 4); i++) o.tone({ at: i * 0.05 + (i % 2) * 0.012, f: 2700, to: 1200, sweep: 0.004, decay: 0.006, gain: 0.7, shape: "tri" }); return o.done(); }, 4, 0.4],
  "call-croak": [(s) => { const o = v(0.8, s); for (let i = 0; i < 9; i++) o.tone({ at: i * 0.028, f: 250 + i * 7 + (s % 3) * 12, to: 180, sweep: 0.01, decay: 0.014, gain: 0.8, shape: "saw" }); return o.noise({ low: 900, high: 200, decay: 0.1, gain: 0.3, attack: 0.04 }).done(1.2); }, 3, 0.45],
  "call-bleat": [(s) => v(0.9, s).tone({ f: 470 + (s % 3) * 25, to: 400, sweep: 0.3, decay: 0.2, gain: 0.5, attack: 0.04, shape: "saw", fm: 0.09, fmRatio: 0.032 }).tone({ f: 940, to: 800, sweep: 0.3, decay: 0.14, gain: 0.25, attack: 0.04, fm: 0.09, fmRatio: 0.016 }).done(), 3, 0.38],
  "call-screech": [(s) => v(1.1, s).tone({ f: 2500, to: 1450, sweep: 0.3, decay: 0.24, gain: 0.45, attack: 0.03, shape: "saw", fm: 0.1, fmRatio: 0.05 }).noise({ low: 5200, high: 1500, decay: 0.17, gain: 0.5, attack: 0.03 }).done(), 3, 0.4],
  "call-hum": [(s) => v(2.4, s).tone({ f: 196 + (s % 3) * 24, to: 262, sweep: 0.7, decay: 0.55, gain: 0.5, attack: 0.3, fm: 0.012, fmRatio: 0.03 }).tone({ f: 393, to: 524, sweep: 0.7, decay: 0.45, gain: 0.2, attack: 0.35 }).done(), 3, 0.45],
  "call-buzz": [(s) => v(0.9, s).tone({ f: 168 + (s % 3) * 14, to: 190, sweep: 0.2, decay: 0.2, gain: 0.5, attack: 0.05, shape: "saw", fm: 0.2, fmRatio: 0.16 }).tone({ f: 1350, decay: 0.16, gain: 0.12, attack: 0.05, shape: "square", fm: 0.4, fmRatio: 0.125 }).done(), 3, 0.35],
  radio: [(s) => v(0.22, s).noise({ low: 3000, high: 900, decay: 0.05, gain: 0.6, attack: 0.01 }).tone({ at: 0.03, f: 1100, decay: 0.03, gain: 0.18 }).done(), 2, 0.3],
};

const VOICE_F0: Record<string, number> = { chirp: 2400, squeak: 1700, growl: 110, grunt: 140, hiss: 0, click: 2600, croak: 260, bleat: 480, screech: 2200, hum: 196, buzz: 180 };

/** Species call: original synthesis, no recordings and no voice. Four variants per event. */
function wildlifeCall(voice: string, event: VocalEvent, seed: number): Float32Array {
  const f0 = (VOICE_F0[voice] ?? 400) * (0.92 + (seed % 5) * 0.03);
  const harsh = event === "painHeavy" || event === "death" || event === "attack" || event === "threat";
  const soft = event === "idle" || event === "herd";
  const len = event === "distress" ? 1.6 : event === "death" ? 1.1 : event === "idle" ? 0.7 : 0.85;
  const o = v(len, seed + event.length * 19);
  if (voice === "hiss" || voice === "buzz") {
    o.noise({ low: voice === "buzz" ? 1800 : 7200, high: voice === "buzz" ? 400 : 1800, decay: soft ? 0.18 : 0.32, gain: harsh ? 1.1 : 0.7, attack: 0.04 });
    if (voice === "buzz") o.tone({ f: f0, to: f0 * 1.08, decay: 0.2, gain: 0.35, shape: "saw", fm: 0.3, fmRatio: 0.14 });
  } else if (voice === "click") {
    const n = event === "idle" ? 3 : 6;
    for (let i = 0; i < n; i++) o.tone({ at: i * 0.045, f: f0, to: f0 * 0.45, sweep: 0.004, decay: 0.007, gain: 0.65, shape: "tri" });
  } else if (voice === "hum") {
    o.tone({ f: f0, to: f0 * (harsh ? 1.3 : 1.12), sweep: 0.4, decay: 0.45, gain: 0.45, attack: 0.12, fm: 0.02, fmRatio: 0.04 });
  } else {
    const up = event === "alert" || event === "flee" || event === "painLight" ? 1.35 : harsh ? 0.72 : 1.05;
    o.tone({ f: f0, to: f0 * up, sweep: harsh ? 0.18 : 0.06, decay: harsh ? 0.22 : 0.08, gain: soft ? 0.38 : 0.62, attack: 0.012, shape: voice === "growl" || voice === "grunt" || voice === "croak" ? "saw" : "sine", fm: harsh ? 0.28 : 0.08, fmRatio: 0.4 });
    if (event === "idle" || event === "herd") o.tone({ at: 0.16, f: f0 * 1.08, to: f0 * 0.9, decay: 0.07, gain: 0.28, attack: 0.01 });
    if (harsh) o.noise({ low: 1400, high: 200, decay: 0.16, gain: 0.45, attack: 0.02 });
    if (event === "distress") o.tone({ at: 0.35, f: f0 * 0.9, to: f0 * 0.7, sweep: 0.3, decay: 0.28, gain: 0.4, attack: 0.04, shape: "saw" });
  }
  return o.done(harsh ? 1.15 : 1);
}

for (const s of SPECIES) {
  for (const event of VOCAL_EVENTS) {
    SOUNDS[`wild-${s.id}-${event}`] = [(seed) => wildlifeCall(s.voice, event, seed), 4, event === "idle" ? 0.72 : event === "death" || event === "painHeavy" || event === "distress" ? 0.95 : 0.84];
  }
}

export type Bed = "wind" | "sea" | "jungle" | "city" | "lava" | "cave" | "rain" | "night";

/** Seamless ambience loops, a few seconds of filtered noise plus whatever lives there. */
export function renderBed(bed: Bed): Float32Array {
  const seconds = { wind: 9, sea: 11, jungle: 12, city: 8, lava: 9, cave: 14, rain: 9, night: 11 }[bed];
  const n = Math.floor(seconds * RATE);
  const x = Math.floor(RATE * 1.2);
  const raw = new Float32Array(n + x);
  const rng = new SeededRng(bed.length * 977 + 5);
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < raw.length; i++) {
    const t = i / RATE;
    const w = rng.next() * 2 - 1;
    const lfo = (period: number, ph = 0) => 0.5 + 0.5 * Math.sin((TAU * t) / period + ph);
    if (bed === "wind") {
      a += (w - a) * (0.02 + 0.035 * lfo(4.5) * lfo(2.25, 1));
      raw[i] = a * (0.8 + lfo(9) * 1.3);
    } else if (bed === "sea") {
      const swell = lfo(5.5) ** 2;
      a += (w - a) * (0.03 + 0.16 * swell);
      raw[i] = a * (0.35 + swell * 0.9);
    } else if (bed === "jungle") {
      a += (w - a) * 0.4;
      b += (w - b) * 0.12;
      const chirp = Math.sin(TAU * 4100 * t) * (Math.sin(TAU * 31 * t) > 0.2 ? 1 : 0) * lfo(3) ** 3 + Math.sin(TAU * 5200 * t) * (Math.sin(TAU * 44 * t) > 0.4 ? 1 : 0) * lfo(4, 2) ** 4;
      raw[i] = (a - b) * 0.16 * (0.7 + 0.3 * lfo(6)) + chirp * 0.022;
    } else if (bed === "city") {
      a += (w - a) * 0.05;
      raw[i] = (Math.sin(TAU * 50 * t) * 0.32 + Math.sin(TAU * 100 * t) * 0.2 + Math.sin(TAU * 201 * t) * 0.05 * lfo(2) + Math.sin(TAU * 1210 * t) * 0.006 * lfo(4)) + a * 0.3;
    } else if (bed === "rain") {
      a += (w - a) * 0.55;
      b += (w - b) * 0.09;
      c += (w - c) * 0.012;
      // Hiss of the whole field, a low roar under it, and single drops close by.
      raw[i] = (a - b) * 0.2 * (0.85 + 0.15 * lfo(4.5)) + b * 0.34 + c * 0.7 + (rng.next() < 0.0016 ? (rng.next() - 0.5) * 0.7 : 0);
    } else if (bed === "night") {
      const cricket = (f: number, rate: number, gate: number, ph: number) => Math.sin(TAU * f * t) * Math.max(0, Math.sin(TAU * rate * t)) ** 2 * (lfo(gate, ph) > 0.35 ? 1 : 0);
      a += (w - a) * 0.3;
      raw[i] = cricket(4300, 23, 1.1, 0) * 0.05 + cricket(4720, 27, 2.2, 1.4) * 0.035 + cricket(3150, 14, 5.5, 3) * 0.03 + a * 0.012;
    } else if (bed === "lava") {
      a += (w - a) * 0.008;
      b += (a - b) * 0.02;
      raw[i] = b * 9 * (0.7 + 0.6 * lfo(3)) + a * 1.2 * lfo(4.5, 1);
    } else {
      a += (w - a) * 0.006;
      c += (a - c) * 0.05;
      raw[i] = c * 3 + Math.sin(TAU * 64 * t) * 0.03 * lfo(7);
    }
  }
  const pluck = (at: number, f0: number, f1: number, len: number, gain: number, wob = 0) => {
    let ph = 0;
    for (let i = 0; i < len * RATE; i++) {
      const t = i / RATE / len;
      ph += (f0 + (f1 - f0) * t + Math.sin(t * 40) * wob) / RATE;
      const k = Math.floor(at * RATE) + i;
      if (k < n) raw[k]! += Math.sin(TAU * ph) * Math.sin(Math.PI * Math.min(1, t)) * gain * (bed === "cave" ? Math.exp(-t * 4) : 1);
    }
  };
  if (bed === "jungle") for (let i = 0; i < 9; i++) {
    const at = rng.range(0.5, seconds - 1.5);
    const f = rng.range(1500, 3200);
    const reps = rng.int(2, 4);
    for (let k = 0; k < reps; k++) pluck(at + k * 0.17, f, f * rng.range(0.7, 1.4), 0.12, rng.range(0.02, 0.055), 60);
  }
  if (bed === "cave") for (let i = 0; i < 10; i++) {
    const at = rng.range(0.5, seconds - 2);
    const f = rng.range(700, 1700);
    for (let k = 0; k < 4; k++) pluck(at + k * 0.21, f, f * 1.25, 0.12, 0.1 * 0.5 ** k);
  }
  if (bed === "lava") for (let i = 0; i < 26; i++) pluck(rng.range(0, seconds - 0.5), rng.range(50, 90), rng.range(110, 190), rng.range(0.07, 0.16), rng.range(0.05, 0.16));
  // Crossfade the tail into the head so the loop has no seam.
  const out = raw.slice(0, n);
  for (let i = 0; i < x; i++) {
    const k = i / x;
    out[i] = raw[i]! * Math.sqrt(k) + raw[n + i]! * Math.sqrt(1 - k);
  }
  return out;
}
