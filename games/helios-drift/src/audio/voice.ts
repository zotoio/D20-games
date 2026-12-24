import { clamp, SeededRng } from "@demos/core";

export const RATE = 32000;
const TAU = Math.PI * 2;

interface Tone {
  at?: number;
  f: number;
  /** Where the pitch slides to, and how fast. */
  to?: number;
  sweep?: number;
  decay: number;
  gain: number;
  attack?: number;
  shape?: "sine" | "saw" | "square" | "tri";
  /** Depth and ratio of frequency modulation. */
  fm?: number;
  ratio?: number;
}
interface Noise {
  at?: number;
  /** Low-pass corner, and where it slides to. */
  low: number;
  to?: number;
  sweep?: number;
  high?: number;
  decay: number;
  gain: number;
  attack?: number;
  q?: number;
}

/** A tiny offline synthesiser. A sound is written into a buffer once and replayed. */
export class Voice {
  readonly out: Float32Array<ArrayBuffer>;
  private readonly rng: SeededRng;

  constructor(seconds: number, seed: number) {
    this.out = new Float32Array(Math.ceil(seconds * RATE));
    this.rng = new SeededRng(seed);
  }

  tone(o: Tone): this {
    const { out } = this;
    const start = Math.floor((o.at ?? 0) * RATE);
    const attack = o.attack ?? 0.002;
    let phase = 0;
    let mod = 0;
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / RATE;
      if (t > o.decay * 8) break;
      const f = o.to === undefined ? o.f : o.to + (o.f - o.to) * Math.exp(-t / (o.sweep ?? 0.05));
      mod += (f * (o.ratio ?? 1.41)) / RATE;
      phase += (f * (1 + (o.fm ?? 0) * Math.sin(TAU * mod))) / RATE;
      const p = phase - Math.floor(phase);
      const s = o.shape === "saw" ? p * 2 - 1 : o.shape === "square" ? (p < 0.5 ? 1 : -1) : o.shape === "tri" ? 1 - 4 * Math.abs(p - 0.5) : Math.sin(TAU * p);
      out[i]! += s * Math.min(1, t / attack) * Math.exp(-t / o.decay) * o.gain;
    }
    return this;
  }

  noise(o: Noise): this {
    const { out } = this;
    const start = Math.floor((o.at ?? 0) * RATE);
    const attack = o.attack ?? 0.001;
    const hold = o.high ? Math.exp((-TAU * o.high) / RATE) : 0;
    let lp = 0;
    let bp = 0;
    let hp = 0;
    let last = 0;
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / RATE;
      if (t > o.decay * 8) break;
      const f = o.to === undefined ? o.low : o.to + (o.low - o.to) * Math.exp(-t / (o.sweep ?? 0.08));
      const k = clamp(2 * Math.sin((Math.PI * Math.min(f, RATE / 6.5)) / RATE), 0, 0.95);
      const n = this.rng.next() * 2 - 1;
      lp += k * bp;
      bp += k * (n - lp - (o.q ?? 1) * bp);
      let s = lp;
      if (o.high) {
        hp = hold * (hp + s - last);
        last = s;
        s = hp;
      }
      out[i]! += s * Math.min(1, t / attack) * Math.exp(-t / o.decay) * o.gain;
    }
    return this;
  }

  click(at: number, gain: number, f = 2400): this {
    return this.tone({ at, f, to: f * 0.4, sweep: 0.004, decay: 0.007, gain, shape: "square" }).noise({ at, low: 5200, decay: 0.008, gain });
  }

  /** Soft-clips, and fades the tail so nothing pops. */
  done(drive = 1): Float32Array<ArrayBuffer> {
    const { out } = this;
    const fade = Math.min(out.length, Math.floor(RATE * 0.02));
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]! * drive) * (i > out.length - fade ? (out.length - i) / fade : 1);
    return out;
  }
}
