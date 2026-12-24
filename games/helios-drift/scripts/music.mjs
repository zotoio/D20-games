import { writeFile } from "node:fs/promises";
import path from "node:path";
import { SeededRng } from "@demos/core";
import { Voice } from "../src/audio/voice.ts";

/**
 * The film's music, worked out sample by sample. It speaks the language of src/audio/score.ts (its chords and scale, a
 * detuned pad through a low-pass, echoing sine bells, a triangle pulse) but on a fixed beat, so a picture can be cut to
 * it. Every note is placed on the grid below and nowhere else.
 * Usage: node scripts/music.mjs      writes artifacts/tmp/music.wav and beats.json
 */
export const RATE = 48_000;
export const BPM = 100;
export const FPS = 60;
export const BARS = 30;
/** Frames and samples in a beat. Both are whole numbers, so nothing drifts. */
export const BEAT = (FPS * 60) / BPM;
const SB = (RATE * 60) / BPM;
export const BAR = BEAT * 4;
/** The last chord lands here and rings to the end. */
export const FINAL = 29;

/** As in src/audio/score.ts, which keeps them to itself. */
const OPEN = [[0, 7, 12, 16], [5, 12, 16, 21], [-3, 4, 12, 19], [-5, 7, 11, 14]];
const UNEASY = [[0, 7, 12, 15], [-4, 3, 8, 15], [-2, 5, 10, 14], [-5, 2, 7, 13]];
const SCALE = [0, 2, 3, 7, 10];
const hz = (semitones) => 110 * 2 ** (semitones / 12);
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const MIX = { pad: 0.42, bells: 1.15, echo: 0.8, hall: 0.4, drums: 0.72 };

/** Bars, chord, how open the filter is, how loud the pad is, how hard the pulse, bells and noise work. */
const SONG = [
  { bars: [0, 2], chord: OPEN[0], bright: 420, pad: 0.5, pulse: 0, bells: "sparse" },
  { bars: [2, 4], chord: OPEN[1], bright: 620, pad: 0.6, pulse: 0, bells: "sparse" },
  { bars: [4, 6], chord: OPEN[2], bright: 560, pad: 0.55, pulse: 0, bells: "sparse" },
  { bars: [6, 8], chord: OPEN[0], bright: 700, pad: 0.6, pulse: 1, bells: "sparse" },
  { bars: [8, 10], chord: OPEN[3], bright: 760, pad: 0.6, pulse: 2, bells: "sparse" },
  { bars: [10, 12], chord: OPEN[2], bright: 820, pad: 0.6, pulse: 2, bells: "sparse" },
  { bars: [12, 13], chord: OPEN[1], bright: 900, pad: 0.62, pulse: 2, bells: "turn" },
  { bars: [13, 14], chord: OPEN[3], bright: 900, pad: 0.6, pulse: 2, bells: "turn" },
  { bars: [14, 15], chord: OPEN[0], bright: 1000, pad: 0.64, pulse: 2, bells: "turn" },
  { bars: [15, 16], chord: OPEN[2], bright: 1100, pad: 0.64, pulse: 2, bells: "turn" },
  { bars: [16, 17], chord: OPEN[1], bright: 1200, pad: 0.66, pulse: 2, bells: "turn" },
  { bars: [17, 18], chord: OPEN[3], bright: 1400, pad: 0.6, pulse: 2, bells: "turn" },
  { bars: [18, 19], chord: OPEN[0], bright: 2000, pad: 0.86, pulse: 3, bells: "run" },
  { bars: [19, 20], chord: OPEN[1], bright: 2300, pad: 0.86, pulse: 3, bells: "run" },
  { bars: [20, 21], chord: UNEASY[0], bright: 380, pad: 0.7, pulse: 1, bells: "sparse" },
  { bars: [21, 22], chord: OPEN[2], bright: 1600, pad: 0.8, pulse: 2, bells: "run" },
  { bars: [22, 23], chord: UNEASY[0], bright: 2200, pad: 0.8, pulse: 4, bells: "none" },
  { bars: [23, 24], chord: UNEASY[1], bright: 2500, pad: 0.8, pulse: 4, bells: "none" },
  { bars: [24, 25], chord: UNEASY[2], bright: 2900, pad: 0.84, pulse: 4, bells: "none" },
  { bars: [25, 26], chord: OPEN[0], bright: 2400, pad: 0.95, pulse: 3, bells: "run" },
  { bars: [26, 27], chord: OPEN[1], bright: 2500, pad: 0.95, pulse: 3, bells: "run" },
  { bars: [27, 28], chord: OPEN[2], bright: 2600, pad: 0.95, pulse: 3, bells: "run" },
  { bars: [28, 29], chord: OPEN[3], bright: 2200, pad: 0.95, pulse: 2, bells: "turn" },
  { bars: [29, 30], chord: OPEN[0], bright: 1500, pad: 1, pulse: 0, bells: "last" },
];

/** A low-pass that can move while it runs. */
class Low {
  a = 0;
  b = 0;
  run(x, f) {
    const g = Math.tan((Math.PI * Math.min(f, RATE * 0.4)) / RATE);
    const k = 1.25;
    const v1 = (this.a + g * (x - this.b)) / (1 + g * (g + k));
    const v2 = this.b + g * v1;
    this.a = 2 * v1 - this.a;
    this.b = 2 * v2 - this.b;
    return v2;
  }
}

/** A saw without the harmonics a sampled one would fold back. */
const saw = (p, d) => {
  let s = 2 * p - 1;
  if (p < d) {
    const t = p / d;
    s -= t + t - t * t - 1;
  } else if (p > 1 - d) {
    const t = (p - 1) / d;
    s -= t * t + t + t + 1;
  }
  return s;
};
const tri = (p) => 1 - 4 * Math.abs(p - 0.5);

/** Adds a mono sound of another rate to a stereo pair. */
export function lay(out, data, rate, at, gain, pan = 0, speed = 1) {
  const from = Math.round(at * RATE);
  const step = (rate / RATE) * speed;
  const n = Math.floor((data.length - 1) / step);
  const l = gain * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
  const r = gain * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
  for (let i = 0; i < n; i++) {
    const o = from + i;
    if (o < 0 || o >= out[0].length) continue;
    const x = i * step;
    const k = Math.floor(x);
    const s = data[k] + (data[k + 1] - data[k]) * (x - k);
    out[0][o] += s * l;
    out[1][o] += s * r;
  }
}

/** Holds peaks under a ceiling by looking 4 ms ahead, so nothing clips and nothing pumps. */
export function limit(out, ceiling) {
  const n = out[0].length;
  const ahead = Math.round(RATE * 0.004);
  const need = new Float32Array(n + ahead).fill(1);
  for (let i = 0; i < n; i++) need[i] = Math.min(1, ceiling / Math.max(1e-9, Math.abs(out[0][i]), Math.abs(out[1][i])));
  // Smallest gain asked for in the window ahead, then a smooth way down to it and a slow way back.
  const low = new Float32Array(n);
  const q = [];
  for (let i = 0, j = 0; i < n; i++) {
    for (; j < Math.min(n, i + ahead); j++) {
      while (q.length && need[q.at(-1)] >= need[j]) q.pop();
      q.push(j);
    }
    while (q[0] < i) q.shift();
    low[i] = need[q[0]];
  }
  let g = 1;
  const down = 1 - Math.exp(-6 / ahead);
  const back = 1 - Math.exp(-1 / (RATE * 0.12));
  for (let i = 0; i < n; i++) {
    g += (low[i] - g) * (low[i] < g ? down : back);
    for (const c of out) c[i] = clamp(c[i] * g, -ceiling, ceiling);
  }
}

export const peak = (out) => Math.max(...out.map((c) => c.reduce((m, x) => Math.max(m, Math.abs(x)), 0)));

export function wav(out) {
  const n = out[0].length;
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
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeInt16LE(Math.round(clamp(out[c][i], -1, 1) * 32767), 44 + i * 4 + c * 2);
  return b;
}

export function compose() {
  const N = BARS * 4 * SB;
  const stereo = () => [new Float32Array(N), new Float32Array(N)];
  const rng = new SeededRng(4711);
  const pads = stereo();
  const dry = stereo();
  const wet = stereo();
  const drums = stereo();
  const onsets = [];
  /** How far the pad gives way to the pulse. */
  const duck = new Float32Array(N).fill(1);

  // ---- Pad: a triangle an octave down and three saws, each twice and a little apart ---
  for (const s of SONG) {
    const from = s.bars[0] * 4 * SB;
    const last = s.bars[0] === FINAL;
    const hold = (s.bars[1] - s.bars[0]) * 4 * SB;
    const tail = last ? 0 : Math.round(SB * 1.1);
    s.chord.forEach((note, i) => {
      for (const [c, detune] of [[0, -5], [1, 6]]) {
        const low = new Low();
        const f = hz(note - (i === 0 ? 12 : 0)) * 2 ** (detune / 1200);
        const d = f / RATE;
        let p = rng.next();
        for (let k = 0; k < hold + tail && from + k < N; k++) {
          p += d;
          if (p >= 1) p -= 1;
          const t = k / RATE;
          const rise = Math.min(1, t / 0.05) * (0.62 + 0.38 * Math.min(1, t / 0.7));
          const fall = k < hold ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (k - hold)) / tail);
          const ring = last ? Math.exp(-t / 0.95) * clamp((2.35 - t) / 0.5, 0, 1) : 1;
          const open = s.bright * (1 + 0.5 * Math.exp(-t / 0.35)) * (last ? 0.35 + 0.65 * Math.exp(-t / 0.7) : 1) * (1 + 0.08 * Math.sin(t * 0.7 + i));
          const v = low.run(i === 0 ? tri(p) * 1.5 : saw(p, d), open);
          const g = (i === 0 ? 0.22 : 0.15) * s.pad * rise * fall * ring;
          pads[c][from + k] += v * g;
          pads[1 - c][from + k] += v * g * 0.35;
        }
      }
    });
  }

  // ---- Bells: a sine that starts at once, with a fainter one an octave up ------------
  const bell = (beat, semitones, gain, seconds, pan = 0) => {
    const f = hz(semitones);
    const from = Math.round(beat * SB);
    onsets.push(beat);
    const [l, r] = [Math.cos(((pan + 1) * Math.PI) / 4), Math.sin(((pan + 1) * Math.PI) / 4)];
    for (let k = 0; k < seconds * 1.6 * RATE && from + k < N; k++) {
      const t = k / RATE;
      const e = Math.min(1, t / 0.004) * Math.exp((-t * 5) / seconds);
      const x = (Math.sin(TAU * f * t) + 0.28 * Math.sin(TAU * f * 2.01 * t) * Math.exp(-t * 6)) * e * gain;
      dry[0][from + k] += x * l;
      dry[1][from + k] += x * r;
    }
  };

  // ---- Pulse: the game's thump, a triangle that drops onto its note ------------------
  const thump = (beat, semitones, gain, seconds = 0.3, drop = 1.6) => {
    const f = hz(semitones);
    const from = Math.round(beat * SB);
    onsets.push(beat);
    let p = 0;
    for (let k = 0; k < (seconds + 0.04) * RATE && from + k < N; k++) {
      const t = k / RATE;
      p += (f * (1 + (drop - 1) * Math.exp(-t / 0.02))) / RATE;
      const e = Math.min(1, t / 0.003) * Math.exp((-t * 5.5) / seconds);
      const x = (tri((p + 0.25) % 1) * 0.8 + Math.sin(TAU * p) * 0.4) * e * gain;
      drums[0][from + k] += x;
      drums[1][from + k] += x;
      if (gain > 0.25) duck[from + k] = Math.min(duck[from + k], 1 - clamp(gain, 0, 0.8) * 0.75 * Math.exp(-t / 0.11));
    }
  };
  // Struck noise comes from the same little synthesiser as the game's effects.
  const hit = (beat, sound, gain, pan = 0) => lay(drums, sound, 32_000, (beat * 60) / BPM, gain, pan);
  const snare = new Voice(0.4, 11).noise({ low: 5200, to: 1500, high: 420, decay: 0.07, gain: 1.5 }).tone({ f: 210, to: 128, decay: 0.05, gain: 0.8 }).done(1.2);
  const hat = new Voice(0.12, 5).noise({ low: 9000, high: 4200, decay: 0.018, gain: 1.6 }).done();
  const swell = new Voice(2.4, 23).noise({ low: 7000, to: 900, sweep: 0.7, high: 260, decay: 0.7, gain: 0.9 }).done();

  for (const s of SONG)
    for (let bar = s.bars[0]; bar < s.bars[1]; bar++) {
      const b0 = bar * 4;
      const first = bar === s.bars[0];
      const top = s.chord.map((n) => n + 24);
      if (s.bells === "sparse") {
        if (first) bell(b0, top[3], 0.2, 2.6, -0.2);
        if (first) thump(b0, s.chord[0] - 12, 0.24, 0.7, 1.2);
        if (!first) bell(b0, top[1], 0.12, 2.2, 0.3);
        bell(b0 + (first ? 2 : 3), 24 + SCALE[(bar * 2 + 3) % 5] + (bar % 3 === 0 ? 12 : 0), 0.085, 1.7, first ? 0.4 : -0.4);
      }
      if (s.bells === "turn") {
        bell(b0, top[3], 0.19, 2, -0.15);
        [[1.5, 2, 0.4], [2, 1, -0.4], [3, 2, 0.3]].forEach(([at, i, pan]) => {
          bell(b0 + at, top[i], 0.085, 1.2, pan);
        });
      }
      if (s.bells === "run") {
        bell(b0, top[3] + 0, 0.2, 2.2, 0);
        for (let i = 1; i < 8; i++) bell(b0 + i / 2, top[[0, 1, 2, 3, 2, 1, 3, 2][i]] + (i % 4 === 3 ? 12 : 0), i % 2 ? 0.07 : 0.095, 0.9, i % 2 ? 0.55 : -0.55);
      }
      if (s.bells === "last") {
        top.forEach((n, i) => {
          bell(b0, n, 0.15, 3.4, (i - 1.5) * 0.4);
        });
        bell(b0, top[0] + 12, 0.1, 3.4, 0);
        thump(b0, -24, 0.9, 1.6, 2.2);
        thump(b0, -12, 0.5, 1.3, 1.6);
        hit(b0, swell, 0.16);
      }
      // The game's walking bass: down a tone on the fourth step, up a third on the seventh.
      const note = (step) => s.chord[0] - 12 + (step === 6 ? 3 : step === 3 ? -2 : 0);
      if (s.pulse === 1) for (let i = 0; i < 4; i++) thump(b0 + i, s.chord[0] - 12, i === 0 ? 0.55 : 0.3);
      if (s.pulse === 2) for (let i = 0; i < 8; i++) thump(b0 + i / 2, note(i), i === 0 ? 0.62 : i % 2 ? 0.2 : 0.4);
      if (s.pulse >= 3) {
        for (let i = 0; i < 8; i++) thump(b0 + i / 2, note(i), i === 0 ? 0.7 : i % 2 ? 0.27 : 0.42);
        for (let i = 0; i < 4; i++) thump(b0 + i, -21, i === 0 ? 0.8 : 0.62, 0.24, 3.2);
        for (let i = 0; i < 8; i++) if (i % 2) hit(b0 + i / 2, hat, 0.1, i % 4 === 1 ? 0.3 : -0.3);
        if (first && [18, 25].includes(bar)) hit(b0, swell, 0.2);
      }
      if (s.pulse === 4) {
        for (const i of [1, 3]) hit(b0 + i, snare, 0.36);
        for (let i = 0; i < 16; i++) thump(b0 + i / 4, s.chord[[0, 0, 1, 0, 2, 0, 1, 0, 0, 3, 1, 0, 2, 0, 1, 2][i]], i % 4 === 0 ? 0.3 : 0.17, 0.14, 1.2);
        for (let i = 0; i < 16; i++) hit(b0 + i / 4, hat, i % 4 === 2 ? 0.13 : 0.06, i % 2 ? 0.4 : -0.4);
        if (bar === 24) [3.5, 3.75].forEach((i) => { hit(b0 + i, snare, 0.26); });
      }
      if (bar === 17) [3, 3.5, 3.75].forEach((i) => { hit(b0 + i, snare, 0.12 + (i - 3) * 0.12); });
    }

  // ---- Room: an echo from side to side on the dotted eighth, and a short hall --------
  const lag = Math.round(SB * 0.75);
  for (let i = 0; i < N; i++) {
    const l = i >= lag ? wet[1][i - lag] * 0.46 + dry[1][i - lag] * 0.4 : 0;
    const r = i >= lag ? wet[0][i - lag] * 0.46 + dry[0][i - lag] * 0.4 : 0;
    wet[0][i] = l;
    wet[1][i] = r;
  }
  const hall = stereo();
  for (const [c, combs] of [[0, [1557, 1617, 1491, 1422, 1277]], [1, [1580, 1640, 1514, 1445, 1300]]]) {
    for (const len of combs) {
      const d = Math.round((len * RATE) / 44_100) * 2;
      const line = new Float32Array(d);
      let damp = 0;
      let floor = 0;
      for (let i = 0; i < N; i++) {
        const was = line[i % d];
        damp += (was - damp) * 0.35;
        // Low notes stay out of the hall, where they would only pile up into a hum.
        const x = dry[c][i] * 0.5 + wet[c][i] * 0.5 + pads[c][i] * 0.16;
        floor += (x - floor) * 0.04;
        line[i % d] = x - floor + damp * 0.8;
        hall[c][i] += was * 0.2;
      }
    }
  }
  const out = stereo();
  const end = N - 1;
  for (const c of [0, 1])
    for (let i = 0; i < N; i++) {
      const fade = clamp((end - i) / (RATE * 0.25), 0, 1) * Math.min(1, i / (RATE * 0.004));
      out[c][i] = (pads[c][i] * duck[i] * MIX.pad + dry[c][i] * MIX.bells + wet[c][i] * MIX.echo + hall[c][i] * MIX.hall + drums[c][i] * MIX.drums) * fade;
    }
  if (process.env.STEMS) {
    const bars = (c, g) => Array.from({ length: BARS }, (_, b) => (20 * Math.log10(1e-6 + g * Math.sqrt(c.subarray(b * 4 * SB, (b + 1) * 4 * SB).reduce((m, x) => m + x * x, 0) / (4 * SB)))).toFixed(0)).join(" ");
    for (const [k, v, g] of [["pad", pads, MIX.pad], ["bells", dry, MIX.bells], ["echo", wet, MIX.echo], ["hall", hall, MIX.hall], ["drums", drums, MIX.drums], ["all", out, 1]]) console.log(k.padEnd(6), bars(v[0], g));
  }
  return { out, onsets: [...new Set(onsets)].sort((a, b) => a - b) };
}

/** The grid in frames, from the tempo alone. */
export const grid = () => Array.from({ length: BARS * 4 + 1 }, (_, beat) => ({ beat, bar: Math.floor(beat / 4), of: beat % 4, frame: beat * BEAT, seconds: (beat * 60) / BPM }));

if (process.argv[1] === import.meta.filename) {
  const dir = path.resolve(import.meta.dirname, "../artifacts/tmp");
  const { out, onsets } = compose();
  limit(out, 10 ** (-1.5 / 20));
  await writeFile(path.join(dir, "music.wav"), wav(out));
  await writeFile(path.join(dir, "beats.json"), `${JSON.stringify({ bpm: BPM, fps: FPS, bars: BARS, beatFrames: BEAT, barFrames: BAR, seconds: (BARS * 4 * 60) / BPM, final: FINAL * BAR, grid: grid(), onsets }, null, 1)}\n`);
  const p = peak(out);
  console.log(`${(out[0].length / RATE).toFixed(2)} s, peak ${(20 * Math.log10(p)).toFixed(2)} dBFS, ${onsets.length} places with a note`);
}
