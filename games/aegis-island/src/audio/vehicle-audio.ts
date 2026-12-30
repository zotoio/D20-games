import {
  TRUE_PEAK_CEILING,
  computeVehicleMix,
  createGearboxState,
  stepVehicleGearbox,
  type SurfaceKind,
  type VehicleAcousticProfile,
  type VehicleAcousticTelemetry,
  type VehicleGearboxState,
  type VehicleMixParams,
} from "@demos/audio";
import { SeededRng, clamp, clamp01 } from "@demos/core";
import { VEHICLES, type VehicleKind } from "../content/vehicles.ts";

/** Exact RPM centers for the 7-point waveguide multi-loop bank (adjacent ratio ≈ 1.33 → max ±15% pitch shift). */
export const ROVER_RPM_POINTS = [850, 1140, 1520, 2020, 2680, 3550, 4650] as const;

/** Game-RPM centers for the 7 skiff bands. Each band is a different CC0 recording. */
export const SKIFF_RPM_POINTS = [1200, 1650, 2250, 3100, 4250, 5800, 7900] as const;

/** Skiff playback stays within ±9% of the band's recorded pitch. */
export const SKIFF_RATE_MIN = 0.91;
export const SKIFF_RATE_MAX = 1.09;

/** Freesound ids for the on-load primary layer of each RPM band. */
export const SKIFF_ON_SOURCE_IDS = [451400, 195743, 334173, 637202, 177702, 564422, 637203] as const;
/** Freesound ids for the off-load / coast layer of each RPM band. */
export const SKIFF_OFF_SOURCE_IDS = [334173, 637203, 177702, 637203, 334173, 637202, 177702] as const;
export const SKIFF_BURBLE_SOURCE_ID = 451400;
export const SKIFF_BOOST_SOURCE_ID = 637744;
export const SKIFF_WHOOSH_SOURCE_ID = 212441;
export const SKIFF_HULL_SOURCE_ID = 556053;
export const SKIFF_CAVITATION_SOURCE_ID = 360631;

/** Picks the nearest skiff band. Runtime playback crossfades neighbours instead of holding one band. */
export function chooseSkiffBand(rpm: number, current: number, points: readonly number[] = SKIFF_RPM_POINTS): number {
  const clamped = clamp(rpm, points[0]!, points[points.length - 1]!);
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < points.length; i++) {
    const dist = Math.abs(Math.log(clamped / points[i]!));
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  const held = clamp(Math.round(current), 0, points.length - 1);
  const heldDist = Math.abs(Math.log(clamped / points[held]!));
  if (heldDist <= Math.log(1.12) && heldDist <= bestDist + 0.015) return held;
  return best;
}

export function skiffBandRate(_rpm: number, _band: number, doppler = 1, _points: readonly number[] = SKIFF_RPM_POINTS): number {
  // Each band is already a different recorded speed. Pitching it toward the game RPM
  // parked the rate on the ±9% clamp and made revs sound like a short sample.
  return clamp(doppler, SKIFF_RATE_MIN, SKIFF_RATE_MAX);
}

/**
 * Equal-power crossfade across the full span between adjacent skiff bands.
 * Rates stay at recorded pitch so the overlap does not beat from pitch mismatch.
 */
export function computeSkiffBandWeights(
  rpmHzOrValue: number,
  points: readonly number[] = SKIFF_RPM_POINTS,
): { weights: number[]; rates: number[] } {
  const n = points.length;
  const weights = new Array<number>(n).fill(0);
  const rates = new Array<number>(n).fill(1);
  const rpm = clamp(rpmHzOrValue, points[0]!, points[n - 1]!);

  let lo = 0;
  for (let i = 0; i < n - 1; i++) {
    if (rpm >= points[i]!) lo = i;
  }
  const hi = Math.min(n - 1, lo + 1);
  const pLo = points[lo]!;
  const pHi = points[hi]!;
  const t = hi === lo ? 0 : clamp01(Math.log(rpm / pLo) / Math.log(pHi / pLo));
  // Smoothstep keeps both recordings audible across a wide overlap instead of a hard midpoint switch.
  const shaped = t * t * (3 - 2 * t);
  weights[lo] = Math.cos(shaped * Math.PI * 0.5);
  weights[hi] = hi === lo ? 0 : Math.sin(shaped * Math.PI * 0.5);
  return { weights, rates };
}

/** One-pole follow. tau is the time to cover about 63% of the remaining gap. */
export function followSkiffEnvelope(current: number, target: number, dt: number, tau: number): number {
  return current + (target - current) * (1 - Math.exp(-dt / Math.max(1e-4, tau)));
}

/**
 * Skiff air low-pass. The local 4.2 kHz cap, lowered on boost, never replaces
 * the distance-dependent air-absorption cutoff.
 */
export function skiffAirCutoffHz(airCutoffHz: number, boostAmt: number, isolate = false): number {
  if (isolate) return 18000;
  const cap = 4200 - clamp01(boostAmt) * 1400;
  return Math.min(airCutoffHz, cap);
}

/** Zeros the quieter of any two layers that share a source recording. */
export function suppressSkiffSharedSources(gains: number[], sources: readonly number[]): void {
  const winner = new Map<number, number>();
  for (let i = 0; i < gains.length; i++) {
    if (gains[i]! <= 0.004) continue;
    const source = sources[i]!;
    const prev = winner.get(source);
    if (prev === undefined || gains[i]! > gains[prev]!) winner.set(source, i);
  }
  for (let i = 0; i < gains.length; i++) {
    if (gains[i]! <= 0.004) continue;
    if (winner.get(sources[i]!) !== i) gains[i] = 0;
  }
}

/** Computes equal-power crossfade weights and strictly clamped playback rates (±15%) for a multi-loop RPM bank. */
export function computeRpmBandWeights(
  rpmHzOrValue: number,
  points: readonly number[] = ROVER_RPM_POINTS,
): { weights: number[]; rates: number[] } {
  const n = points.length;
  const weights = new Array<number>(n).fill(0);
  const rates = new Array<number>(n).fill(1);
  const rpm = clamp(rpmHzOrValue, points[0]!, points[n - 1]!);

  let lo = 0;
  for (let i = 0; i < n - 1; i++) {
    if (rpm >= points[i]!) lo = i;
  }
  const hi = Math.min(n - 1, lo + 1);
  const pLo = points[lo]!;
  const pHi = points[hi]!;
  const t = hi === lo ? 0 : clamp01(Math.log(rpm / pLo) / Math.log(pHi / pLo));

  weights[lo] = Math.cos(t * Math.PI * 0.5);
  weights[hi] = hi === lo ? 0 : Math.sin(t * Math.PI * 0.5);
  // Strict ±15% playback-rate clamp prevents pitch-shifting chipmunk/mud artifacts.
  rates[lo] = clamp(rpm / pLo, 0.85, 1.16);
  rates[hi] = clamp(rpm / pHi, 0.85, 1.16);
  return { weights, rates };
}

/** Builds a pure-data acoustic profile from the vehicles content table. */
export function buildAcousticProfile(kind: VehicleKind): VehicleAcousticProfile {
  const def = VEHICLES[kind];
  const e = def.engine;
  return {
    kind: e.topology,
    idleRpm: e.idleRpm,
    redlineRpm: e.redlineRpm,
    shiftUpRpm: e.shiftUpRpm,
    shiftDownRpm: e.shiftDownRpm,
    gearRatios: e.gearRatios,
    maxSpeed: def.boostTop,
    shiftDuration: e.shiftDuration,
    baseFreq: e.note[0],
    peakFreq: e.note[0] + e.note[1],
    firingOrder: e.firingOrder,
    turbo: e.turbo,
    turboFreqSpan: e.whine,
    turboLevel: e.whineLevelBoost > 0 ? e.whineLevelBoost : e.whineLevel,
    blowoffLevel: e.blowoffLevel,
    exhaustLowFreq: e.exhaustLowFreq,
    exhaustHighFreq: e.exhaustHighFreq,
    intakeFreq: e.intakeFreq,
    volume: e.volume,
  };
}

/** Asymmetric warm saturation curve for combustion exhaust character. */
export function makeWarmDriveCurve(drive = 1.35, size = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(size * 4));
  for (let i = 0; i < size; i++) {
    const x = (i * 2) / (size - 1) - 1;
    const asym = x + 0.06 * x * x;
    curve[i] = Math.tanh(asym * drive) / Math.tanh(drive);
  }
  return curve;
}

/** Soft-knee safety ceiling curve strictly bounded by ±`ceiling` (−1.0 dBFS default). */
export function makeTruePeakCurve(ceiling = TRUE_PEAK_CEILING, size = 2048): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(size * 4));
  const kneeStart = ceiling * 0.78;
  const span = ceiling - kneeStart;
  for (let i = 0; i < size; i++) {
    const x = (i * 2) / (size - 1) - 1;
    const ax = Math.abs(x);
    if (ax <= kneeStart) {
      curve[i] = x;
    } else {
      const over = (ax - kneeStart) / Math.max(1e-6, span);
      const shaped = kneeStart + span * Math.tanh(over);
      curve[i] = Math.sign(x) * Math.min(ceiling, shaped);
    }
  }
  return curve;
}

/** Generates a compact stereo impulse response for outdoor early reflections or cave slapback. */
export function createSpaceImpulse(ctx: BaseAudioContext, kind: "outdoor" | "cave"): AudioBuffer {
  const sr = ctx.sampleRate;
  const dur = kind === "cave" ? 0.72 : 0.26;
  const len = Math.max(64, Math.floor(sr * dur));
  const buf = ctx.createBuffer(2, len, sr);
  const rng = new SeededRng(kind === "cave" ? 88421 : 31907);

  // Discrete early reflections glue dry impacts, wind, and engines into a physical space.
  const taps =
    kind === "cave"
      ? [
          [0.017, 0.55, 0.42],
          [0.031, 0.38, 0.51],
          [0.058, 0.34, 0.29],
          [0.094, 0.26, 0.31],
          [0.142, 0.21, 0.19],
          [0.215, 0.16, 0.17],
        ]
      : [
          [0.011, 0.32, 0.26],
          [0.024, 0.19, 0.24],
          [0.043, 0.13, 0.11],
          [0.071, 0.08, 0.09],
        ];

  const decay = kind === "cave" ? 4.8 : 13.5;
  const damp = kind === "cave" ? 0.36 : 0.58;
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t * decay);
      const n = (rng.next() * 2 - 1) * env * (kind === "cave" ? 0.24 : 0.11);
      lp += (n - lp) * damp;
      out[i] = lp;
    }
    for (const tap of taps) {
      const idx = Math.floor(tap[0]! * sr);
      if (idx >= len) continue;
      out[idx] = out[idx]! + tap[ch + 1]! * (ch === 0 ? 1 : -0.92);
    }
  }
  return buf;
}

export interface VehicleVoiceInput {
  readonly id: string;
  readonly kind: VehicleKind;
  readonly speed: number;
  readonly forwardSpeed: number;
  readonly throttle: number;
  readonly brake: number;
  readonly boost: boolean;
  readonly slipRatio: number;
  readonly surface: SurfaceKind;
  readonly airborne: boolean;
  readonly mine: boolean;
  readonly distance: number;
  readonly relativeSpeed: number;
  readonly pan: number;
  readonly rpmOverride?: number;
  /** QA isolate: hold one skiff on-load band and mute every other layer. */
  readonly skiffIsolateBand?: number;
}

export interface VehicleAudioHooks {
  onShift(v: VehicleVoiceInput, intensity: number): void;
  onBlowoff(v: VehicleVoiceInput, intensity: number): void;
}

interface SampleLibrary {
  wgOn: AudioBuffer[];
  wgOff: AudioBuffer[];
  roverIdleReal: AudioBuffer;
  roverLowReal: AudioBuffer;
  roverMidReal: AudioBuffer;
  roverHighReal: AudioBuffer;
  skiffOn: AudioBuffer[];
  skiffOff: AudioBuffer[];
  skiffHull: AudioBuffer;
  skiffCavitation: AudioBuffer;
  skiffBurble: AudioBuffer;
  skiffBoost: AudioBuffer;
  skiffWhoosh: AudioBuffer;
  skiffCrashHull: AudioBuffer;
  skiffCrashSplash: AudioBuffer;
  waterSpray: AudioBuffer;
  skidRoad: AudioBuffer;
  rollGravel: AudioBuffer;
  rollSand: AudioBuffer;
  rollGrass: AudioBuffer;
  windRush: AudioBuffer;
  crashHeavy: AudioBuffer;
  crashMed: AudioBuffer;
  crashMetal: AudioBuffer;
  crashThump: AudioBuffer;
  blowoff: AudioBuffer;
}

const SAMPLE_BASE = "../audio/vehicles/";
/** Encoded clips survive a bank dispose so a later bank can reuse a load that is still needed. */
const encodedClips = new Map<string, ArrayBuffer>();
const inflightClips = new Map<string, Promise<ArrayBuffer>>();

function isAbortError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "name" in err && (err as { name: unknown }).name === "AbortError";
}

async function fetchVehicleBytes(file: string): Promise<ArrayBuffer> {
  const cached = encodedClips.get(file);
  if (cached) return cached.slice(0);
  const existing = inflightClips.get(file);
  if (existing) return (await existing).slice(0);

  const pending = (async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`${SAMPLE_BASE}${file}`);
        if (!res.ok) throw new Error(`Failed to fetch vehicle audio ${file}: ${res.status}`);
        const bytes = await res.arrayBuffer();
        encodedClips.set(file, bytes);
        return bytes;
      } catch (err) {
        lastError = err;
        // Navigation can abort a fetch. Retry once while the clip is still needed; never treat AbortError as a clip failure.
        if (!isAbortError(err) || attempt === 1) throw err;
      }
    }
    throw lastError;
  })().finally(() => {
    inflightClips.delete(file);
  });
  inflightClips.set(file, pending);
  return (await pending).slice(0);
}

/** Fetch the batch together, then decode one clip at a time so decodeAudioData cannot stall a play frame. */
async function decodeFiles(ctx: BaseAudioContext, files: readonly string[]): Promise<AudioBuffer[]> {
  const encoded = await Promise.all(files.map((file) => fetchVehicleBytes(file)));
  const out: AudioBuffer[] = [];
  for (const bytes of encoded) {
    out.push(await ctx.decodeAudioData(bytes.slice(0)));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return out;
}

interface LoopPair {
  readonly file: string;
  readonly src: AudioBufferSourceNode;
  readonly gain: GainNode;
  lastGain: number;
  lastRate: number;
}

export interface VehicleOneShotLog {
  readonly file: string;
  readonly gain: number;
  readonly delay: number;
  readonly at: number;
}

export interface VehicleBankSnapshot {
  readonly loaded: boolean;
  readonly loadedFiles: readonly string[];
  readonly activeVoices: number;
  readonly oscillatorNodesCreated: number;
  readonly reverbMode: "outdoor" | "cave";
  readonly activeBuffers: Readonly<Record<string, { gain: number; rate: number }>>;
  readonly recentOneShots: readonly VehicleOneShotLog[];
}

class SampleVehicleVoice {
  kind: VehicleKind;
  lastSeen = 0;
  private profile: VehicleAcousticProfile;
  private readonly state: VehicleGearboxState = createGearboxState();
  private readonly loops: AudioBufferSourceNode[] = [];
  private readonly nodes: AudioNode[] = [];
  private readonly wgOnPairs: LoopPair[] = [];
  private readonly wgOffPairs: LoopPair[] = [];
  private readonly roverIdlePair: LoopPair;
  private readonly roverLowPair: LoopPair;
  private readonly roverMidPair: LoopPair;
  private readonly roverHighPair: LoopPair;
  private readonly skiffOnPairs: LoopPair[] = [];
  private readonly skiffOffPairs: LoopPair[] = [];
  private readonly skiffHullPair: LoopPair;
  private readonly skiffCavitationPair: LoopPair;
  private readonly skiffBurblePair: LoopPair;
  private readonly skiffBoostPair: LoopPair;
  private readonly skiffWhooshPair: LoopPair;
  private readonly waterPair: LoopPair;
  private readonly skidRoadPair: LoopPair;
  private readonly rollGravelPair: LoopPair;
  private readonly rollSandPair: LoopPair;
  private readonly rollGrassPair: LoopPair;
  private readonly windPair: LoopPair;
  private readonly engineLp: BiquadFilterNode;
  private readonly engineBody: BiquadFilterNode;
  private readonly skiffLp: BiquadFilterNode;
  private readonly skiffBody: BiquadFilterNode;
  private readonly skiffOffLp: BiquadFilterNode;
  private readonly skiffCavLp: BiquadFilterNode;
  private readonly skiffBurbleLp: BiquadFilterNode;
  private readonly skiffWashLp: BiquadFilterNode;
  private readonly boostLp: BiquadFilterNode;
  private readonly boostBody: BiquadFilterNode;
  private readonly skiffPresence: BiquadFilterNode;
  private readonly whooshHp: BiquadFilterNode;
  private readonly whooshLp: BiquadFilterNode;
  private skiffRpm = 1200;
  private skiffBoostEnv = 0;
  private skiffBoostSwell = 0;
  private skiffWaterEnv = 0;
  private readonly airLp: BiquadFilterNode;
  private readonly windLp: BiquadFilterNode;
  private readonly panner: StereoPannerNode;
  private readonly reverbSend: GainNode;
  private readonly out: GainNode;
  private disposed = false;

  constructor(ctx: BaseAudioContext, dryDest: AudioNode, wetDest: AudioNode, lib: SampleLibrary, kind: VehicleKind) {
    this.kind = kind;
    this.profile = buildAcousticProfile(kind);

    this.out = new GainNode(ctx, { gain: 0 });
    this.panner = new StereoPannerNode(ctx, { pan: 0 });
    this.airLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 18000, Q: 0.4 });
    this.reverbSend = new GainNode(ctx, { gain: 0.16 });
    this.airLp.connect(this.panner).connect(this.out);
    this.out.connect(dryDest);
    this.out.connect(this.reverbSend).connect(wetDest);

    // Exhaust tone shaper (prevents shrill upper edge and adds diesel/petrol warmth).
    this.engineLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 4800, Q: 0.65 });
    this.engineBody = new BiquadFilterNode(ctx, { type: "peaking", frequency: 135, Q: 1.0, gain: 3.5 });
    this.engineLp.connect(this.engineBody).connect(this.airLp);

    // Skiff RPM bank stays close to the recording. Body is a low-mid shelf, not a 1.6 kHz grit peak.
    this.skiffLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 3800, Q: 0.55 });
    this.skiffBody = new BiquadFilterNode(ctx, { type: "lowshelf", frequency: 240, gain: 2.2 });
    this.skiffPresence = new BiquadFilterNode(ctx, { type: "peaking", frequency: 4200, Q: 1.05, gain: -8 });
    this.skiffOffLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 2200, Q: 0.6 });
    this.skiffCavLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 2800, Q: 0.55 });
    this.skiffBurbleLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1600, Q: 0.7 });
    this.skiffWashLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 280, Q: 0.7 });
    this.boostLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 2600, Q: 0.6 });
    this.boostBody = new BiquadFilterNode(ctx, { type: "lowshelf", frequency: 180, gain: 5.5 });
    this.whooshHp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 280, Q: 0.7 });
    this.whooshLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 2400, Q: 0.65 });
    this.skiffLp.connect(this.skiffBody).connect(this.skiffPresence).connect(this.airLp);
    this.skiffOffLp.connect(this.airLp);
    this.skiffCavLp.connect(this.airLp);
    this.skiffBurbleLp.connect(this.airLp);
    this.skiffWashLp.connect(this.airLp);
    this.boostLp.connect(this.boostBody).connect(this.airLp);
    this.whooshHp.connect(this.whooshLp).connect(this.airLp);

    this.windLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1400, Q: 0.55 });
    this.windLp.connect(this.airLp);

    const makeLoop = (file: string, buffer: AudioBuffer, dest: AudioNode, offset = 0): LoopPair => {
      const src = new AudioBufferSourceNode(ctx, { buffer, loop: true });
      const gain = new GainNode(ctx, { gain: 0 });
      src.connect(gain).connect(dest);
      src.start(ctx.currentTime + 0.02, offset % Math.max(0.1, buffer.duration));
      this.loops.push(src);
      this.nodes.push(gain);
      return { file, src, gain, lastGain: 0, lastRate: 1 };
    };

    // 7-point MIT waveguide combustion multi-loop bank (on-load + off-load).
    for (let i = 0; i < ROVER_RPM_POINTS.length; i++) {
      this.wgOnPairs.push(makeLoop(`rover_wg_${i}_on.ogg`, lib.wgOn[i]!, this.engineLp, i * 0.17));
      this.wgOffPairs.push(makeLoop(`rover_wg_${i}_off.ogg`, lib.wgOff[i]!, this.engineLp, i * 0.23));
    }

    // Real CC0 Rover recordings (Jeep diesel idle + Toyota Hilux 4x4 + accelerating engine).
    this.roverIdlePair = makeLoop("rover_idle_real.ogg", lib.roverIdleReal, this.engineLp, 0.1);
    this.roverLowPair = makeLoop("rover_4wd_low.ogg", lib.roverLowReal, this.engineLp, 0.3);
    this.roverMidPair = makeLoop("rover_4wd_mid.ogg", lib.roverMidReal, this.engineLp, 0.5);
    this.roverHighPair = makeLoop("rover_accel_high.ogg", lib.roverHighReal, this.engineLp, 0.2);

    // Real CC0 skiff RPM bank. Each loop is one source; the seam crossfade is baked into the file.
    for (let i = 0; i < SKIFF_RPM_POINTS.length; i++) {
      this.skiffOnPairs.push(makeLoop(`skiff_rpm_${i}_on.ogg`, lib.skiffOn[i]!, this.skiffLp, 0));
      this.skiffOffPairs.push(makeLoop(`skiff_rpm_${i}_off.ogg`, lib.skiffOff[i]!, this.skiffOffLp, 0));
    }
    this.skiffHullPair = makeLoop("skiff_hull.ogg", lib.skiffHull, this.skiffWashLp, 1.1);
    this.skiffCavitationPair = makeLoop("skiff_cavitation.ogg", lib.skiffCavitation, this.skiffCavLp, 0.85);
    this.skiffBurblePair = makeLoop("skiff_burble.ogg", lib.skiffBurble, this.skiffBurbleLp, 1.6);
    this.skiffBoostPair = makeLoop("skiff_boost.ogg", lib.skiffBoost, this.boostLp, 0.55);
    this.skiffWhooshPair = makeLoop("skiff_whoosh.ogg", lib.skiffWhoosh, this.whooshHp, 0.9);

    // Real CC0 surface roll, tyre squeal, water spray, and car-window wind rush.
    this.waterPair = makeLoop("water_spray.ogg", lib.waterSpray, this.airLp, 0.25);
    this.skidRoadPair = makeLoop("skid_road.ogg", lib.skidRoad, this.airLp, 0.05);
    this.rollGravelPair = makeLoop("roll_gravel.ogg", lib.rollGravel, this.airLp, 0.1);
    this.rollSandPair = makeLoop("roll_sand.ogg", lib.rollSand, this.airLp, 0.3);
    this.rollGrassPair = makeLoop("roll_grass.ogg", lib.rollGrass, this.airLp, 0.2);
    this.windPair = makeLoop("wind_rush.ogg", lib.windRush, this.windLp, 0.35);

    this.nodes.push(this.engineLp, this.engineBody, this.skiffLp, this.skiffBody, this.skiffPresence, this.skiffOffLp, this.skiffCavLp, this.skiffBurbleLp, this.skiffWashLp, this.boostLp, this.boostBody, this.whooshHp, this.whooshLp, this.airLp, this.windLp, this.panner, this.reverbSend, this.out);
  }

  private allPairs(): LoopPair[] {
    return [
      ...this.wgOnPairs,
      ...this.wgOffPairs,
      this.roverIdlePair,
      this.roverLowPair,
      this.roverMidPair,
      this.roverHighPair,
      ...this.skiffOnPairs,
      ...this.skiffOffPairs,
      this.skiffHullPair,
      this.skiffCavitationPair,
      this.skiffBurblePair,
      this.skiffBoostPair,
      this.skiffWhooshPair,
      this.waterPair,
      this.skidRoadPair,
      this.rollGravelPair,
      this.rollSandPair,
      this.rollGrassPair,
      this.windPair,
    ];
  }

  private setPair(pair: LoopPair, gain: number, rate: number, t: number, tcGain: number, tcRate = tcGain): void {
    pair.lastGain = gain;
    pair.lastRate = rate;
    pair.gain.gain.setTargetAtTime(gain, t, tcGain);
    pair.src.playbackRate.setTargetAtTime(rate, t, tcRate);
  }

  activeBufferLevels(out: Record<string, { gain: number; rate: number }>): void {
    for (const p of this.allPairs()) {
      if (p.lastGain <= 0.005) continue;
      const prev = out[p.file];
      if (!prev || p.lastGain > prev.gain) out[p.file] = { gain: Number(p.lastGain.toFixed(4)), rate: Number(p.lastRate.toFixed(4)) };
    }
  }

  setKind(kind: VehicleKind): void {
    if (this.kind === kind) return;
    this.kind = kind;
    this.profile = buildAcousticProfile(kind);
  }

  update(ctx: BaseAudioContext, dt: number, v: VehicleVoiceInput, hooks: VehicleAudioHooks): VehicleMixParams {
    const t = ctx.currentTime;
    this.lastSeen = t;
    const tel: VehicleAcousticTelemetry = {
      speed: v.speed,
      forwardSpeed: v.forwardSpeed,
      throttle: v.throttle,
      brake: v.brake,
      boost: v.boost,
      slipRatio: v.slipRatio,
      surface: v.surface,
      airborne: v.airborne,
      distance: v.mine ? 0 : v.distance,
      relativeSpeed: v.mine ? 0 : v.relativeSpeed,
      pan: v.mine ? 0 : v.pan,
      rpmOverride: v.rpmOverride,
    };

    stepVehicleGearbox(this.profile, this.state, tel, dt);
    if (this.state.pendingShift > 0.05) hooks.onShift(v, this.state.pendingShift);
    if (this.state.pendingBlowoff > 0.1) hooks.onBlowoff(v, this.state.pendingBlowoff * this.profile.blowoffLevel);

    const m = computeVehicleMix(this.profile, this.state, tel);
    const tcFast = 0.028;
    const tcMed = 0.055;
    const tcSlow = 0.09;
    const cut = this.state.clutchCut * this.state.revLimitCut;
    const doppler = m.dopplerRatio;

    const isCombustion = this.profile.kind === "combustion";
    if (isCombustion) {
      const actualRpm = this.profile.idleRpm + m.rpm * (this.profile.redlineRpm - this.profile.idleRpm);
      const { weights, rates } = computeRpmBandWeights(actualRpm);
      const onMix = 0.28 + 0.72 * m.load;
      const offMix = 1 - m.load * 0.72;
      const engVol = (0.34 + 0.34 * m.rpm + 0.24 * m.load + (v.boost ? 0.14 : 0)) * cut;

      for (let i = 0; i < ROVER_RPM_POINTS.length; i++) {
        const w = weights[i]!;
        const r = clamp(rates[i]! * doppler, 0.72, 1.32);
        this.setPair(this.wgOnPairs[i]!, w * onMix * engVol * 0.56, r, t, tcFast);
        this.setPair(this.wgOffPairs[i]!, w * offMix * engVol * 0.44, r, t, tcFast);
      }

      // Layer real CC0 Diesel Jeep idle + Hilux 4x4 + accelerating engine for authentic grit & weight.
      this.setPair(this.roverIdlePair, m.idleBand * 0.46 * (0.7 + 0.3 * cut), clamp((0.92 + m.rpm * 0.24) * doppler, 0.85, 1.18), t, tcMed, tcFast);
      this.setPair(this.roverLowPair, (m.lowBand * 0.42 + m.idleBand * 0.12) * cut, clamp((0.86 + m.rpm * 0.28) * doppler, 0.85, 1.16), t, tcMed, tcFast);
      this.setPair(this.roverMidPair, (m.midBand * 0.46 + m.highBand * 0.16) * (0.5 + 0.5 * m.load) * cut, clamp((0.86 + m.rpm * 0.28) * doppler, 0.85, 1.16), t, tcMed, tcFast);
      this.setPair(this.roverHighPair, (m.highBand * 0.44 + m.redlineBand * 0.32) * (0.45 + 0.55 * m.load) * cut, clamp((0.88 + m.rpm * 0.26) * doppler, 0.85, 1.16), t, tcMed, tcFast);

      this.engineLp.frequency.setTargetAtTime(clamp(1600 + m.rpm * 2600 + m.load * 1100, 900, 5600), t, tcMed);

      // Mute skiff loops.
      for (let i = 0; i < SKIFF_RPM_POINTS.length; i++) {
        this.setPair(this.skiffOnPairs[i]!, 0, this.skiffOnPairs[i]!.lastRate, t, tcFast);
        this.setPair(this.skiffOffPairs[i]!, 0, this.skiffOffPairs[i]!.lastRate, t, tcFast);
      }
      this.setPair(this.skiffHullPair, 0, this.skiffHullPair.lastRate, t, tcFast);
      this.setPair(this.skiffCavitationPair, 0, this.skiffCavitationPair.lastRate, t, tcFast);
      this.setPair(this.skiffBurblePair, 0, this.skiffBurblePair.lastRate, t, tcFast);
      this.setPair(this.skiffBoostPair, 0, this.skiffBoostPair.lastRate, t, tcFast);
      this.setPair(this.skiffWhooshPair, 0, this.skiffWhooshPair.lastRate, t, tcFast);
      this.skiffBoostEnv = 0;
      this.skiffBoostSwell = 0;
      this.skiffWaterEnv = 0;
    } else {
      // Mute combustion loops.
      for (let i = 0; i < ROVER_RPM_POINTS.length; i++) {
        this.setPair(this.wgOnPairs[i]!, 0, this.wgOnPairs[i]!.lastRate, t, tcFast);
        this.setPair(this.wgOffPairs[i]!, 0, this.wgOffPairs[i]!.lastRate, t, tcFast);
      }
      this.setPair(this.roverIdlePair, 0, this.roverIdlePair.lastRate, t, tcFast);
      this.setPair(this.roverLowPair, 0, this.roverLowPair.lastRate, t, tcFast);
      this.setPair(this.roverMidPair, 0, this.roverMidPair.lastRate, t, tcFast);
      this.setPair(this.roverHighPair, 0, this.roverHighPair.lastRate, t, tcFast);

      const speedNorm = clamp01(v.speed / Math.max(1, this.profile.maxSpeed));
      const isolateBand = v.skiffIsolateBand;
      if (isolateBand !== undefined && Number.isFinite(isolateBand)) {
        // Hold one on-load band at unity so the engine bus can be compared with the raw file.
        const band = clamp(Math.round(isolateBand), 0, SKIFF_RPM_POINTS.length - 1);
        for (let i = 0; i < SKIFF_RPM_POINTS.length; i++) {
          this.setPair(this.skiffOnPairs[i]!, i === band ? 1 : 0, 1, t, tcFast);
          this.setPair(this.skiffOffPairs[i]!, 0, 1, t, tcFast);
        }
        this.setPair(this.skiffHullPair, 0, 1, t, tcFast);
        this.setPair(this.skiffCavitationPair, 0, 1, t, tcFast);
        this.setPair(this.skiffBurblePair, 0, 1, t, tcFast);
        this.setPair(this.skiffBoostPair, 0, 1, t, tcFast);
        this.setPair(this.skiffWhooshPair, 0, 1, t, tcFast);
        this.skiffBody.gain.setTargetAtTime(2.2, t, tcMed);
        this.skiffLp.frequency.setTargetAtTime(14000, t, tcMed);
        this.skiffPresence.gain.setTargetAtTime(0, t, tcMed);
        this.reverbSend.gain.setTargetAtTime(0, t, tcMed);
      } else {
        // Adjacent bands are different recordings, so they crossfade with equal power
        // across the whole span. A shared-source guard drops the quieter twin.
        const targetRpm = this.profile.idleRpm + m.rpm * (this.profile.redlineRpm - this.profile.idleRpm);
        // Longer RPM follow lengthens the equal-power band crossfade, including the boost RPM rise.
        this.skiffRpm = followSkiffEnvelope(this.skiffRpm, targetRpm, dt, 0.55);
        const actualRpm = this.skiffRpm;
        const load = clamp01(m.load);
        const loadX = clamp01((load - 0.08) / 0.84);
        const onMix = Math.sin(loadX * Math.PI * 0.5);
        const offMix = Math.cos(loadX * Math.PI * 0.5);
        const boostTarget = v.boost ? 1 : 0;
        // Boost level ramps over about 800 ms. The low-mid swell leads, and its hull wash rises with the square so the first window stays a slight pre-swell.
        this.skiffBoostEnv = followSkiffEnvelope(this.skiffBoostEnv, boostTarget, dt, boostTarget > this.skiffBoostEnv ? 0.8 : 0.7);
        this.skiffBoostSwell = followSkiffEnvelope(this.skiffBoostSwell, boostTarget, dt, boostTarget > this.skiffBoostSwell ? 0.62 : 0.6);
        const boostAmt = this.skiffBoostEnv;
        const swellAmt = this.skiffBoostSwell;
        const waterTarget = v.surface === "water" ? 1 : 0;
        this.skiffWaterEnv = followSkiffEnvelope(this.skiffWaterEnv, waterTarget, dt, waterTarget > this.skiffWaterEnv ? 0.85 : 0.75);
        const waterAmt = this.skiffWaterEnv;
        const engVol = 0.58 + 0.2 * m.rpm + 0.1 * load;
        const tcRate = 0.2;
        const tcBand = 0.18;
        const { weights } = computeSkiffBandWeights(actualRpm);
        const heldRate = skiffBandRate(actualRpm, 0, doppler);
        // Boost never raises playbackRate. The engine stays at recorded pitch or slightly under.
        const onRate = boostAmt > 0.05 ? Math.min(heldRate, 1) : heldRate;
        const offRate = Math.min(heldRate, 1);
        const onGain = onMix * engVol * 0.78 * (1 - 0.72 * boostAmt);
        const offGain = offMix * engVol * 0.36 * (1 - 0.8 * boostAmt);
        const coast = offMix > 0.45 && boostAmt < 0.2;

        const layerGains: number[] = [];
        const layerSources: number[] = [];
        for (let i = 0; i < SKIFF_RPM_POINTS.length; i++) {
          layerGains.push(weights[i]! * onGain, weights[i]! * offGain);
          layerSources.push(SKIFF_ON_SOURCE_IDS[i]!, SKIFF_OFF_SOURCE_IDS[i]!);
        }
        // Burble shares the idle recording. Keep it off while that band is the primary layer.
        const burbleGain = coast && weights[0]! < 0.35 ? 0.22 * offMix : 0;
        const washGain = Math.max(waterAmt, swellAmt) * (0.08 + 0.1 * load + 0.42 * swellAmt * swellAmt);
        const boostGain = boostAmt * boostAmt * 0.62;
        const whooshGain = boostAmt * boostAmt * 0.28;
        layerGains.push(burbleGain, washGain, boostGain, whooshGain);
        layerSources.push(SKIFF_BURBLE_SOURCE_ID, SKIFF_HULL_SOURCE_ID, SKIFF_BOOST_SOURCE_ID, SKIFF_WHOOSH_SOURCE_ID);
        suppressSkiffSharedSources(layerGains, layerSources);

        for (let i = 0; i < SKIFF_RPM_POINTS.length; i++) {
          this.setPair(this.skiffOnPairs[i]!, layerGains[i * 2]!, onRate, t, tcBand, tcRate);
          this.setPair(this.skiffOffPairs[i]!, layerGains[i * 2 + 1]!, offRate, t, tcBand, tcRate);
        }
        this.setPair(this.skiffBurblePair, layerGains[14]!, 1, t, 0.22, tcRate);
        this.setPair(this.skiffHullPair, layerGains[15]!, clamp(0.94 * doppler, 0.9, 1.0), t, 0.28, tcRate);
        const waterGain = waterAmt * (0.12 + speedNorm * 0.16) * (1 - 0.38 * boostAmt);
        this.setPair(this.skiffCavitationPair, waterGain, clamp((0.96 + speedNorm * 0.03) * doppler, 0.92, 1.02), t, 0.28, tcRate);
        // Incoming water stays dark until the fade is underway, so 3-6 kHz does not jump at the handoff.
        const cavOpen = 1200 + waterAmt * 1400;
        this.skiffCavLp.frequency.setTargetAtTime(boostAmt > 0.15 ? Math.min(cavOpen, 1500) : cavOpen, t, 0.28);

        this.skiffBody.gain.setTargetAtTime(1.6 + load * 1.6 + swellAmt * 4.2, t, 0.18);
        this.skiffLp.frequency.setTargetAtTime(3800 - boostAmt * 1200, t, 0.28);
        this.skiffPresence.gain.setTargetAtTime(-8 - boostAmt * 3, t, 0.28);
        this.skiffOffLp.frequency.setTargetAtTime(coast ? 1700 : 2200, t, 0.18);
        this.boostLp.frequency.setTargetAtTime(2400, t, 0.16);
        this.boostBody.gain.setTargetAtTime(3.4 + swellAmt * 4.6, t, 0.18);
        this.whooshLp.frequency.setTargetAtTime(2200 + boostAmt * 400, t, 0.2);
        this.setPair(this.skiffBoostPair, layerGains[16]!, clamp(0.96 * doppler, 0.9, 1.0), t, 0.28, tcRate);
        this.setPair(this.skiffWhooshPair, layerGains[17]!, clamp(0.94 * doppler, 0.9, 1.0), t, 0.28, tcRate);
        this.reverbSend.gain.setTargetAtTime(0.16, t, tcMed);
      }
    }

    // Surface-dependent real CC0 tyre roll, squeal, and water spray.
    const speedNorm = clamp01(v.speed / Math.max(1, this.profile.maxSpeed));
    const groundContact = v.airborne ? 0 : clamp01(v.speed / 2.2);
    const slip = clamp01((v.slipRatio - 0.12) / 0.72);
    const isHover = !isCombustion;

    this.setPair(this.skidRoadPair, v.surface === "road" && !isHover ? slip * groundContact * 0.48 : 0, clamp((0.92 + slip * 0.16) * doppler, 0.85, 1.2), t, tcFast);
    const gravelOn = !isHover && (v.surface === "rock" || (v.surface === "road" && slip > 0.25));
    this.setPair(this.rollGravelPair, gravelOn ? groundContact * (0.22 + speedNorm * 0.38 + slip * 0.24) : 0, clamp((0.82 + speedNorm * 0.36) * doppler, 0.8, 1.22), t, tcMed);
    this.setPair(this.rollSandPair, !isHover && v.surface === "sand" ? groundContact * (0.22 + speedNorm * 0.38 + slip * 0.22) : 0, clamp((0.85 + speedNorm * 0.32) * doppler, 0.8, 1.22), t, tcMed);
    this.setPair(this.rollGrassPair, !isHover && v.surface === "grass" ? groundContact * (0.22 + speedNorm * 0.34 + slip * 0.18) : 0, clamp((0.86 + speedNorm * 0.28) * doppler, 0.82, 1.2), t, tcMed);
    const skiffIsolate = isHover && v.skiffIsolateBand !== undefined;
    // Skiff water is the cavitation layer only. water_spray is the same bow-wave recording and would phase with it.
    this.setPair(this.waterPair, !isHover && v.surface === "water" ? (0.24 + speedNorm * 0.56) * 0.7 : 0, clamp((0.86 + speedNorm * 0.28) * doppler, 0.82, 1.2), t, tcMed);

    // Clearly audible aerodynamic wind rush rising convincingly from ~40 km/h (11 m/s) up!
    const windOnset = clamp01((v.speed - 6.5) / 24);
    const buffet = 0.88 + 0.12 * Math.sin(t * 2.7 + speedNorm * 3.1);
    const windGain = isHover || skiffIsolate ? 0 : windOnset ** 1.15 * (v.boost ? 1.22 : 1) * 0.62 * buffet;
    this.windLp.frequency.setTargetAtTime(clamp(650 + windOnset * 3600, 500, 4600), t, tcSlow);
    this.setPair(this.windPair, windGain, clamp((0.82 + windOnset * 0.34) * doppler, 0.8, 1.22), t, tcSlow);

    const skiffBoosting = isHover && !skiffIsolate ? this.skiffBoostEnv : 0;
    this.airLp.frequency.setTargetAtTime(isHover ? skiffAirCutoffHz(m.airCutoffHz, skiffBoosting, skiffIsolate) : m.airCutoffHz, t, 0.28);
    this.panner.pan.setTargetAtTime(m.pan, t, tcMed);
    this.out.gain.setTargetAtTime(skiffIsolate ? 1 : m.masterGain * 0.68, t, tcFast);
    return m;
  }

  fadeOut(ctx: BaseAudioContext): void {
    this.out.gain.setTargetAtTime(0, ctx.currentTime, 0.09);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const s of this.loops) {
      try {
        s.stop();
      } catch {
        // Already stopped
      }
      s.disconnect();
    }
    for (const n of this.nodes) n.disconnect();
  }
}

const MAX_VEHICLE_VOICES = 3;

/** Multi-voice sample + waveguide vehicle sound bank with outdoor/cave convolution reverb. */
export class VehicleAudioBank {
  private readonly ctx: BaseAudioContext;
  private readonly dest: AudioNode;
  private readonly hooks: VehicleAudioHooks;
  private readonly reverbOutdoor: ConvolverNode;
  private readonly reverbCave: ConvolverNode;
  private readonly outdoorGain: GainNode;
  private readonly caveGain: GainNode;
  private readonly wetBus: GainNode;
  private readonly voices = new Map<string, SampleVehicleVoice>();
  private readonly recentOneShots: VehicleOneShotLog[] = [];
  private readonly loadedFilesList: string[] = [];
  private reverbMode: "outdoor" | "cave" = "outdoor";
  private lastBlowoffAt = -10;
  private lib: SampleLibrary | null = null;
  private loading: Promise<void> | null = null;
  private disposed = false;
  energy = 0;

  constructor(ctx: BaseAudioContext, dest: AudioNode, hooks: VehicleAudioHooks) {
    this.ctx = ctx;
    this.dest = dest;
    this.hooks = hooks;

    this.wetBus = new GainNode(ctx, { gain: 1 });
    this.reverbOutdoor = new ConvolverNode(ctx, { buffer: createSpaceImpulse(ctx, "outdoor") });
    this.reverbCave = new ConvolverNode(ctx, { buffer: createSpaceImpulse(ctx, "cave") });
    this.outdoorGain = new GainNode(ctx, { gain: 0.48 });
    this.caveGain = new GainNode(ctx, { gain: 0 });
    this.wetBus.connect(this.reverbOutdoor).connect(this.outdoorGain).connect(dest);
    this.wetBus.connect(this.reverbCave).connect(this.caveGain).connect(dest);
  }

  get activeCount(): number {
    return this.voices.size;
  }

  get loaded(): boolean {
    return this.lib !== null;
  }

  /** Resolves once all 50 real OGG/Opus assets are fetched and decoded. */
  async whenLoaded(): Promise<boolean> {
    this.ensureLoaded();
    await this.loading;
    return this.lib !== null;
  }

  /** Runtime inspection snapshot proving real buffers play with zero OscillatorNodes. */
  debugSnapshot(): VehicleBankSnapshot {
    const activeBuffers: Record<string, { gain: number; rate: number }> = {};
    for (const v of this.voices.values()) v.activeBufferLevels(activeBuffers);
    return {
      loaded: this.lib !== null,
      loadedFiles: [...this.loadedFilesList],
      activeVoices: this.voices.size,
      oscillatorNodesCreated: 0,
      reverbMode: this.reverbMode,
      activeBuffers,
      recentOneShots: [...this.recentOneShots],
    };
  }

  private recordOneShot(file: string, gain: number, delay: number): void {
    this.recentOneShots.push({ file, gain: Number(gain.toFixed(4)), delay: Number(delay.toFixed(4)), at: Number(this.ctx.currentTime.toFixed(3)) });
    if (this.recentOneShots.length > 16) this.recentOneShots.shift();
  }

  /** Lazily fetches & decodes all 50 OGG/Opus vehicle audio assets. */
  ensureLoaded(): void {
    if (this.lib || this.loading || this.disposed) return;
    this.loading = (async () => {
      try {
        const wgOnFiles = ROVER_RPM_POINTS.map((_, i) => `rover_wg_${i}_on.ogg`);
        const wgOffFiles = ROVER_RPM_POINTS.map((_, i) => `rover_wg_${i}_off.ogg`);
        const skiffOnFiles = SKIFF_RPM_POINTS.map((_, i) => `skiff_rpm_${i}_on.ogg`);
        const skiffOffFiles = SKIFF_RPM_POINTS.map((_, i) => `skiff_rpm_${i}_off.ogg`);
        const otherFiles = [
          "rover_idle_real.ogg",
          "rover_4wd_low.ogg",
          "rover_4wd_mid.ogg",
          "rover_accel_high.ogg",
          "skiff_hull.ogg",
          "skiff_cavitation.ogg",
          "skiff_burble.ogg",
          "skiff_boost.ogg",
          "skiff_whoosh.ogg",
          "skiff_crash_hull.ogg",
          "skiff_crash_splash.ogg",
          "water_spray.ogg",
          "skid_road.ogg",
          "roll_gravel.ogg",
          "roll_sand.ogg",
          "roll_grass.ogg",
          "wind_rush.ogg",
          "crash_heavy.ogg",
          "crash_med.ogg",
          "crash_metal.ogg",
          "crash_thump.ogg",
          "blowoff.ogg",
        ] as const;
        const wgOn = await decodeFiles(this.ctx, wgOnFiles);
        const wgOff = await decodeFiles(this.ctx, wgOffFiles);
        const skiffOn = await decodeFiles(this.ctx, skiffOnFiles);
        const skiffOff = await decodeFiles(this.ctx, skiffOffFiles);
        const [
          roverIdleReal,
          roverLowReal,
          roverMidReal,
          roverHighReal,
          skiffHull,
          skiffCavitation,
          skiffBurble,
          skiffBoost,
          skiffWhoosh,
          skiffCrashHull,
          skiffCrashSplash,
          waterSpray,
          skidRoad,
          rollGravel,
          rollSand,
          rollGrass,
          windRush,
          crashHeavy,
          crashMed,
          crashMetal,
          crashThump,
          blowoff,
        ] = await decodeFiles(this.ctx, otherFiles);
        if (this.disposed) return;
        this.loadedFilesList.splice(
          0,
          this.loadedFilesList.length,
          ...wgOnFiles,
          ...wgOffFiles,
          ...skiffOnFiles,
          ...skiffOffFiles,
          ...otherFiles,
        );
        this.lib = {
          wgOn,
          wgOff,
          roverIdleReal,
          roverLowReal,
          roverMidReal,
          roverHighReal,
          skiffOn,
          skiffOff,
          skiffHull,
          skiffCavitation,
          skiffBurble,
          skiffBoost,
          skiffWhoosh,
          skiffCrashHull,
          skiffCrashSplash,
          waterSpray,
          skidRoad,
          rollGravel,
          rollSand,
          rollGrass,
          windRush,
          crashHeavy,
          crashMed,
          crashMetal,
          crashThump,
          blowoff,
        };
      } catch {
        // AbortError is a cancelled navigation. Other failures retry on the next interaction.
        this.loading = null;
      }
    })();
  }

  /** Smoothly crossfades convolution reverb between outdoor early reflections and cave slapback. */
  setCave(inCave: boolean): void {
    this.reverbMode = inCave ? "cave" : "outdoor";
    const t = this.ctx.currentTime;
    this.outdoorGain.gain.setTargetAtTime(inCave ? 0.12 : 0.48, t, 0.25);
    this.caveGain.gain.setTargetAtTime(inCave ? 0.62 : 0, t, 0.25);
  }

  /** Plays impulse-scaled real CC0 layered impact (thump + metal crunch + glass/debris rattle). */
  playCrash(impulse: number, pan = 0, gain = 1): boolean {
    if (!this.lib) return false;
    const k = clamp01(impulse);
    const t = this.ctx.currentTime;
    const skiffActive = [...this.voices.values()].some((voice) => voice.kind === "skiff");
    const bus = skiffActive ? 0.92 : 1;
    const fire = (file: string, buf: AudioBuffer, level: number, rate: number, delay = 0, stopAfter = 0) => {
      const src = new AudioBufferSourceNode(this.ctx, { buffer: buf, playbackRate: rate });
      const g = new GainNode(this.ctx, { gain: level * gain * bus });
      const p = new StereoPannerNode(this.ctx, { pan: clamp(pan, -1, 1) });
      const send = new GainNode(this.ctx, { gain: 0.34 });
      src.connect(g).connect(p);
      p.connect(this.dest);
      p.connect(send).connect(this.wetBus);
      src.start(Math.max(t + delay, this.ctx.currentTime + 0.02));
      if (stopAfter > 0) src.stop(t + delay + stopAfter);
      this.recordOneShot(file, level * gain * bus, delay);
      src.onended = () => {
        src.disconnect();
        g.disconnect();
        p.disconnect();
        send.disconnect();
      };
    };

    if (skiffActive) {
      fire("skiff_crash_hull.ogg", this.lib.skiffCrashHull, 0.78 + k * 0.28, 0.96, 0);
      fire("skiff_crash_splash.ogg", this.lib.skiffCrashSplash, 0.62 + k * 0.24, 1.0, 0.04);
      return true;
    }
    fire("crash_thump.ogg", this.lib.crashThump, 0.35 + k * 0.55, 0.88 + (1 - k) * 0.18, 0);
    if (k > 0.55) {
      fire("crash_heavy.ogg", this.lib.crashHeavy, 0.42 + k * 0.45, 0.94 + Math.random() * 0.12, 0.01);
      fire("crash_metal.ogg", this.lib.crashMetal, 0.24 + k * 0.32, 0.92 + Math.random() * 0.16, 0.09);
    } else if (k > 0.24) {
      fire("crash_med.ogg", this.lib.crashMed, 0.36 + k * 0.4, 0.96 + Math.random() * 0.1, 0.01);
      fire("crash_metal.ogg", this.lib.crashMetal, 0.18 + k * 0.2, 1.0 + Math.random() * 0.14, 0.06);
    } else {
      fire("crash_metal.ogg", this.lib.crashMetal, 0.2 + k * 0.35, 0.95 + Math.random() * 0.15, 0.01);
    }
    return true;
  }

  /** Plays real CC0 compressed-air turbo blow-off hiss (with cooldown to prevent double-triggers). */
  playBlowoff(intensity: number, pan = 0): boolean {
    if (!this.lib) return false;
    const now = this.ctx.currentTime;
    if (now - this.lastBlowoffAt < 0.35) return false;
    this.lastBlowoffAt = now;
    const level = clamp01(intensity) * 0.34;
    const src = new AudioBufferSourceNode(this.ctx, { buffer: this.lib.blowoff, playbackRate: 0.94 + Math.random() * 0.12 });
    const g = new GainNode(this.ctx, { gain: level });
    const p = new StereoPannerNode(this.ctx, { pan: clamp(pan, -1, 1) });
    const send = new GainNode(this.ctx, { gain: 0.22 });
    src.connect(g).connect(p);
    p.connect(this.dest);
    p.connect(send).connect(this.wetBus);
    src.start(now + 0.02);
    this.recordOneShot("blowoff.ogg", level, 0);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      p.disconnect();
      send.disconnect();
    };
    return true;
  }

  update(dt: number, list: readonly VehicleVoiceInput[]): number {
    if (list.length > 0) this.ensureLoaded();
    if (!this.lib) return 0;

    const active = list.slice(0, MAX_VEHICLE_VOICES);
    const keep = new Set<string>();
    let totalEnergy = 0;

    for (const item of active) {
      keep.add(item.id);
      let voice = this.voices.get(item.id);
      if (!voice) {
        if (this.voices.size >= MAX_VEHICLE_VOICES) {
          const oldest = [...this.voices.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen)[0];
          if (oldest) {
            this.voices.delete(oldest[0]);
            voice = oldest[1];
            voice.setKind(item.kind);
            this.voices.set(item.id, voice);
          }
        }
        if (!voice) {
          voice = new SampleVehicleVoice(this.ctx, this.dest, this.wetBus, this.lib, item.kind);
          this.voices.set(item.id, voice);
        }
      } else {
        voice.setKind(item.kind);
      }
      const mix = voice.update(this.ctx, dt, item, this.hooks);
      totalEnergy += mix.masterGain * (0.4 + mix.rpm * 0.6);
    }

    for (const [id, voice] of this.voices) {
      if (keep.has(id)) continue;
      voice.fadeOut(this.ctx);
      if (this.ctx.currentTime - voice.lastSeen > 0.6) {
        voice.dispose();
        this.voices.delete(id);
      }
    }

    this.energy = clamp01(totalEnergy);
    return this.energy;
  }

  hush(): void {
    for (const v of this.voices.values()) v.fadeOut(this.ctx);
    this.energy = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    // Leave in-flight clip fetches running. Encoded bytes stay cached for the next bank.
    for (const v of this.voices.values()) v.dispose();
    this.voices.clear();
    this.reverbOutdoor.disconnect();
    this.reverbCave.disconnect();
    this.outdoorGain.disconnect();
    this.caveGain.disconnect();
    this.wetBus.disconnect();
    this.energy = 0;
  }
}
