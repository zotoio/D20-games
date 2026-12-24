import { SeededRng, clamp } from "@demos/core";

export const RATE = 32000;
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
  "fire-rifle": [(s) => v(0.42, s).noise({ low: 6500, lowTo: 700, sweep: 0.025, decay: 0.045, gain: 1.7 }).tone({ f: 340, to: 72, sweep: 0.018, decay: 0.05, gain: 1.1 }).tone({ f: 1900, to: 500, sweep: 0.012, decay: 0.02, gain: 0.35, shape: "saw" }).noise({ at: 0.03, low: 1300, lowTo: 300, sweep: 0.1, decay: 0.11, gain: 0.45 }).done(1.6), 4, 0.5],
  "fire-scatter": [(s) => v(0.9, s).noise({ low: 5200, lowTo: 350, sweep: 0.05, decay: 0.11, gain: 2.4 }).tone({ f: 190, to: 42, sweep: 0.03, decay: 0.12, gain: 1.6 }).noise({ at: 0.05, low: 700, decay: 0.2, gain: 0.7 }).click(0.42, 0.35, 1500).click(0.55, 0.4, 1100).done(1.8), 3, 0.7],
  "fire-rail": [(s) => v(1.3, s).tone({ f: 3400, to: 180, sweep: 0.05, decay: 0.16, gain: 0.7, shape: "saw", fm: 0.5 }).noise({ low: 9000, lowTo: 500, sweep: 0.08, decay: 0.15, gain: 1.6 }).tone({ f: 120, to: 34, sweep: 0.06, decay: 0.3, gain: 1.3 }).tone({ at: 0.06, f: 1240, decay: 0.3, gain: 0.12, fm: 0.02 }).done(1.6), 2, 0.75],
  "fire-arc": [(s) => v(0.6, s).tone({ f: 260, to: 70, sweep: 0.05, decay: 0.09, gain: 1.4 }).noise({ low: 1800, lowTo: 400, decay: 0.07, gain: 1.3 }).click(0.28, 0.22, 900).done(1.4), 2, 0.7],
  "fire-turret": [(s) => v(0.35, s).noise({ low: 4200, lowTo: 500, sweep: 0.02, decay: 0.05, gain: 1.9 }).tone({ f: 210, to: 55, sweep: 0.02, decay: 0.07, gain: 1.4 }).done(1.8), 4, 0.5],
  "fire-drone": [(s) => v(0.3, s).tone({ f: 1500 + (s % 4) * 60, to: 280, sweep: 0.05, decay: 0.07, gain: 0.8, shape: "saw", fm: 0.3 }).noise({ low: 3000, high: 700, decay: 0.03, gain: 0.7 }).done(1.2), 3, 0.42],
  "fire-mech": [(s) => v(0.4, s).tone({ f: 620, to: 95, sweep: 0.04, decay: 0.09, gain: 1.1, shape: "square", fm: 0.2 }).noise({ low: 2600, lowTo: 400, decay: 0.07, gain: 1.4 }).done(1.6), 3, 0.5],
  explosion: [(s) => v(2.4, s).noise({ low: 3800, lowTo: 130, sweep: 0.13, decay: 0.34, gain: 2.6 }).tone({ f: 110, to: 26, sweep: 0.12, decay: 0.4, gain: 1.9 }).noise({ at: 0.12, low: 420, lowTo: 90, sweep: 0.5, decay: 0.6, gain: 1.6 }).noise({ at: 0.3, low: 4000, high: 1400, decay: 0.25, gain: 0.16, attack: 0.1 }).done(1.7), 3, 0.9],
  emp: [(s) => v(1.6, s).tone({ f: 90, to: 1400, sweep: 0.3, decay: 0.24, gain: 0.7, shape: "saw", fm: 0.8, fmRatio: 0.11 }).tone({ f: 2200, to: 60, sweep: 0.14, decay: 0.4, gain: 0.7, fm: 0.3 }).noise({ low: 7000, lowTo: 300, sweep: 0.3, decay: 0.3, gain: 0.7 }).done(1.3), 2, 0.8],
  "relay-down": [(s) => v(4.5, s).tone({ f: 420, to: 24, sweep: 0.9, decay: 1.5, gain: 0.8, shape: "saw", fm: 0.12 }).tone({ f: 210, to: 12, sweep: 1, decay: 1.6, gain: 0.8 }).noise({ low: 2200, lowTo: 80, sweep: 0.8, decay: 1.1, gain: 1 }).tone({ at: 1.2, f: 62, to: 30, sweep: 0.2, decay: 0.7, gain: 1.3 }).done(1.2), 1, 0.9],
  empty: [(s) => v(0.1, s).click(0, 0.7, 1700).done(), 1, 0.5],
  swap: [(s) => v(0.4, s).noise({ low: 1500, high: 300, decay: 0.07, gain: 0.6, attack: 0.03 }).click(0.2, 0.4, 1300).done(), 2, 0.4],
  "reload-rifle": [reload([[0.2, 0.5, 1400], [0.98, 0.7, 1000], [1.35, 0.6, 1900], [1.43, 0.5, 1500]]), 1, 0.5],
  "reload-scatter": [reload([[0.25, 0.4, 900], [0.6, 0.45, 1000], [0.95, 0.45, 1100], [1.3, 0.45, 1200], [1.75, 0.7, 1500], [1.86, 0.7, 1100]]), 1, 0.5],
  "reload-rail": [reload([[0.25, 0.6, 700], [1.3, 0.7, 800], [1.95, 0.6, 2300]]), 1, 0.55],
  "reload-arc": [reload([[0.2, 0.6, 800], [0.8, 0.4, 700], [1.2, 0.4, 700], [1.6, 0.4, 700], [2.2, 0.8, 1000]]), 1, 0.55],
  hit: [(s) => v(0.09, s).tone({ f: 1750, decay: 0.014, gain: 0.7, shape: "tri" }).noise({ low: 6000, high: 2500, decay: 0.008, gain: 0.5 }).done(), 2, 0.4],
  crit: [(s) => v(0.22, s).tone({ f: 2350, decay: 0.035, gain: 0.6, shape: "tri" }).tone({ at: 0.03, f: 3130, decay: 0.05, gain: 0.45 }).done(), 1, 0.45],
  kill: [(s) => v(0.4, s).tone({ f: 880, decay: 0.05, gain: 0.5, shape: "tri" }).tone({ at: 0.06, f: 1318, decay: 0.09, gain: 0.55, shape: "tri" }).tone({ f: 110, to: 60, decay: 0.08, gain: 0.8 }).done(), 1, 0.5],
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
  crash: [(s) => v(0.9, s).noise({ low: 2600, lowTo: 300, decay: 0.12, gain: 1.9 }).tone({ f: 140, to: 50, decay: 0.12, gain: 1.4 }).tone({ f: 690, decay: 0.12, gain: 0.35, fm: 0.8, fmRatio: 2.3 }).noise({ at: 0.14, low: 5000, high: 1500, decay: 0.12, gain: 0.35 }).done(1.4), 3, 0.7],
  suspension: [(s) => v(0.4, s).tone({ f: 90, to: 45, decay: 0.08, gain: 1.4 }).noise({ low: 800, decay: 0.05, gain: 0.9 }).tone({ at: 0.05, f: 330, to: 240, decay: 0.06, gain: 0.12 }).done(), 2, 0.6],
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
  radio: [(s) => v(0.22, s).noise({ low: 3000, high: 900, decay: 0.05, gain: 0.6, attack: 0.01 }).tone({ at: 0.03, f: 1100, decay: 0.03, gain: 0.18 }).done(), 2, 0.3],
};

export type Bed = "wind" | "sea" | "jungle" | "city" | "lava" | "cave";

/** Seamless ambience loops, a few seconds of filtered noise plus whatever lives there. */
export function renderBed(bed: Bed): Float32Array {
  const seconds = { wind: 9, sea: 11, jungle: 12, city: 8, lava: 9, cave: 14 }[bed];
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
