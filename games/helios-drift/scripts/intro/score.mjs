/**
 * Writes the intro's track to artifacts/tmp/intro.wav. It reads the same cue sheet as the film, so every change in the
 * music sits on a cut. `node scripts/intro/score.mjs --stems` also writes each part on its own.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { SOUNDS } from "../../src/audio/sounds.ts";
import { RATE as GAME_RATE } from "../../src/audio/voice.ts";
import { BEAT, CUES, CUTS, FPS, SURGE, beatAt } from "../../src/content/intro.ts";
import { acid, Bus, chord, clamp, clap, dice, echo, filter, hall, hat, kick, limit, line, pluck, RATE, slide, snare, tom, wav, wind } from "./synth.mjs";

const dir = path.resolve(import.meta.dirname, "../../artifacts/tmp");
const roll = dice(303);
const LAST = CUTS.at(-1).beat + 4;
/** Seconds at a beat, which may be between two. */
const B = (b) => {
  const n = Math.floor(b);
  const at = n >= LAST ? CUES.black + (n - LAST) * BEAT : beatAt(n);
  const next = n + 1 > LAST ? at + BEAT : beatAt(n + 1);
  return (at + (next - at) * (b - n)) / FPS;
};
const F = (frame) => frame / FPS;
/** A curve drawn against beats, read in seconds. */
const over = (pts, ease) => line(pts.map(([b, v]) => [B(b), v]), ease);
/** Cutoff curves are drawn in octaves, so a sweep sounds even. */
const octaves = (pts, ease) => {
  const f = over(pts.map(([b, v]) => [b, Math.log2(v)]), ease);
  return (t) => 2 ** f(t);
};
const cut = (id) => CUTS.find((c) => c.id === id).beat;
const total = F(CUES.end) + 0.4;
const bus = () => new Bus(total);
const drums = bus();
const tops = bus();
const sub = bus();
const bass = bus();
const synth = bus();
const wet = bus();
const fx = bus();
const foley = bus();

const [INTERIOR, LANDING, RAMP, DAY, DREAD, DROP, SURGING] = ["cabin", "entry", "ramp", "dawn", "still", "bolt", "climb"].map(cut);

// ---- The beat ------------------------------------------------------------

const kicks = [];
const hit = (b, o = {}) => {
  kick(drums, B(b), o);
  if ((o.gain ?? 1) > 0.5) kicks.push([B(b), o.gain ?? 1]);
};
for (let b = 0; b < RAMP - 2; b++) {
  if (b < 8) hit(b, { gain: 0.72, punch: 0.45, tail: 0.17 });
  else if (b === INTERIOR - 1) continue;
  else if (b >= INTERIOR && b < INTERIOR + 4) hit(b, { gain: 0.8, punch: 0.4 });
  else hit(b);
}
// A heart under the quiet part. It gets quicker as the light goes.
for (let b = DAY + 8; b < DREAD; b += 4) for (const o of [0, 0.36]) kick(drums, B(b + o), { gain: o ? 0.28 : 0.4, punch: 0.12, tail: 0.17, tune: 43 });
for (let b = DREAD; b < DROP - 1; b += b < DREAD + 8 ? 2 : 1) for (const o of [0, 0.34]) kick(drums, B(b + o), { gain: (o ? 0.4 : 0.6) + (b - DREAD) * 0.012, punch: 0.14, tail: 0.18, tune: 43 });
for (let b = DROP; b < LAST; b++) {
  hit(b, { gain: 1.08, tail: b < SURGING ? 0.19 : 0.13 });
  if (b < SURGING && b % 8 === 7) for (const o of [0.5, 0.75]) hit(b + o, { gain: 0.8, tail: 0.14 });
}

const swing = (n) => (n % 2 ? 0.012 : 0);
const groove = (from, to, { closed = 0, open = 0, ride = 0, claps = 0, shaker = 0 }) => {
  for (let s = from * 4; s < to * 4; s++) {
    const at = B(s / 4) + swing(s);
    const p = s % 4;
    if (closed && p !== 2) hat(tops, at, { gain: closed * [0.55, 0.8, 1, 0.7][p] * (0.85 + roll() * 0.3), decay: 0.018 + (p === 3 ? 0.012 : 0), pan: 0.25 });
    if (open && p === 2) hat(tops, at, { gain: open, decay: 0.095, pan: -0.12, metal: 0.62 });
    if (ride && p % 2 === 0) hat(tops, at, { gain: ride * (p ? 0.7 : 1), decay: 0.24, pan: -0.35, tone: 1.32, metal: 0.8 });
    if (shaker) hat(tops, at, { gain: shaker * [0.5, 0.9, 0.7, 1][p], decay: 0.028, pan: -0.5, tone: 1.6, metal: 0.05 });
    if (claps && s % 8 === 4) {
      clap(tops, B(s / 4), { gain: claps });
      clap(wet, B(s / 4), { gain: claps * 0.35 });
    }
  }
};
groove(4, 8, { closed: 0.12 });
groove(8, 16, { closed: 0.22, open: 0.2 });
groove(16, INTERIOR - 1, { closed: 0.24, open: 0.3, claps: 0.42, shaker: 0.1 });
groove(INTERIOR + 4, INTERIOR + 8, { closed: 0.12, shaker: 0.1 });
groove(INTERIOR + 8, LANDING - 1, { closed: 0.18, open: 0.16, shaker: 0.13, claps: 0.24 });
groove(LANDING, RAMP - 2, { closed: 0.25, open: 0.33, claps: 0.46, shaker: 0.12 });
groove(LANDING + 8, RAMP - 2, { ride: 0.13 });
groove(RAMP, DAY, { closed: 0.08, shaker: 0.09 });
// Moving air over the plain.
wind(fx, B(DAY) - 0.5, B(DROP - 1) - B(DAY) + 0.5, { from: 1100, to: 520, gain: 0.1, q: 0.8, shape: (x) => Math.min(1, x * 6) * (0.6 + 0.4 * Math.sin(x * 21)) * Math.min(1, (1 - x) * 60), pan: (x) => Math.sin(x * 9) * 0.7 });
groove(DROP, SURGING, { closed: 0.28, open: 0.38, claps: 0.55, shaker: 0.16 });
groove(DROP + 8, SURGING, { ride: 0.17 });
groove(SURGING, LAST, { closed: 0.26, open: 0.36, ride: 0.18, claps: 0.4 });

const fill = (b, steps, semis = [7, 5, 3, 0]) => steps.forEach((s, i) => tom(drums, B(b + s / 4), 12 + semis[i % semis.length], { gain: 0.5, pan: (i % 4) * 0.4 - 0.6 }));
fill(INTERIOR - 1, [0, 1, 2, 3], [12, 7, 3, 0]);
fill(LANDING - 1, [0, 1, 2, 3], [10, 7, 5, 0]);
fill(DROP + 7, [0, 1, 3]);
fill(DROP + 15, [0, 1, 2, 3], [12, 10, 3, 0]);
fill(SURGING - 1, [0, 1, 2, 3], [0, 3, 7, 12]);
/** Snares that crowd together, for the two climbs. */
const rush = (from, to, loud) => {
  const n = to - from;
  for (let b = 0; b < n; b++) {
    const per = b < n * 0.45 ? 2 : b < n * 0.8 ? 4 : 8;
    for (let i = 0; i < per; i++) {
      const x = (b + i / per) / n;
      snare(tops, B(from + b + i / per), { gain: loud * (0.25 + 0.75 * x * x), tune: 170 + x * 150, decay: 0.05 + 0.03 * x, pan: i % 2 ? 0.2 : -0.2 });
      snare(wet, B(from + b + i / per), { gain: loud * 0.22 * x, tune: 170 + x * 150 });
    }
  }
};
rush(DREAD + 8, DROP - 1, 0.42);
rush(SURGING + 4, LAST, 0.5);

// Weight under the kick, between its hits.
const under = (from, to, gain, notes = [0]) => {
  for (let s = from * 4; s < to * 4; s++) {
    if (s % 4 === 0) continue;
    const semi = notes[Math.floor(s / 16) % notes.length];
    const f = 55 * 2 ** (semi / 12);
    const len = B((s + 1) / 4) - B(s / 4);
    sub.write(B(s / 4), len, 0, (t) => Math.tanh(1.6 * Math.sin(Math.PI * 2 * f * t)) * Math.min(1, t / 0.004, (len - t) / 0.006) * gain);
  }
};
under(8, INTERIOR - 1, 0.32);
under(INTERIOR + 4, LANDING - 1, 0.26);
under(LANDING, RAMP - 2, 0.34, [0, 0, 0, 0, 0, 0, -2]);
under(DROP, SURGING, 0.4, [0, 0, 0, -2, 0, 1]);

// ---- The acid line -------------------------------------------------------

/** One step a word. `!` shouts, `~` slides into the next, `.` rests. */
const steps = (from, to, words, { up = () => 0, per = 4 } = {}) => {
  const w = words.trim().split(/\s+/);
  const out = [];
  for (let s = 0; s < (to - from) * per; s++) {
    const x = w[s % w.length];
    if (x === ".") continue;
    const at = B(from + s / per);
    const len = B(from + (s + 1) / per) - at;
    const slid = x.includes("~");
    out.push({ at, length: len * (slid ? 1.02 : 0.62), semi: Number.parseInt(x, 10) + up(from + s / per), accent: x.includes("!"), slide: slid });
  }
  return out;
};
const FIRST = "0 . 0 12! . 0 . 3~ 0 . 0! . 12 10~ 0 .";
const ROLL = "0! 0 12~ 0 . 0 10! 12~ 3 . 0 0! 15~ 12 10! 0";
const DIVE = "0! 12 0~ 3 0 12! 10 0~ 0 5! 3~ 0 12! 0 15~ 13";
const HUNT = "0! 0~ 12 0 13!~ 12 0 10! 0~ 12! 0 15!~ 12 1~ 0! 24~";
const CLIMB = "0! 12~ 0 12! 0~ 24 12! 1~ 0 12! 0~ 12 13!~ 12 0 24!";

const cutoff = octaves([
  [0, 150], [8, 300], [16, 460], [20, 760], [INTERIOR - 1, 2000], [INTERIOR, 260],
  [INTERIOR + 8, 420], [INTERIOR + 12, 640], [LANDING - 0.5, 1800], [LANDING, 340], [LANDING + 8, 800], [LANDING + 12, 420], [RAMP - 3, 2500], [RAMP - 2, 900],
  [RAMP, 480], [DAY, 170], [DAY + 8, 420], [DAY + 12, 900], [DAY + 20, 300], [DREAD, 170], [DREAD + 8, 260], [DROP - 1, 3200],
  [DROP, 400], [DROP + 7, 1400], [DROP + 8, 420], [DROP + 15, 2100], [DROP + 16, 600], [SURGING - 0.5, 3200], [SURGING, 520], [LAST, 6500],
]);
const res = over([
  [0, 0.62], [8, 0.74], [16, 0.82], [INTERIOR - 1, 0.95], [INTERIOR, 0.7], [LANDING - 1, 0.92], [LANDING, 0.78], [LANDING + 12, 0.9], [RAMP - 2, 1.0],
  [RAMP, 0.86], [DAY, 0.9], [DAY + 10, 1.02], [DAY + 20, 0.9], [DREAD, 0.96], [DROP - 1, 1.06], [DROP, 0.88], [DROP + 8, 0.94], [DROP + 16, 0.98], [SURGING - 1, 1.05], [SURGING, 0.9], [LAST, 1.03],
]);
const bend = over([[0, 1.6], [16, 2.4], [INTERIOR, 1.4], [LANDING, 2.6], [RAMP, 2], [DAY, 1], [DREAD, 0.8], [DROP - 1, 0.5], [DROP, 2.9], [SURGING, 2.6], [LAST, 0.7]]);
const fall = over([[0, 0.12], [16, 0.22], [LANDING, 0.18], [RAMP - 3, 0.5], [RAMP, 0.3], [DAY, 1.4], [DROP - 0.1, 1.2], [DROP, 0.2], [DROP + 16, 0.42], [SURGING, 0.16], [LAST, 0.3]]);
const heat = over([[0, 1.1], [LANDING, 1.7], [DAY, 1], [DREAD, 1.2], [DROP - 0.1, 2], [DROP, 2.6], [LAST, 3.4]]);
const knobs = { cut: cutoff, res, sweep: bend, decay: fall, drive: heat };

acid(bass, [...steps(0, 16, FIRST), ...steps(16, INTERIOR - 0.75, ROLL)], { ...knobs, gain: 0.42 });
acid(bass, steps(INTERIOR, LANDING - 0.5, FIRST), { ...knobs, square: 1, gain: 0.4 });
acid(bass, steps(LANDING, RAMP - 2, DIVE), { ...knobs, gain: 0.46 });
acid(bass, steps(RAMP, DAY, FIRST), { ...knobs, gain: 0.34 });
// One long note at a time, and the filter does the singing.
acid(bass, [[0, 4], [12, 3], [10, 1], [8, 4], [7, 2], [3, 2], [5, 4], [12, 2], [15, 2]].reduce((o, [semi, len]) => {
  const from = o.at;
  o.at += len;
  o.list.push({ at: B(from), length: B(from + len) - B(from), semi, accent: false, slide: true });
  return o;
}, { at: DAY, list: [] }).list, { ...knobs, cut: (t) => cutoff(t) * 2 ** (0.9 * Math.sin((t - B(DAY)) * 1.68)), gain: 0.21, pan: -0.15 });
acid(bass, steps(DREAD, DROP - 1, "0~ 0 0~ 1 0~ 0 1~ 0 0~ 0 0~ 1 3~ 1 1~ 0"), { ...knobs, gain: 0.33 });
acid(bass, steps(DROP, SURGING, HUNT), { ...knobs, gain: 0.5 });
// A second machine an octave up answers the first.
acid(bass, steps(DROP + 8, SURGING, "12 . . 24! . 12~ 15 . . 12! . . 22~ 24 . 13!"), { ...knobs, cut: (t) => cutoff(t) * 1.7, square: 1, gain: 0.2, pan: 0.45 });
const lift = (b) => [0, 3, 5, 7][Math.min(3, Math.floor((b - SURGING) / 4))];
acid(bass, steps(SURGING, LAST - 0.02, CLIMB, { up: lift }), { ...knobs, gain: 0.52 });
acid(bass, steps(SURGING + 8, LAST - 0.02, "12! 24 15~ 24 12 27! 24~ 13", { up: lift, per: 8 }), { ...knobs, cut: (t) => cutoff(t) * 1.4, square: 1, gain: 0.2, pan: -0.4 });

// ---- Harmony -------------------------------------------------------------

const held = (len, rise = 0.6, drop = 0.8) => (t) => Math.min(1, t / rise) * Math.min(1, Math.max(0, (len - t) / drop));
const pad = (b, beats, semis, gain, lo, hi, o = {}) => {
  const len = B(b + beats) - B(b) + 0.5;
  chord(synth, B(b), len, semis, { gain, shape: held(len, o.rise ?? 0.7), cut: (t) => lo * (hi / lo) ** (t / len), ...o });
};
pad(0, 8, [0, 12, 19, 24], 0.3, 220, 900, { rise: 1.6 });
pad(8, 8, [0, 12, 15, 22], 0.2, 500, 1100);
pad(16, 7, [-4, 8, 15, 19, 22], 0.22, 500, 2000);
pad(INTERIOR, 8, [0, 12, 15, 19, 26], 0.24, 320, 620);
pad(INTERIOR + 8, 7.5, [-4, 8, 12, 15, 22], 0.24, 420, 2400);

/** A minor ninth, hit short and left to echo. */
const stab = (b, semis, gain, bright = 1800) => {
  const len = 0.34;
  for (const to of [synth, wet]) chord(to, B(b), len, semis, { gain: to === wet ? gain * 0.5 : gain, voices: 3, spread: 0.09, shape: (t) => Math.min(1, t / 0.003) * Math.exp(-t / 0.085), cut: (t) => 260 + bright * Math.exp(-t / 0.07), q: 1.6 });
};
for (let b = 16; b < INTERIOR - 1; b += 2) for (const o of [0.75, 1.5]) stab(b + o, [24, 27, 31, 34], 0.42);
for (let b = INTERIOR + 4; b < LANDING - 1; b += 4) for (const o of [0.75, 2.5]) stab(b + o, [24, 27, 31, 38], 0.4, 1200);
for (let b = LANDING; b < RAMP - 2; b += 4) for (const o of [0.5, 1.25, 2.75]) stab(b + o, b >= LANDING + 16 ? [22, 27, 30, 34] : [24, 27, 31, 34], 0.5, 2600);
for (let b = DROP; b < SURGING; b += 4) for (const o of [0.75, 1.5, 2.75, 3.25]) stab(b + o, (b - DROP) % 16 === 12 ? [25, 28, 32, 37] : [24, 27, 31, 36], 0.55, 3400);

// The day: morning is open and warm, and each chord after noon takes something away.
pad(RAMP, 8, [0, 12, 19, 26], 0.22, 300, 900);
pad(DAY, 4, [-4, 8, 15, 19, 24], 0.34, 700, 2600);
pad(DAY + 4, 4, [-9, 3, 15, 19, 22, 26], 0.35, 1000, 3600);
pad(DAY + 8, 4, [-4, 8, 12, 19, 27], 0.36, 1400, 5200);
pad(DAY + 12, 4, [-2, 10, 14, 17, 26], 0.35, 2200, 3800);
pad(DAY + 16, 4, [0, 12, 15, 19, 22], 0.32, 1500, 1500);
pad(DAY + 20, 4, [1, 8, 13, 17], 0.3, 900, 420);
const day = [[8, 15, 19, 24, 27, 31], [3, 10, 15, 19, 22, 27], [8, 12, 15, 20, 24, 31], [10, 14, 17, 22, 26, 29], [0, 12, 15, 19, 24, 27], [1, 8, 13, 17, 20, 25]];
const order = [0, 2, 4, 1, 3, 5, 2, 4, 0, 3, 5, 4, 2, 1, 3, 5];
for (let s = 0; s < 24 * 4; s++) {
  const set = day[Math.floor(s / 16)];
  const x = s / 96;
  const loud = line([[0, 0.08], [0.3, 0.24], [0.62, 0.28], [1, 0.05]])(x);
  const o = { gain: loud * (s % 4 ? 0.8 : 1.1), decay: 0.13, bright: line([[0, 0.8], [0.5, 2.8], [1, 0.6]])(x), pan: Math.sin(s * 1.3) * 0.6 };
  pluck(synth, B(DAY + s / 4), set[order[s % 16]] + 12, o);
  pluck(wet, B(DAY + s / 4), set[order[s % 16]] + 12, { ...o, gain: o.gain * 0.5 });
}
// A clock for the long noon, twice as quick in its second bar.
for (let s = 0; s < 8 * 8; s++) {
  if (s < 32 && s % 2) continue;
  hat(tops, B(DAY + 8 + s / 8), { gain: 0.1 + 0.001 * s, decay: 0.012, pan: s % 4 < 2 ? 0.4 : -0.4, tone: 0.8, metal: 1 });
}

// Dread: a semitone that will not settle, and it never stops rising.
{
  const len = B(DROP - 1) - B(DREAD);
  chord(synth, B(DREAD), len, [-12, 0, 1, 7], { gain: 0.42, spread: 0.2, voices: 5, shape: (t) => Math.min(1, t / 1.2) * Math.min(1, (len - t) / 0.02) * (0.7 + 0.3 * (t / len)), cut: (t) => 160 * 9 ** ((t / len) ** 2), q: 1.4 });
  slide(fx, B(DREAD + 4), B(DROP - 1) - B(DREAD + 4), { from: 110, to: 932, gain: 0.13, saw: 0.8, bend: 1.7, shape: (x) => x * x * Math.min(1, (1 - x) * 200) });
  slide(fx, B(DREAD + 4), B(DROP - 1) - B(DREAD + 4), { from: 116.5, to: 880, gain: 0.13, saw: 0.8, bend: 1.7, pan: 0.5, shape: (x) => x * x * Math.min(1, (1 - x) * 200) });
}
/** Brass from the bottom of a well. */
const braam = (b, semis, gain, length = 2.6) => {
  for (const to of [synth, wet]) chord(to, B(b), length, semis, { gain: to === wet ? gain * 0.6 : gain, spread: 0.25, voices: 7, shape: (t) => Math.min(1, t / 0.05) * Math.exp(-t / (length * 0.36)), cut: (t) => 130 + 1500 * Math.min(1, t / 0.12) * Math.exp(-t / (length * 0.24)), q: 1.2 });
};
braam(DREAD, [-12, 0, 7], 0.6);
braam(DREAD + 8, [-11, 1, 8], 0.55, 1.8);
braam(DREAD + 12, [-12, 0, 1, 13], 0.65, 1.7);
braam(DROP, [-12, 0, 12, 13], 0.55, 1.4);
braam(DROP + 16, [-12, 0, 12, 18], 0.5, 1.4);
// Shouts over the chase, up a step each bar.
for (let i = 0; i < 6; i++) {
  const b = DROP + i * 4;
  for (const [o, semi] of [[0, 24], [1.5, 25], [2.5, 22]]) chord(synth, B(b + o), 0.42, [semi, semi + 12], { gain: 0.2, voices: 7, spread: 0.3, shape: (t) => Math.min(1, t / 0.004) * Math.exp(-t / 0.16), cut: () => 1800 + i * 500, q: 1.8 });
}
for (let i = 0; i < 4; i++) {
  const up = [0, 3, 5, 7][i];
  const b = SURGING + i * 4;
  const len = B(b + 4) - B(b);
  chord(synth, B(b), len, [up, up + 12, up + 19, up + 24], { gain: 0.3 + i * 0.05, voices: 7, spread: 0.22, shape: (t) => Math.min(1, t / 0.01) * Math.min(1, (len - t) / 0.01), cut: (t) => (700 + i * 900) * 2 ** (t / len), q: 1.3 });
}

// ---- Sweeps, falls and booms ---------------------------------------------

const riser = (from, to, gain, top = 9000) => {
  const at = B(from);
  const len = B(to) - at;
  wind(fx, at, len, { from: 300, to: top, gain, q: 1.6, shape: (x) => x ** 2.2 * Math.min(1, (1 - x) * 120), pan: (x) => Math.sin(x * 14) * 0.6 * x });
};
const crash = (at, gain) => {
  wind(fx, at, 2.6, { from: 9000, to: 2600, gain: gain * 1.5, q: 0.7, shape: (x) => Math.exp(-x * 6) * Math.min(1, x * 900) });
  wind(wet, at, 1.2, { from: 7000, to: 1500, gain: gain * 0.6, q: 0.7, shape: (x) => Math.exp(-x * 5) });
};
const boom = (at, gain, length = 1.7) => slide(fx, at, length, { from: 92, to: 31, gain, bend: 0.35, shape: (x) => Math.exp(-x * 3.4) * Math.min(1, x * 400) * Math.min(1, (1 - x) * 12) });
const pass = (at, gain, side) => {
  wind(fx, at - 0.7, 2, { from: 420, to: 260, gain, q: 1.1, shape: (x) => Math.exp(-(((x - 0.36) / 0.13) ** 2)), pan: (x) => clamp((x - 0.36) * 6, -1, 1) * side });
  slide(fx, at - 0.7, 2, { from: 150, to: 74, gain: gain * 0.5, saw: 0.7, bend: 1.6, shape: (x) => Math.exp(-(((x - 0.38) / 0.14) ** 2)) });
};
riser(4, 8, 0.3);
crash(B(8), 0.26);
boom(B(8), 0.6);
pass(B(cut("flyby")) + 0.55, 0.55, 1);
riser(12, 16, 0.24);
crash(B(16), 0.22);
riser(INTERIOR - 4, INTERIOR, 0.3);
boom(B(INTERIOR), 0.5);
riser(LANDING - 6, LANDING, 0.4);
crash(B(LANDING), 0.32);
boom(B(LANDING), 0.7);
pass(B(cut("over")) + 0.7, 0.5, -1);
crash(B(LANDING + 8), 0.2);
riser(cut("gear"), RAMP - 2, 0.36);
crash(B(RAMP - 2), 0.2);
boom(B(RAMP - 2), 1, 2);
// Backwards: each part of the dread is breathed in.
for (const b of [DREAD, DREAD + 4, DREAD + 8, DREAD + 12]) wind(wet, B(b) - 1.3, 1.3, { from: 900, to: 3800, gain: 0.3, q: 1.2, shape: (x) => x ** 4 });
riser(DREAD + 6, DROP - 1, 0.6, 12000);
crash(B(DROP), 0.5);
boom(B(DROP), 1.15, 2.4);
crash(B(DROP + 8), 0.3);
crash(B(DROP + 16), 0.34);
boom(B(DROP + 16), 0.6);
riser(DROP + 18, SURGING, 0.4);
crash(B(SURGING), 0.4);
riser(SURGING, LAST, 0.75, 13000);
{
  const at = B(SURGING);
  const len = B(LAST) - at;
  // The rush: a tone that climbs three octaves with the beat, and its fifth.
  for (const [k, pan] of [[1, -0.5], [1.4983, 0.5], [2.005, 0]]) slide(fx, at, len, { from: 82 * k, to: 880 * k, gain: 0.13, saw: 0.9, bend: 1.9, pan, shape: (x) => (0.25 + 0.75 * x) * Math.min(1, (1 - x) * 300) });
}

// ---- Black, the title, and eyes opening ----------------------------------

const black = F(CUES.black);
const title = F(CUES.title);
const eyes = F(CUES.eyes);
wind(wet, black + 0.02, title - black - 0.02, { from: 500, to: 5200, gain: 0.5, q: 1, shape: (x) => x ** 3 });
kick(drums, title, { gain: 1.2, tail: 0.6, tune: 41 });
boom(title, 1.3, 3.4);
crash(title, 0.55);
{
  const len = eyes - title + 2.2;
  const shape = (t) => Math.min(1, t / 0.012) * (0.35 + 0.65 * Math.exp(-t / 1.5)) * Math.min(1, (len - t) / 2.4);
  for (const [to, g] of [[synth, 0.85], [wet, 0.45]]) chord(to, title, len, [-12, 0, 7, 12, 19, 26, 27], { gain: g, voices: 7, spread: 0.18, shape, cut: (t) => 380 + 6800 * Math.exp(-t / 1.1), q: 0.9 });
  // The machine's last word, with every knob falling.
  const say = "0! 12~ 0 15!~ 12 0 10! 0~ 12 . 0! . 3~ 0 . .".split(" ");
  const step = BEAT / 4 / FPS;
  acid(bass, say.flatMap((w, i) => (w === "." ? [] : [{ at: title + i * step, length: step * (w.includes("~") ? 1.02 : 0.6), semi: Number.parseInt(w, 10), accent: w.includes("!"), slide: w.includes("~") }])), {
    cut: (t) => 5200 * 2 ** (-(t - title) * 2.1), res: () => 1, sweep: () => 1.6, decay: () => 0.25, drive: () => 2.2, gain: 0.4,
  });
}
{
  const len = total - eyes;
  const shape = (t) => Math.min(1, t / 1.6) * Math.min(1, Math.max(0, (len - 0.3 - t) / 3.4));
  for (const [to, g] of [[synth, 0.34], [wet, 0.4]]) chord(to, eyes, len, [-4, 8, 15, 19, 22, 27], { gain: g, voices: 5, spread: 0.13, shape, cut: (t) => 420 + 1100 * Math.min(1, t / 3), q: 0.7 });
  for (let i = 0; i < 14; i++) for (const [to, g] of [[synth, 0.1], [wet, 0.12]]) pluck(to, eyes + 0.6 + i * (BEAT / FPS), [31, 27, 34, 39, 31, 36, 27, 34][i % 8], { gain: g * (1 - i / 15), decay: 0.3, bright: 1.2, pan: Math.sin(i * 2.1) * 0.6 });
  for (let i = 0; i < 3; i++) for (const o of [0, 0.3]) kick(drums, eyes + 0.1 + i * 1.5 + o, { gain: (o ? 0.24 : 0.38) * (1 - i * 0.3), punch: 0.1, tail: 0.16, tune: 43 });
}

// ---- Sounds from the game, where the picture calls for them --------------

const sound = (name, at, gain = 1, pan = 0, take = 0) => {
  const def = SOUNDS[name];
  if (!def) throw new Error(`no sound called ${name}`);
  const s = def[0]((take % def[1]) * 7 + name.length);
  foley.write(at, s.length / GAME_RATE - 0.001, pan, (t) => {
    const x = t * GAME_RATE;
    const i = Math.floor(x);
    return (s[i] + ((s[i + 1] ?? 0) - s[i]) * (x - i)) * def[2] * gain;
  });
};
const shot = (id, frame = 0) => F(CUTS.find((c) => c.id === id).at + frame);
// When things happen inside a shot is known only once it has been filmed. The film crew leaves a list, in frames.
const seen = JSON.parse(readFileSync(path.join(import.meta.dirname, "cues.json"), "utf8"));
const when = (cue) => {
  const c = seen.cues.find((c) => c.cue === cue);
  if (!c) throw new Error(`the film has no ${cue}`);
  return F(c.frame);
};
const STEP = { deck: "step-deck", grit: "step-grit" };
/** How near the boots are in each shot. */
const NEAR = { cabin: 1.2, boots: 1.5, dawn: 1.1, morning: 1, noon: 0.8, evening: 0.9, dusk: 1, hunter: 1.1, above: 0.5, climb: 2, bay: 2, through: 2, scramble: 2 };
const RUN = cut("bolt");
seen.steps.filter((s) => F(s.frame) < when("seat")).forEach(({ frame, shot: id, on }, i) => {
  sound(STEP[on], F(frame), (NEAR[id] ?? (cut(id) >= RUN ? 1.7 : 1)) * (i % 2 ? 0.85 : 1), i % 2 ? 0.12 : -0.12, i);
});
sound("gear", when("gear-down"), 1.6);
sound("clamp", when("gear-locked"), 1);
sound("touchdown", when("touchdown"), 2.4);
sound("clang", when("touchdown") + 0.03, 0.9);
sound("airlock", when("ramp-moves"), 1.6);
sound("clang", when("ramp-down"), 1.4);
sound("thunder", shot("still", 20), 0.5);
for (let i = 0; i < 4; i++) {
  const pan = [-0.6, 0.5, -0.2, 0.7][i];
  sound("ping", when(`lamp-${i + 1}`), 0.7, pan);
  sound("switch", when(`lamp-${i + 1}`), 2.2, pan, i);
}
for (const [i, late] of [0, 0.1].entries()) sound("switch", when("helmet-lamp") + late, 1.8, 0.1, i);
sound("sentry-wake", shot("turn", 40), 0.9, 0.7);
sound("sentry-wake", when("wake"), 2.4);
sound("clang", when("wake") + 0.8, 1);
sound("contact", when("wake") + 1.3, 1.2);
sound("airlock", shot("bay", 6), 1.1);
sound("clamp", when("seat"), 1.8);
for (let i = 0; i < 5; i++) sound("switch", shot("seat", 4 + i * 8), 1.6, i % 2 ? 0.4 : -0.4, i);
sound("torch", shot("seat", 22), 0.9);
sound("chime", eyes + 1.5, 0.35);

// The picture goes black and so does the ship.
const shut = line([[0, 1], [black - 0.05, 1], [black + 0.12, 0], [eyes, 0], [eyes + 0.1, 1]]);
foley.each((s, t) => s * shut(t));

// ---- The desk ------------------------------------------------------------

/** How far everything else steps back for the kick. */
const duck = new Float32Array(drums.n).fill(1);
for (const [at, g] of kicks) {
  const s = Math.round(at * RATE);
  for (let i = 0; i < RATE * 0.36 && s + i < duck.length; i++) {
    const t = i / RATE;
    duck[s + i] = Math.min(duck[s + i], 1 - g * Math.min(1, t / 0.004) * Math.exp(-((t / 0.13) ** 2)));
  }
}
const pump = (b, deep) => {
  for (let i = 0; i < b.n; i++) {
    const g = 1 - (1 - duck[i]) * deep;
    b.l[i] *= g;
    b.r[i] *= g;
  }
  return b;
};
// Going aboard shuts the door on the music, and the window opens it again.
const door = octaves([[0, 19000], [INTERIOR - 0.01, 19000], [INTERIOR, 520], [INTERIOR + 8, 1300], [LANDING - 1, 9000], [LANDING, 19000], [RAMP - 2, 19000], [RAMP - 1.9, 3000], [DAY, 19000]]);

filter(bass, "high", 105, 0.7);
const echoes = echo(bass, (BEAT / FPS) * 0.75, 0.44, 2400);
const far = over([[0, 0.3], [INTERIOR, 0.42], [LANDING, 0.2], [RAMP, 0.45], [DAY, 0.65], [DREAD, 0.4], [DROP, 0.16], [LAST - 0.1, 0.24], [LAST + 2, 0.7]]);
const synthEcho = echo(synth, (BEAT / FPS) * 0.75, 0.5, 3200);
const verb = hall(filter(bus().add(wet).add(bass, over([[0, 0.1], [DAY, 0.4], [DREAD, 0.3], [DROP, 0.05], [LAST, 0.1]])).add(foley, over([[0, 0.12], [RAMP, 0.3], [DROP, 0.1]])).add(synth, 0.12), "high", 140), { decay: 3.6, damp: 4600, pre: 0.024 });
const line303 = bus().add(pump(bass, 0.62)).add(pump(echoes, 0.7), far);
const harmony = filter(bus().add(pump(synth, 0.8)).add(pump(synthEcho, 0.8), 0.2), "high", 110);
pump(verb, 0.55);
for (const b of [line303, harmony, verb]) filter(b, "low", door, 0.72);
filter(tops, "low", door, 0.72);
filter(drums, "low", (t) => Math.max(door(t), over([[0, 260], [7, 900], [8, 19000]])(t)), 0.72);
filter(tops, "high", 240);
filter(sub, "low", 190);

const parts = { drums: [drums, 0.4], tops: [tops, 1.9], sub: [pump(sub, 1), 0.5], acid: [line303, 1.75], synth: [harmony, 0.8], hall: [verb, 0.95], fx: [pump(fx, 0.35), 0.7], foley: [foley, 0.9] };
const out = bus();
for (const [b, g] of Object.values(parts)) out.add(b, g);
filter(out, "high", 24);
// Nothing at all for the last beat before the drop, but for the thing standing up in the dark; then again before the title.
const hush = line([[B(DROP - 1), 1], [B(DROP - 1) + 0.09, 0.1], [B(DROP) - 0.004, 0.06], [B(DROP), 1]]);
const wall = over([[0, 0.8], [8, 1], [INTERIOR - 0.1, 1.05], [INTERIOR, 0.9], [LANDING - 0.1, 1], [LANDING, 1.1], [RAMP - 2, 1.1], [RAMP, 0.95], [DAY, 0.95], [DREAD, 0.95], [DROP - 1, 1.05], [DROP, 1.35], [LAST, 1.5], [LAST + 1, 1.2], [LAST + 8, 1]]);
out.each((s, t) => Math.tanh(s * hush(t) * wall(t)) * 1.1);
const close = line([[total - 2.2, 1], [total - 0.15, 0]]);
out.each((s, t) => s * close(t));
limit(out);

mkdirSync(dir, { recursive: true });
wav(out, path.join(dir, "intro.wav"));
if (process.argv.includes("--stems")) for (const [name, [b, g]] of Object.entries(parts)) wav(limit(b.copy().add(b, g - 1)), path.join(dir, `intro-${name}.wav`));

// What it measures, a bar at a time.
const bars = [];
for (let b = 0; b < LAST + 24; b += 4) {
  const a = Math.round(B(b) * RATE);
  const z = Math.min(out.n, Math.round(B(b + 4) * RATE));
  if (a >= out.n) break;
  let e = 0;
  let p = 0;
  for (let i = a; i < z; i++) {
    e += out.l[i] ** 2 + out.r[i] ** 2;
    p = Math.max(p, Math.abs(out.l[i]));
  }
  bars.push(`${String(b / 4 + 1).padStart(2)} ${B(b).toFixed(2).padStart(6)}s ${(10 * Math.log10(e / 2 / (z - a))).toFixed(1).padStart(6)} dB peak ${p.toFixed(2)}`);
}
console.log(bars.join("\n"));
console.log(`${(out.n / RATE).toFixed(2)} s, surge to ${Math.round(3600 / SURGE.at(-1))} beats a minute`);
