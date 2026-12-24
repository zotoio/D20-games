import { SeededRng } from "@demos/core";
import { RATE } from "./voice.ts";

const TAU = Math.PI * 2;

/** Sounds that never stop, only rise and fall. */
export const LOOPS = {
  /** The drive, felt through the frame. */
  drive: { seconds: 5, gain: 0.75 },
  /** The interplanetary torch: deeper and wider. */
  torch: { seconds: 7, gain: 0.8 },
  /** Reactor and air handling, always there aboard. */
  hum: { seconds: 6, gain: 0.34 },
  /** Air tearing past the hull. */
  rush: { seconds: 6, gain: 0.6 },
  laser: { seconds: 3, gain: 0.3 },
  jet: { seconds: 3, gain: 0.4 },
  motor: { seconds: 3, gain: 0.34 },
  breath: { seconds: 8, gain: 0.3 },
  wind: { seconds: 9, gain: 0.5 },
  life: { seconds: 12, gain: 0.5 },
  lava: { seconds: 9, gain: 0.7 },
  glass: { seconds: 13, gain: 0.32 },
  static: { seconds: 6, gain: 0.3 },
  dock: { seconds: 9, gain: 0.36 },
} as const;
export type LoopId = keyof typeof LOOPS;
export const LOOP_IDS = Object.keys(LOOPS) as LoopId[];

type Source = (t: number, w: number, lfo: (period: number, phase?: number) => number) => number;

/** Each keeps its own filters. Periods divide the length of the loop, so the slow movement joins up as well. */
const SOURCES: Readonly<Record<LoopId, () => Source>> = {
  drive: () => {
    let a = 0;
    let b = 0;
    return (t, w, lfo) => {
      a += (w - a) * 0.035;
      b += (a - b) * 0.06;
      return b * 3.4 + Math.sin(TAU * 58 * t) * 0.16 + Math.sin(TAU * 87.2 * t) * 0.1 * lfo(2.5) + a * 0.5;
    };
  },
  torch: () => {
    let a = 0;
    let b = 0;
    return (t, w, lfo) => {
      a += (w - a) * 0.02;
      b += (a - b) * 0.03;
      return b * 5.5 * (0.85 + 0.15 * lfo(1.75)) + Math.sin(TAU * 36 * t) * 0.24 + Math.sin(TAU * 54 * t) * 0.12;
    };
  },
  hum: () => {
    let a = 0;
    return (t, w, lfo) => {
      a += (w - a) * 0.06;
      return Math.sin(TAU * 50 * t) * 0.3 + Math.sin(TAU * 100 * t) * 0.16 + Math.sin(TAU * 150 * t) * 0.07 * lfo(3) + Math.sin(TAU * 301 * t) * 0.02 * lfo(2, 1) + a * 0.5;
    };
  },
  rush: () => {
    let a = 0;
    let b = 0;
    return (_, w, lfo) => {
      a += (w - a) * (0.14 + 0.1 * lfo(2));
      b += (w - b) * 0.02;
      return (a - b) * 0.75;
    };
  },
  laser: () => {
    let a = 0;
    return (t, w, lfo) => {
      a += (w - a) * 0.4;
      const p = (t * 110) % 1;
      return (p * 2 - 1) * 0.2 + Math.sin(TAU * 440 * t + Math.sin(TAU * 37 * t) * 2.2) * 0.22 + a * 0.12 + Math.sin(TAU * 1320 * t) * 0.05 * lfo(0.5);
    };
  },
  jet: () => {
    let a = 0;
    let b = 0;
    return (_, w) => {
      a += (w - a) * 0.3;
      b += (w - b) * 0.05;
      return (a - b) * 0.7;
    };
  },
  motor: () => {
    let a = 0;
    return (t, w) => {
      a += (w - a) * 0.1;
      return ((t * 64) % 1) * 0.3 - 0.15 + Math.sin(TAU * 128 * t) * 0.16 + Math.sin(TAU * 512 * t) * 0.03 + a * 0.35;
    };
  },
  breath: () => {
    let a = 0;
    let b = 0;
    return (t, w) => {
      a += (w - a) * 0.22;
      b += (w - b) * 0.05;
      const p = (t % 4) / 4;
      const draw = p < 0.34 ? Math.sin((p / 0.34) * Math.PI) ** 1.5 : 0;
      const out = p > 0.42 && p < 0.86 ? Math.sin(((p - 0.42) / 0.44) * Math.PI) ** 1.5 : 0;
      return (a - b) * draw * 0.5 + b * out * 0.8;
    };
  },
  wind: () => {
    let a = 0;
    return (_, w, lfo) => {
      a += (w - a) * (0.02 + 0.04 * lfo(4.5) * lfo(2.25, 1));
      return a * (0.8 + lfo(9) * 1.4);
    };
  },
  life: () => {
    let a = 0;
    let b = 0;
    return (t, w, lfo) => {
      a += (w - a) * 0.35;
      b += (w - b) * 0.12;
      const chirp = Math.sin(TAU * 2600 * t) * (Math.sin(TAU * 19 * t) > 0.3 ? 1 : 0) * lfo(3) ** 4 + Math.sin(TAU * 3350 * t) * (Math.sin(TAU * 28 * t) > 0.45 ? 1 : 0) * lfo(4, 2) ** 4;
      return (a - b) * 0.12 + chirp * 0.02 + Math.sin(TAU * (180 + 30 * lfo(6)) * t) * 0.03 * lfo(12) ** 2;
    };
  },
  lava: () => {
    let a = 0;
    let b = 0;
    return (_, w, lfo) => {
      a += (w - a) * 0.008;
      b += (a - b) * 0.02;
      return b * 9 * (0.7 + 0.6 * lfo(3)) + a * 1.3 * lfo(4.5, 1);
    };
  },
  glass: () => {
    let a = 0;
    return (t, w, lfo) => {
      a += (w - a) * 0.012;
      return a * 0.9 + Math.sin(TAU * 523 * t) * 0.03 * lfo(6.5) ** 3 + Math.sin(TAU * 784 * t) * 0.022 * lfo(4.3333, 2) ** 3 + Math.sin(TAU * 1175 * t) * 0.013 * lfo(3.25, 4) ** 4;
    };
  },
  static: () => {
    let a = 0;
    let tick = 0;
    return (_, w, lfo) => {
      a += (w - a) * 0.6;
      tick = w > 0.9992 ? 1 : tick * 0.93;
      return a * 0.05 * lfo(3) + tick * 0.7;
    };
  },
  dock: () => {
    let a = 0;
    return (t, w, lfo) => {
      a += (w - a) * 0.05;
      return Math.sin(TAU * 60 * t) * 0.2 + Math.sin(TAU * 120 * t) * 0.1 + a * 0.6 * (0.6 + 0.4 * lfo(4.5)) + Math.sin(TAU * 880 * t) * 0.007 * lfo(3) ** 6;
    };
  },
};

/** Renders a loop with its tail faded into its head, so there is no seam. */
export function renderLoop(id: LoopId): Float32Array<ArrayBuffer> {
  const { seconds } = LOOPS[id];
  const n = Math.floor(seconds * RATE);
  const x = Math.floor(RATE * 0.9);
  const rng = new SeededRng(id.length * 977 + id.charCodeAt(0));
  const source = SOURCES[id]();
  const raw = new Float32Array(n + x);
  for (let i = 0; i < raw.length; i++) {
    const t = i / RATE;
    raw[i] = source(t, rng.next() * 2 - 1, (period, phase = 0) => 0.5 + 0.5 * Math.sin((TAU * t) / period + phase));
  }
  const out = raw.slice(0, n);
  for (let i = 0; i < x; i++) {
    const k = i / x;
    out[i] = raw[i]! * Math.sqrt(k) + raw[n + i]! * Math.sqrt(1 - k);
  }
  return out;
}
