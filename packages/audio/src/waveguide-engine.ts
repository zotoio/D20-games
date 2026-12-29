/*
 * Physically-modelled 4-stroke waveguide combustion engine synthesizer.
 * Adapted from Antonio-R1/engine-sound-generator (MIT License):
 * https://github.com/Antonio-R1/engine-sound-generator
 *
 * Security review: pure arithmetic over Float32Array delay lines; no DOM, eval,
 * dynamic imports, timers, or external I/O. Deterministic when given a seeded PRNG.
 */

import { clamp, clamp01 } from "@demos/core";

class DelayLine {
  private readonly data: Float32Array;
  private index = 0;

  constructor(length: number) {
    this.data = new Float32Array(Math.max(1, Math.floor(length)));
  }

  updateLeft(value: number): void {
    this.data[this.index] = value;
    this.index++;
    if (this.index >= this.data.length) this.index = 0;
  }

  updateRight(value: number): void {
    this.data[this.index] = value;
    this.index--;
    if (this.index < 0) this.index = this.data.length - 1;
  }

  getAt(offset: number): number {
    let i = this.index + offset;
    const len = this.data.length;
    while (i < 0) i += len;
    while (i >= len) i -= len;
    return this.data[i]!;
  }
}

class Waveguide {
  private readonly upper: DelayLine;
  private readonly lower: DelayLine;
  refLeft: number;
  refRight: number;
  outLeft = 0;
  outRight = 0;

  constructor(length: number, refLeft: number, refRight: number) {
    this.upper = new DelayLine(length);
    this.lower = new DelayLine(length);
    this.refLeft = refLeft;
    this.refRight = refRight;
  }

  step(inLeft: number, inRight: number): void {
    const lo = this.lower.getAt(0);
    const hi = this.upper.getAt(0);
    const refL = lo * this.refLeft;
    this.outLeft = lo * (1 - this.refLeft);
    const refR = hi * this.refRight;
    this.outRight = hi * (1 - this.refRight);
    this.upper.updateRight(clamp(inLeft + refL, -8, 8));
    this.lower.updateLeft(clamp(inRight + refR, -8, 8));
  }
}

class OnePoleLp {
  private readonly a: number;
  private y = 0;

  constructor(cutoffHz: number, sampleRate: number) {
    const rc = 1 / (2 * Math.PI * Math.max(20, cutoffHz));
    const dt = 1 / sampleRate;
    this.a = dt / (rc + dt);
  }

  step(x: number): number {
    this.y += this.a * (x - this.y);
    return this.y;
  }
}

class Cylinder {
  readonly cylinderWg = new Waveguide(10, 0.75, 0.75);
  readonly intakeWg: Waveguide;
  readonly exhaustWg: Waveguide;
  readonly extractorWg: Waveguide;
  private readonly intakeOpen: number;
  private readonly intakeClosed: number;
  private readonly exhaustOpen: number;
  private readonly exhaustClosed: number;
  private readonly ignitionTime: number;

  constructor(intakeLen: number, exhaustLen: number, extractorLen: number, ignitionTime = 0.022) {
    this.intakeOpen = 0.25;
    this.intakeClosed = 0.94;
    this.exhaustOpen = 0.24;
    this.exhaustClosed = 0.94;
    this.intakeWg = new Waveguide(intakeLen, 0.04, this.intakeOpen);
    this.exhaustWg = new Waveguide(exhaustLen, this.exhaustClosed, 0.04);
    this.extractorWg = new Waveguide(extractorLen, 0.04, 0.04);
    this.ignitionTime = ignitionTime;
  }

  step(intakeNoise: number, straightPipeLeft: number, phase: number, throttle: number, load: number): void {
    const exValve = phase > 0.72 && phase < 1.0 ? Math.sin(((phase - 0.72) / 0.28) * Math.PI) : 0;
    const inValve = phase > 0.0 && phase < 0.25 ? Math.sin((phase / 0.25) * Math.PI) : 0;
    const piston = Math.cos(4 * Math.PI * phase);
    const ign = phase > 0.46 && phase < 0.46 + this.ignitionTime * 3 ? Math.sin(((phase - 0.46) / (this.ignitionTime * 3)) * Math.PI) : 0;
    // Slight combustion pressure variation mimics real cyclic firing irregularity.
    const fuel = ign * (0.28 + 0.72 * throttle) * (0.75 + 0.45 * load);

    this.intakeWg.refRight = this.intakeOpen * inValve + this.intakeClosed * (1 - inValve);
    this.cylinderWg.refLeft = this.intakeWg.refRight;
    this.exhaustWg.refLeft = this.exhaustOpen * exValve + this.exhaustClosed * (1 - exValve);
    this.cylinderWg.refRight = this.exhaustWg.refLeft;

    const exOutR = this.exhaustWg.outRight;
    const extOutL = this.extractorWg.outLeft;
    const cylOutL = this.cylinderWg.outLeft;
    const cylOutR = this.cylinderWg.outRight;
    const inOutR = this.intakeWg.outRight;

    const cylAmp = piston * 0.42 + fuel * 4.4;
    this.extractorWg.step(exOutR, straightPipeLeft);
    this.exhaustWg.step(cylOutR * (1 - 0.25 * this.exhaustWg.refLeft), extOutL);
    this.cylinderWg.step(cylAmp + inOutR * (1 - this.intakeWg.refRight), extOutL * (1 - this.exhaustWg.refLeft));
    this.intakeWg.step(intakeNoise * inValve * (0.25 + 0.75 * throttle), cylOutL * (1 - this.intakeWg.refRight));
  }
}

class Muffler {
  private readonly elements: Waveguide[];
  private readonly inv: number;
  outLeft = 0;
  outRight = 0;

  constructor(lengths: readonly number[], action: number) {
    this.elements = lengths.map((l) => new Waveguide(l, 0.02, action));
    this.inv = 1 / this.elements.length;
  }

  step(input: number, outlet: number): void {
    const a = input * this.inv;
    const b = outlet * this.inv;
    this.outLeft = 0;
    this.outRight = 0;
    for (const el of this.elements) {
      this.outLeft += el.outLeft;
      this.outRight += el.outRight;
      el.step(a, b);
    }
  }
}

export interface WaveguideEngineOptions {
  readonly sampleRate: number;
  readonly cylinderCount?: number;
  readonly rpm: number;
  readonly load: number; // 0 = overrun / off-load, 1 = full throttle on-load
  readonly durationSec: number;
  readonly seed?: number;
}

/** Deterministic PRNG (Mulberry32) so rendered loops are reproducible across runs. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Renders a steady-RPM, seamlessly loopable mono PCM waveform from the
 * 4-stroke waveguide combustion model (suitable for ±15% pitch shifting across RPM bands).
 */
export function renderWaveguideLoop(opts: WaveguideEngineOptions): Float32Array {
  const sr = opts.sampleRate;
  const scale = sr / 44100;
  const cylCount = opts.cylinderCount ?? 4;
  const rpm = clamp(opts.rpm, 600, 7500);
  const load = clamp01(opts.load);
  const throttle = clamp01(0.18 + load * 0.82);
  const rng = makeRng(opts.seed ?? 1977);

  // Align loop length to an exact integer number of 4-stroke cycles for phase-coherent looping.
  const revPerSec = rpm / 120;
  const minCycles = Math.max(4, Math.round(opts.durationSec * revPerSec));
  const loopLen = Math.max(512, Math.round((minCycles / revPerSec) * sr));
  // Short 12 ms splice keeps phase-aligned pulses crisp without double-pulse overlap clicks.
  const fadeLen = Math.min(Math.floor(loopLen * 0.05), Math.floor(0.012 * sr));
  const totalLen = loopLen + fadeLen;

  const cyls: Cylinder[] = [];
  // Slightly unequal runner lengths give authentic off-road 4-cylinder boxer/diesel growl.
  const runnerOffsets = [0, 7, -4, 11, 3, -6];
  for (let i = 0; i < cylCount; i++) {
    const off = runnerOffsets[i % runnerOffsets.length]!;
    cyls.push(
      new Cylinder(
        Math.max(12, Math.round((68 + off * 0.6) * scale)),
        Math.max(18, Math.round((112 + off) * scale)),
        Math.max(16, Math.round((86 - off * 0.4) * scale)),
        0.02 + load * 0.012,
      ),
    );
  }

  const straightPipe = new Waveguide(Math.max(24, Math.round(138 * scale)), 0.14, 0.14);
  const muffler = new Muffler([Math.round(14 * scale), Math.round(23 * scale), Math.round(37 * scale), Math.round(53 * scale)], 0.34 - load * 0.1);
  const outlet = new Waveguide(Math.max(4, Math.round(8 * scale)), 0.05, 0.05);

  const intakeLp = new OnePoleLp(1800 + load * 2200, sr);
  const crankLp = new OnePoleLp(42, sr);
  const blockLp = new OnePoleLp(260 + load * 190, sr);
  const exhaustLp = new OnePoleLp(950 + load * 2400 + rpm * 0.42, sr);
  const exhaustHp1 = { x: 0, y: 0 };
  const exhaustHp2 = { x: 0, y: 0 };
  const bodyLp = new OnePoleLp(110 + rpm * 0.03, sr);

  const warmUp = Math.floor(0.25 * sr);
  const raw = new Float32Array(totalLen);
  let rev = 0;
  const revStep = revPerSec / sr;

  for (let i = -warmUp; i < totalLen; i++) {
    const white = rng() * 2 - 1;
    // Lower intake hiss so discrete cylinder combustion pulses dominate the tone.
    const intakeNoise = intakeLp.step(white * 0.22);
    const jitter = crankLp.step((rng() * 2 - 1) * 0.008);

    let blockSum = 0;
    let intakeSum = 0;
    let pipeIn = 0;
    for (let c = 0; c < cylCount; c++) {
      let ph = rev + c / cylCount + jitter;
      ph -= Math.floor(ph);
      cyls[c]!.step(intakeNoise, straightPipe.outLeft, ph, throttle, load);
      blockSum += cyls[c]!.cylinderWg.outRight;
      intakeSum += cyls[c]!.intakeWg.outLeft;
      pipeIn += cyls[c]!.exhaustWg.outRight * 0.78 + cyls[c]!.cylinderWg.outRight * 0.22;
    }

    straightPipe.step(pipeIn / cylCount, muffler.outLeft);
    outlet.step(muffler.outRight, 0);
    muffler.step(straightPipe.outRight, outlet.outLeft);

    // Subtle overrun exhaust crackle pops when off-load at mid/high RPM.
    let pop = 0;
    if (load < 0.25 && rpm > 1800 && rng() < 0.00055) {
      pop = (rng() * 0.6 + 0.4) * (rng() > 0.5 ? 1 : -1) * 1.1;
    }

    // Authentic rhythmic 4-stroke firing pulse envelope (2 pulses per rev for 4-cyl).
    const firePhase = rev * cylCount * 0.5;
    const fFrac = firePhase - Math.floor(firePhase);
    const cylPulse = Math.exp(-fFrac * 5.2) * Math.sin(Math.min(1, fFrac * 6.5) * Math.PI);
    const bodyFund = Math.sin(firePhase * Math.PI * 2) * 0.52 + Math.sin(firePhase * Math.PI * 4) * 0.28 + Math.sin(firePhase * Math.PI * 6) * 0.14;

    rev += revStep;
    if (rev >= 1) rev -= 1;

    if (i < 0) continue;
    const block = blockLp.step(blockSum / cylCount);
    const exRaw = exhaustLp.step(outlet.outRight * 1.55 + straightPipe.outRight * 0.42 + cylPulse * (0.95 + 0.9 * load) + pop);
    // Cascaded 2-pole DC/sub-bass blocker (~45 Hz) prevents muddy DC buildup.
    const hp1 = 0.994 * (exhaustHp1.y + exRaw - exhaustHp1.x);
    exhaustHp1.x = exRaw;
    exhaustHp1.y = hp1;
    const exHp = 0.994 * (exhaustHp2.y + hp1 - exhaustHp2.x);
    exhaustHp2.x = hp1;
    exhaustHp2.y = exHp;

    const sub = bodyLp.step(bodyFund) * (0.48 + 0.32 * load);
    const mixed = block * 0.35 + exHp * (0.72 + 0.58 * load) + intakeSum * (0.04 + 0.08 * load) + sub;
    // Warm exhaust pipe soft saturation (never harsh digital clip).
    const drive = 1.45 + load * 1.15;
    raw[i] = Math.tanh(mixed * drive) / Math.tanh(drive);
  }

  // Equal-power tail-to-head crossfade + peak normalize to -4 dBFS for headroom.
  const out = new Float32Array(loopLen);
  out.set(raw.subarray(0, loopLen));
  for (let i = 0; i < fadeLen; i++) {
    const k = i / fadeLen;
    out[i] = raw[i]! * Math.sqrt(k) + raw[loopLen + i]! * Math.sqrt(1 - k);
  }
  let peak = 0;
  for (let i = 0; i < loopLen; i++) {
    const a = Math.abs(out[i]!);
    if (a > peak) peak = a;
  }
  const norm = peak > 1e-5 ? 0.63 / peak : 1;
  for (let i = 0; i < loopLen; i++) out[i] = out[i]! * norm;
  return out;
}
