import { writeFileSync } from "node:fs";

/** Instruments and effects for the intro's track. Everything is worked out sample by sample, so a run always sounds the same. */
export const RATE = 48000;
const TAU = Math.PI * 2;
export const hz = (semi) => 55 * 2 ** (semi / 12);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;

/** The same numbers every time. */
export function dice(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A line through [x, value] points. `ease` 2 or more makes each stretch start slowly. */
export const line = (pts, ease = 1) => (x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [b, vb] = pts[i];
    if (x > b) continue;
    const [a, va] = pts[i - 1];
    return b === a ? vb : mix(va, vb, ((x - a) / (b - a)) ** ease);
  }
  return pts.at(-1)[1];
};

/** A stereo track that instruments write into. */
export class Bus {
  constructor(seconds) {
    this.n = Math.ceil(seconds * RATE);
    this.l = new Float32Array(this.n);
    this.r = new Float32Array(this.n);
  }
  /** Adds one mono sample a time from `f(t, i)`, for `length` seconds. */
  write(at, length, pan, f) {
    const start = Math.round(at * RATE);
    const n = Math.min(this.n - start, Math.round(length * RATE));
    const a = Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    const b = Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    for (let i = Math.max(0, -start); i < n; i++) {
      const s = f(i / RATE, i);
      this.l[start + i] += s * a;
      this.r[start + i] += s * b;
    }
    return this;
  }
  add(o, gain = 1) {
    const g = typeof gain === "function" ? gain : () => gain;
    for (let i = 0; i < this.n; i++) {
      const k = g(i / RATE);
      this.l[i] += o.l[i] * k;
      this.r[i] += o.r[i] * k;
    }
    return this;
  }
  each(f) {
    for (let i = 0; i < this.n; i++) {
      this.l[i] = f(this.l[i], i / RATE, 0);
      this.r[i] = f(this.r[i], i / RATE, 1);
    }
    return this;
  }
  copy() {
    const b = new Bus(0);
    Object.assign(b, { n: this.n, l: this.l.slice(), r: this.r.slice() });
    return b;
  }
}

/** Two-pole filter. `cut` may change with time. */
export function filter(bus, kind, cut, q = 0.7) {
  const f = typeof cut === "function" ? cut : () => cut;
  for (const ch of [bus.l, bus.r]) {
    let a = 0;
    let b = 0;
    let g = 0;
    for (let i = 0; i < ch.length; i++) {
      if (i % 32 === 0) g = Math.tan((Math.PI * clamp(f(i / RATE), 10, RATE * 0.45)) / RATE);
      const k = 1 / q;
      const v3 = ch[i] - b;
      const v1 = (a + g * v3) / (1 + g * (g + k));
      const v2 = b + g * v1;
      a = 2 * v1 - a;
      b = 2 * v2 - b;
      ch[i] = kind === "low" ? v2 : kind === "high" ? ch[i] - k * v1 - v2 : v1 * k;
    }
  }
  return bus;
}

/** Echo that crosses from side to side, darker each time. */
export function echo(bus, seconds, back, tone = 2600) {
  const out = new Bus(0);
  Object.assign(out, { n: bus.n, l: new Float32Array(bus.n), r: new Float32Array(bus.n) });
  const d = Math.round(seconds * RATE);
  const k = 1 - Math.exp((-TAU * tone) / RATE);
  let a = 0;
  let b = 0;
  for (let i = d; i < bus.n; i++) {
    a += k * (bus.r[i - d] * 0.4 + bus.l[i - d] * 0.8 + out.r[i - d] * back - a);
    b += k * (out.l[i - d] * back - b);
    out.l[i] = a;
    out.r[i] = b + bus.r[i - d] * 0.15;
  }
  return out;
}

/** A large room: eight delays that feed one another. */
export function hall(bus, { decay = 3, damp = 4200, pre = 0.02, low = 160 } = {}) {
  const out = new Bus(0);
  Object.assign(out, { n: bus.n, l: new Float32Array(bus.n), r: new Float32Array(bus.n) });
  const sizes = [1931, 2237, 2657, 2917, 3307, 3739, 4211, 4787];
  const lines = sizes.map((n) => new Float32Array(n));
  const gains = sizes.map((n) => 10 ** ((-3 * n) / RATE / decay));
  const lp = new Float64Array(8);
  const hp = new Float64Array(8);
  const v = new Float64Array(8);
  const k = 1 - Math.exp((-TAU * damp) / RATE);
  const kh = 1 - Math.exp((-TAU * low) / RATE);
  const p = Math.round(pre * RATE);
  for (let i = p; i < bus.n; i++) {
    let sum = 0;
    for (let j = 0; j < 8; j++) {
      const x = lines[j][i % sizes[j]];
      lp[j] += k * (x - lp[j]);
      hp[j] += kh * (lp[j] - hp[j]);
      v[j] = (lp[j] - hp[j]) * gains[j];
      sum += v[j];
    }
    sum *= 0.25;
    const l = bus.l[i - p];
    const r = bus.r[i - p];
    for (let j = 0; j < 8; j++) lines[j][i % sizes[j]] = v[j] - sum + (j % 2 ? r : l) * 0.5;
    out.l[i] = v[0] + v[2] - v[4] + v[6];
    out.r[i] = v[1] + v[3] - v[5] + v[7];
  }
  return out;
}

/**
 * The bass machine: one oscillator, a four-pole ladder that is driven until it sings, and a line of steps that may slide or shout.
 * `notes` are { at, length, semi, accent, slide }. The knobs are functions of time in seconds.
 */
export function acid(bus, notes, { cut, res, sweep, decay, drive = () => 1.5, square = 0, gain = 1, pan = 0 }) {
  const end = Math.max(...notes.map((n) => n.at + n.length)) + 0.2;
  const from = notes[0].at;
  let k = 0;
  let phase = 0;
  let f = hz(notes[0].semi);
  let env = 0;
  let amp = 0;
  let shout = 0;
  let push = 0;
  const s = new Float64Array(4);
  let fb = 0;
  let hp = 0;
  let last = 0;
  const OVER = 2;
  bus.write(from, end - from, pan, (t) => {
    const now = from + t;
    while (k < notes.length && notes[k].at <= now) {
      const n = notes[k++];
      const before = notes[k - 2];
      const tied = before?.slide && Math.abs(before.at + before.length - n.at) < 0.06;
      if (!tied) {
        env = 1;
        shout = n.accent ? 1 : 0;
        // Shouted notes close together pile up, as the real thing's capacitor does.
        push = n.accent ? Math.min(1.8, push + 0.6) : push * 0.45;
      }
    }
    const n = notes[Math.max(0, k - 1)];
    f += (hz(n.semi) - f) * (1 - Math.exp(-1 / (RATE * (notes[k - 2]?.slide ? 0.018 : 0.0006))));
    const d = shout ? 0.13 : decay(now);
    env *= Math.exp(-1 / (RATE * d));
    push *= Math.exp(-1 / (RATE * 0.35));
    const held = now < n.at + n.length || n.slide;
    amp += ((held ? 1 : 0) - amp) * (1 - Math.exp(-1 / (RATE * (held ? 0.0015 : 0.006))));
    const c = clamp(cut(now) * 2 ** (sweep(now) * (env * (1 + shout * 0.5) + push * 0.22)), 40, 15500);
    const g = Math.tan((Math.PI * c) / (RATE * OVER));
    const G = g / (1 + g);
    const r = clamp(res(now) + shout * 0.12, 0, 1.12) * 4;
    let y = 0;
    for (let o = 0; o < OVER; o++) {
      phase += f / (RATE * OVER);
      phase -= Math.floor(phase);
      const w = f / (RATE * OVER);
      const blep = (p) => (p < w ? 2 * (p / w) - (p / w) ** 2 - 1 : p > 1 - w ? ((p - 1) / w) ** 2 + 2 * ((p - 1) / w) + 1 : 0);
      const half = (phase + 0.5) % 1;
      const saw = 2 * phase - 1 - blep(phase);
      const sq = saw - (2 * half - 1 - blep(half));
      const x = mix(saw, sq * 0.8, square);
      // The feedback loses its lows, so the bass stays when the filter screams.
      hp += (fb - hp) * 0.006;
      let u = Math.tanh(x * 0.9 * drive(now) - r * Math.tanh((fb - hp) * 0.9));
      for (let j = 0; j < 4; j++) {
        const v = (u - s[j]) * G;
        const z = v + s[j];
        s[j] = z + v;
        u = z;
      }
      fb = u;
      y += u;
    }
    y /= OVER;
    last += (y - last) * 0.9;
    return Math.tanh(last * (1.7 + shout * 1.1 + r * 0.25)) * amp * gain;
  });
}

const noise = dice(9);
const hiss = () => noise() * 2 - 1;

export function kick(bus, at, { gain = 1, tail = 0.17, punch = 1, tune = 49 } = {}) {
  let phase = 0;
  bus.write(at, tail * 2.6, 0, (t) => {
    const f = tune + 190 * punch * Math.exp(-t / 0.011) + 70 * punch * Math.exp(-t / 0.045);
    phase += f / RATE;
    const body = Math.sin(TAU * phase) * Math.exp(-((t / tail) ** 1.6));
    const click = t < 0.006 ? hiss() * (1 - t / 0.006) * 0.35 * punch : 0;
    return Math.tanh(body * 1.7 + click) * gain * Math.min(1, t / 0.0006);
  });
}

/** Six squares that do not agree, and noise: open or closed, or left to ring as a ride. */
export function hat(bus, at, { gain = 0.3, decay = 0.03, pan = 0, tone = 1, metal = 0.5 } = {}) {
  const fs = [2053, 3079, 3701, 5449, 6011, 7993].map((f) => f * tone);
  let a = 0;
  let b = 0;
  let last = 0;
  let was = 0;
  bus.write(at, decay * 7, pan, (t) => {
    let m = 0;
    for (const f of fs) m += (f * t) % 1 < 0.5 ? 1 : -1;
    const x = (m / 6) * metal + hiss() * (1 - metal);
    a = 0.55 * (a + x - last);
    last = x;
    b = 0.62 * (b + a - was);
    was = a;
    return b * Math.exp(-t / decay) * gain * 1.8 * Math.min(1, t / 0.0005);
  });
}

export function clap(bus, at, { gain = 0.5, decay = 0.11, pan = 0 } = {}) {
  let l = 0;
  let h = 0;
  bus.write(at, decay * 6, pan, (t) => {
    const x = hiss();
    l += 0.3 * h;
    h += 0.3 * (x - l - 0.7 * h);
    const e = t < 0.03 ? Math.exp(-(t % 0.01) / 0.0035) : Math.exp(-(t - 0.03) / decay);
    return h * e * gain;
  });
}

export function snare(bus, at, { gain = 0.4, tune = 185, decay = 0.09, pan = 0 } = {}) {
  let p = 0;
  let last = 0;
  let hp = 0;
  bus.write(at, decay * 6, pan, (t) => {
    p += (tune * (1 + 0.7 * Math.exp(-t / 0.012))) / RATE;
    const x = hiss();
    hp = 0.86 * (hp + x - last);
    last = x;
    return (Math.sin(TAU * p) * Math.exp(-t / 0.05) * 0.8 + hp * Math.exp(-t / decay) * 0.6) * gain;
  });
}

export function tom(bus, at, semi, { gain = 0.5, pan = 0, decay = 0.13 } = {}) {
  let p = 0;
  bus.write(at, decay * 6, pan, (t) => {
    p += (hz(semi) * (1 + 0.9 * Math.exp(-t / 0.03))) / RATE;
    return Math.tanh(Math.sin(TAU * p) * 1.6) * Math.exp(-t / decay) * gain * Math.min(1, t / 0.001);
  });
}

/** Many slightly wrong saws on each note, spread across the room. `shape(t)` is loudness over the note, `cut(t)` the filter. */
export function chord(bus, at, length, semis, { gain = 0.2, shape, cut, voices = 5, spread = 0.12, q = 0.9 }) {
  const own = new Bus(length);
  const roll = dice(Math.round(at * 1000) + semis.length);
  for (const semi of semis)
    for (let v = 0; v < voices; v++) {
      const w = (hz(semi) * 2 ** (((v / Math.max(1, voices - 1) - 0.5) * 2 * spread) / 12)) / RATE;
      let p = roll();
      own.write(0, length, voices > 1 ? (v / (voices - 1)) * 1.8 - 0.9 : 0, () => {
        p += w;
        p -= Math.floor(p);
        const e = p < w ? 2 * (p / w) - (p / w) ** 2 - 1 : p > 1 - w ? ((p - 1) / w) ** 2 + 2 * ((p - 1) / w) + 1 : 0;
        return 2 * p - 1 - e;
      });
    }
  filter(own, "low", cut, q);
  const k = gain / Math.sqrt(semis.length * voices);
  const start = Math.round(at * RATE);
  for (let i = 0; i < own.n && start + i < bus.n; i++) {
    const g = shape(i / RATE) * k;
    bus.l[start + i] += own.l[i] * g;
    bus.r[start + i] += own.r[i] * g;
  }
}

/** A short bright note, for the lines that go round and round. */
export function pluck(bus, at, semi, { gain = 0.2, decay = 0.16, bright = 2.2, pan = 0, ratio = 2 } = {}) {
  const f = hz(semi);
  bus.write(at, decay * 7, pan, (t) => Math.sin(TAU * f * t + bright * Math.exp(-t / (decay * 0.5)) * Math.sin(TAU * f * ratio * t)) * Math.exp(-t / decay) * gain * Math.min(1, t / 0.002));
}

/** Noise that rises or falls through a band. */
export function wind(bus, at, length, { from, to, gain = 0.3, shape, q = 2.4, pan = () => 0 }) {
  const own = new Bus(length);
  own.write(0, length, 0, () => hiss());
  filter(own, "band", (t) => from * (to / from) ** (t / length), q);
  const start = Math.round(at * RATE);
  for (let i = 0; i < own.n; i++) {
    const j = start + i;
    if (j < 0 || j >= bus.n) continue;
    const t = i / RATE / length;
    const p = pan(t);
    const g = shape(t) * gain;
    bus.l[j] += own.l[i] * g * (1 - Math.max(0, p));
    bus.r[j] += own.l[i] * g * (1 + Math.min(0, p));
  }
}

/** A tone that slides, for risers, falls and booms. */
export function slide(bus, at, length, { from, to, gain = 0.3, shape, saw = 0, pan = 0, bend = 1 }) {
  let p = 0;
  bus.write(at, length, pan, (t) => {
    const x = t / length;
    p += (from * (to / from) ** (x ** bend)) / RATE;
    const w = p % 1;
    return Math.tanh(mix(Math.sin(TAU * p), 2 * w - 1, saw) * 1.2) * shape(x) * gain;
  });
}

/** Holds peaks under a ceiling by looking a little ahead. */
export function limit(bus, ceiling = 0.89, release = 0.12) {
  const ahead = Math.round(0.004 * RATE);
  const need = new Float32Array(bus.n);
  for (let i = 0; i < bus.n; i++) need[i] = Math.min(1, ceiling / Math.max(1e-6, Math.abs(bus.l[i]), Math.abs(bus.r[i])));
  const k = 1 - Math.exp(-1 / (RATE * release));
  const queue = [];
  let head = 0;
  let g = 1;
  const l = bus.l.slice();
  const r = bus.r.slice();
  for (let i = 0; i < bus.n + ahead; i++) {
    if (i < bus.n) {
      while (queue.length > head && need[queue.at(-1)] >= need[i]) queue.pop();
      queue.push(i);
    }
    while (queue[head] < i - ahead) head++;
    const low = need[queue[head]] ?? 1;
    g = low < g ? g + (low - g) * 0.03 : g + (low - g) * k;
    const j = i - ahead;
    if (j < 0) continue;
    bus.l[j] = clamp(l[j] * Math.min(g, need[j]), -ceiling, ceiling);
    bus.r[j] = clamp(r[j] * Math.min(g, need[j]), -ceiling, ceiling);
  }
  return bus;
}

export function wav(bus, file) {
  const n = bus.n;
  const b = Buffer.alloc(44 + n * 4);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 4, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.round(clamp(bus.l[i], -1, 1) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(clamp(bus.r[i], -1, 1) * 32767), 46 + i * 4);
  }
  writeFileSync(file, b);
}
