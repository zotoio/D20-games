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
  skiffIdle: AudioBuffer;
  skiffHover: AudioBuffer;
  skiffTurbine: AudioBuffer;
  skiffBoost: AudioBuffer;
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

async function fetchDecode(ctx: BaseAudioContext, file: string): Promise<AudioBuffer> {
  const res = await fetch(`${SAMPLE_BASE}${file}`);
  if (!res.ok) throw new Error(`Failed to fetch vehicle audio ${file}: ${res.status}`);
  return ctx.decodeAudioData(await res.arrayBuffer());
}

interface LoopPair {
  readonly src: AudioBufferSourceNode;
  readonly gain: GainNode;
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
  private readonly skiffIdlePair: LoopPair;
  private readonly skiffHoverPair: LoopPair;
  private readonly skiffTurbinePair: LoopPair;
  private readonly skiffBoostPair: LoopPair;
  private readonly waterPair: LoopPair;
  private readonly skidRoadPair: LoopPair;
  private readonly rollGravelPair: LoopPair;
  private readonly rollSandPair: LoopPair;
  private readonly rollGrassPair: LoopPair;
  private readonly windPair: LoopPair;
  private readonly engineLp: BiquadFilterNode;
  private readonly engineBody: BiquadFilterNode;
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

    this.windLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1400, Q: 0.55 });
    this.windLp.connect(this.airLp);

    const makeLoop = (buffer: AudioBuffer, dest: AudioNode, offset = 0): LoopPair => {
      const src = new AudioBufferSourceNode(ctx, { buffer, loop: true });
      const gain = new GainNode(ctx, { gain: 0 });
      src.connect(gain).connect(dest);
      src.start(ctx.currentTime, offset % Math.max(0.1, buffer.duration));
      this.loops.push(src);
      this.nodes.push(gain);
      return { src, gain };
    };

    // 7-point MIT waveguide combustion multi-loop bank (on-load + off-load).
    for (let i = 0; i < ROVER_RPM_POINTS.length; i++) {
      this.wgOnPairs.push(makeLoop(lib.wgOn[i]!, this.engineLp, i * 0.17));
      this.wgOffPairs.push(makeLoop(lib.wgOff[i]!, this.engineLp, i * 0.23));
    }

    // Real CC0 Rover recordings (Jeep diesel idle + Toyota Hilux 4x4 + accelerating engine).
    this.roverIdlePair = makeLoop(lib.roverIdleReal, this.engineLp, 0.1);
    this.roverLowPair = makeLoop(lib.roverLowReal, this.engineLp, 0.3);
    this.roverMidPair = makeLoop(lib.roverMidReal, this.engineLp, 0.5);
    this.roverHighPair = makeLoop(lib.roverHighReal, this.engineLp, 0.2);

    // Real CC0 Skiff / hovercraft / turbine / filtered boost surge.
    this.skiffIdlePair = makeLoop(lib.skiffIdle, this.airLp, 0.1);
    this.skiffHoverPair = makeLoop(lib.skiffHover, this.airLp, 0.4);
    this.skiffTurbinePair = makeLoop(lib.skiffTurbine, this.airLp, 0.2);
    this.skiffBoostPair = makeLoop(lib.skiffBoost, this.airLp, 0.15);

    // Real CC0 surface roll, tyre squeal, water spray, and car-window wind rush.
    this.waterPair = makeLoop(lib.waterSpray, this.airLp, 0.25);
    this.skidRoadPair = makeLoop(lib.skidRoad, this.airLp, 0.05);
    this.rollGravelPair = makeLoop(lib.rollGravel, this.airLp, 0.1);
    this.rollSandPair = makeLoop(lib.rollSand, this.airLp, 0.3);
    this.rollGrassPair = makeLoop(lib.rollGrass, this.airLp, 0.2);
    this.windPair = makeLoop(lib.windRush, this.windLp, 0.35);

    this.nodes.push(this.engineLp, this.engineBody, this.airLp, this.windLp, this.panner, this.reverbSend, this.out);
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

    if (this.kind === "rover") {
      const actualRpm = this.profile.idleRpm + m.rpm * (this.profile.redlineRpm - this.profile.idleRpm);
      const { weights, rates } = computeRpmBandWeights(actualRpm);
      const onMix = 0.28 + 0.72 * m.load;
      const offMix = 1 - m.load * 0.72;
      const engVol = (0.34 + 0.34 * m.rpm + 0.24 * m.load + (v.boost ? 0.14 : 0)) * cut;

      for (let i = 0; i < ROVER_RPM_POINTS.length; i++) {
        const w = weights[i]!;
        const r = clamp(rates[i]! * doppler, 0.72, 1.32);
        this.wgOnPairs[i]!.src.playbackRate.setTargetAtTime(r, t, tcFast);
        this.wgOffPairs[i]!.src.playbackRate.setTargetAtTime(r, t, tcFast);
        this.wgOnPairs[i]!.gain.gain.setTargetAtTime(w * onMix * engVol * 0.56, t, tcFast);
        this.wgOffPairs[i]!.gain.gain.setTargetAtTime(w * offMix * engVol * 0.44, t, tcFast);
      }

      // Layer real CC0 Diesel Jeep idle + Hilux 4x4 + accelerating engine for authentic grit & weight.
      this.roverIdlePair.src.playbackRate.setTargetAtTime(clamp((0.92 + m.rpm * 0.24) * doppler, 0.85, 1.18), t, tcFast);
      this.roverIdlePair.gain.gain.setTargetAtTime(m.idleBand * 0.46 * (0.7 + 0.3 * cut), t, tcMed);

      this.roverLowPair.src.playbackRate.setTargetAtTime(clamp((0.86 + m.rpm * 0.28) * doppler, 0.85, 1.16), t, tcFast);
      this.roverLowPair.gain.gain.setTargetAtTime((m.lowBand * 0.42 + m.idleBand * 0.12) * cut, t, tcMed);

      this.roverMidPair.src.playbackRate.setTargetAtTime(clamp((0.86 + m.rpm * 0.28) * doppler, 0.85, 1.16), t, tcFast);
      this.roverMidPair.gain.gain.setTargetAtTime((m.midBand * 0.46 + m.highBand * 0.16) * (0.5 + 0.5 * m.load) * cut, t, tcMed);

      this.roverHighPair.src.playbackRate.setTargetAtTime(clamp((0.88 + m.rpm * 0.26) * doppler, 0.85, 1.16), t, tcFast);
      this.roverHighPair.gain.gain.setTargetAtTime((m.highBand * 0.44 + m.redlineBand * 0.32) * (0.45 + 0.55 * m.load) * cut, t, tcMed);

      this.engineLp.frequency.setTargetAtTime(clamp(1600 + m.rpm * 2600 + m.load * 1100, 900, 5600), t, tcMed);

      // Mute hover turbine loops.
      this.skiffIdlePair.gain.gain.setTargetAtTime(0, t, tcFast);
      this.skiffHoverPair.gain.gain.setTargetAtTime(0, t, tcFast);
      this.skiffTurbinePair.gain.gain.setTargetAtTime(0, t, tcFast);
      this.skiffBoostPair.gain.gain.setTargetAtTime(0, t, tcFast);
    } else {
      // Mute combustion loops.
      for (let i = 0; i < ROVER_RPM_POINTS.length; i++) {
        this.wgOnPairs[i]!.gain.gain.setTargetAtTime(0, t, tcFast);
        this.wgOffPairs[i]!.gain.gain.setTargetAtTime(0, t, tcFast);
      }
      this.roverIdlePair.gain.gain.setTargetAtTime(0, t, tcFast);
      this.roverLowPair.gain.gain.setTargetAtTime(0, t, tcFast);
      this.roverMidPair.gain.gain.setTargetAtTime(0, t, tcFast);
      this.roverHighPair.gain.gain.setTargetAtTime(0, t, tcFast);

      // Real CC0 hovercraft + turbine roar + filtered air-surge boost (strictly capped HF).
      const speedNorm = clamp01(v.speed / Math.max(1, this.profile.maxSpeed));
      const hoverMix = clamp01(0.4 + m.rpm * 0.6);
      this.skiffIdlePair.src.playbackRate.setTargetAtTime(clamp((0.92 + m.rpm * 0.2) * doppler, 0.85, 1.2), t, tcMed);
      this.skiffIdlePair.gain.gain.setTargetAtTime((1 - speedNorm * 0.55) * 0.44, t, tcMed);

      this.skiffHoverPair.src.playbackRate.setTargetAtTime(clamp((0.88 + speedNorm * 0.26) * doppler, 0.85, 1.18), t, tcMed);
      this.skiffHoverPair.gain.gain.setTargetAtTime(hoverMix * 0.52, t, tcMed);

      this.skiffTurbinePair.src.playbackRate.setTargetAtTime(clamp((0.86 + speedNorm * 0.28 + (v.boost ? 0.08 : 0)) * doppler, 0.85, 1.22), t, tcMed);
      this.skiffTurbinePair.gain.gain.setTargetAtTime((0.18 + speedNorm * 0.48 + (v.boost ? 0.16 : 0)) * (0.55 + 0.45 * m.load), t, tcMed);

      this.skiffBoostPair.src.playbackRate.setTargetAtTime(clamp((0.92 + speedNorm * 0.22) * doppler, 0.85, 1.2), t, tcFast);
      this.skiffBoostPair.gain.gain.setTargetAtTime(v.boost ? 0.52 : 0, t, 0.08);
    }

    // Surface-dependent real CC0 tyre roll, squeal, and water spray.
    const speedNorm = clamp01(v.speed / Math.max(1, this.profile.maxSpeed));
    const groundContact = v.airborne ? 0 : clamp01(v.speed / 2.2);
    const slip = clamp01((v.slipRatio - 0.12) / 0.72);
    const isSkiff = this.kind === "skiff";

    this.skidRoadPair.src.playbackRate.setTargetAtTime(clamp((0.92 + slip * 0.16) * doppler, 0.85, 1.2), t, tcFast);
    this.skidRoadPair.gain.gain.setTargetAtTime(v.surface === "road" && !isSkiff ? slip * groundContact * 0.48 : 0, t, tcFast);

    this.rollGravelPair.src.playbackRate.setTargetAtTime(clamp((0.82 + speedNorm * 0.36) * doppler, 0.8, 1.22), t, tcMed);
    const gravelOn = !isSkiff && (v.surface === "rock" || (v.surface === "road" && slip > 0.25));
    this.rollGravelPair.gain.gain.setTargetAtTime(gravelOn ? groundContact * (0.16 + speedNorm * 0.34 + slip * 0.24) : 0, t, tcMed);

    this.rollSandPair.src.playbackRate.setTargetAtTime(clamp((0.85 + speedNorm * 0.32) * doppler, 0.8, 1.22), t, tcMed);
    this.rollSandPair.gain.gain.setTargetAtTime(!isSkiff && v.surface === "sand" ? groundContact * (0.16 + speedNorm * 0.36 + slip * 0.22) : 0, t, tcMed);

    this.rollGrassPair.src.playbackRate.setTargetAtTime(clamp((0.86 + speedNorm * 0.28) * doppler, 0.82, 1.2), t, tcMed);
    this.rollGrassPair.gain.gain.setTargetAtTime(!isSkiff && v.surface === "grass" ? groundContact * (0.18 + speedNorm * 0.32 + slip * 0.16) : 0, t, tcMed);

    this.waterPair.src.playbackRate.setTargetAtTime(clamp((0.86 + speedNorm * 0.28) * doppler, 0.82, 1.2), t, tcMed);
    this.waterPair.gain.gain.setTargetAtTime(v.surface === "water" ? (0.2 + speedNorm * 0.52) * (isSkiff ? 1 : 0.7) : 0, t, tcMed);

    // Clearly audible aerodynamic wind rush rising convincingly from ~40 km/h (11 m/s) up!
    const windOnset = clamp01((v.speed - 6.5) / 24);
    const buffet = 0.88 + 0.12 * Math.sin(t * 2.7 + speedNorm * 3.1);
    const windGain = windOnset ** 1.15 * (v.boost ? 1.22 : 1) * 0.56 * buffet;
    this.windLp.frequency.setTargetAtTime(clamp(650 + windOnset * 3600, 500, 4600), t, tcSlow);
    this.windPair.src.playbackRate.setTargetAtTime(clamp((0.82 + windOnset * 0.34) * doppler, 0.8, 1.22), t, tcSlow);
    this.windPair.gain.gain.setTargetAtTime(windGain, t, tcSlow);

    this.airLp.frequency.setTargetAtTime(Math.min(m.airCutoffHz, 12000), t, tcSlow);
    this.panner.pan.setTargetAtTime(m.pan, t, tcMed);
    this.out.gain.setTargetAtTime(m.masterGain * 0.68, t, tcFast);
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

  /** Lazily fetches & decodes all 33 OGG/Opus vehicle audio assets (~0.74 MB). */
  ensureLoaded(): void {
    if (this.lib || this.loading || this.disposed) return;
    this.loading = (async () => {
      try {
        const wgOn = await Promise.all(ROVER_RPM_POINTS.map((_, i) => fetchDecode(this.ctx, `rover_wg_${i}_on.ogg`)));
        const wgOff = await Promise.all(ROVER_RPM_POINTS.map((_, i) => fetchDecode(this.ctx, `rover_wg_${i}_off.ogg`)));
        const [
          roverIdleReal,
          roverLowReal,
          roverMidReal,
          roverHighReal,
          skiffIdle,
          skiffHover,
          skiffTurbine,
          skiffBoost,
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
        ] = await Promise.all([
          fetchDecode(this.ctx, "rover_idle_real.ogg"),
          fetchDecode(this.ctx, "rover_4wd_low.ogg"),
          fetchDecode(this.ctx, "rover_4wd_mid.ogg"),
          fetchDecode(this.ctx, "rover_accel_high.ogg"),
          fetchDecode(this.ctx, "skiff_idle.ogg"),
          fetchDecode(this.ctx, "skiff_hover.ogg"),
          fetchDecode(this.ctx, "skiff_turbine.ogg"),
          fetchDecode(this.ctx, "skiff_boost.ogg"),
          fetchDecode(this.ctx, "water_spray.ogg"),
          fetchDecode(this.ctx, "skid_road.ogg"),
          fetchDecode(this.ctx, "roll_gravel.ogg"),
          fetchDecode(this.ctx, "roll_sand.ogg"),
          fetchDecode(this.ctx, "roll_grass.ogg"),
          fetchDecode(this.ctx, "wind_rush.ogg"),
          fetchDecode(this.ctx, "crash_heavy.ogg"),
          fetchDecode(this.ctx, "crash_med.ogg"),
          fetchDecode(this.ctx, "crash_metal.ogg"),
          fetchDecode(this.ctx, "crash_thump.ogg"),
          fetchDecode(this.ctx, "blowoff.ogg"),
        ]);
        if (this.disposed) return;
        this.lib = {
          wgOn,
          wgOff,
          roverIdleReal,
          roverLowReal,
          roverMidReal,
          roverHighReal,
          skiffIdle,
          skiffHover,
          skiffTurbine,
          skiffBoost,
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
        // Retry allowed on next interaction if offline or interrupted.
        this.loading = null;
      }
    })();
  }

  /** Smoothly crossfades convolution reverb between outdoor early reflections and cave slapback. */
  setCave(inCave: boolean): void {
    const t = this.ctx.currentTime;
    this.outdoorGain.gain.setTargetAtTime(inCave ? 0.12 : 0.48, t, 0.25);
    this.caveGain.gain.setTargetAtTime(inCave ? 0.62 : 0, t, 0.25);
  }

  /** Plays impulse-scaled real CC0 layered impact (thump + metal crunch + glass/debris rattle). */
  playCrash(impulse: number, pan = 0, gain = 1): boolean {
    if (!this.lib) return false;
    const k = clamp01(impulse);
    const t = this.ctx.currentTime;
    const fire = (buf: AudioBuffer, level: number, rate: number, delay = 0) => {
      const src = new AudioBufferSourceNode(this.ctx, { buffer: buf, playbackRate: rate });
      const g = new GainNode(this.ctx, { gain: level * gain });
      const p = new StereoPannerNode(this.ctx, { pan: clamp(pan, -1, 1) });
      const send = new GainNode(this.ctx, { gain: 0.34 });
      src.connect(g).connect(p);
      p.connect(this.dest);
      p.connect(send).connect(this.wetBus);
      src.start(t + delay);
      src.onended = () => {
        src.disconnect();
        g.disconnect();
        p.disconnect();
        send.disconnect();
      };
    };

    fire(this.lib.crashThump, 0.35 + k * 0.55, 0.88 + (1 - k) * 0.18, 0);
    if (k > 0.55) {
      fire(this.lib.crashHeavy, 0.42 + k * 0.45, 0.94 + Math.random() * 0.12, 0.01);
      fire(this.lib.crashMetal, 0.24 + k * 0.32, 0.92 + Math.random() * 0.16, 0.09);
    } else if (k > 0.24) {
      fire(this.lib.crashMed, 0.36 + k * 0.4, 0.96 + Math.random() * 0.1, 0.01);
      fire(this.lib.crashMetal, 0.18 + k * 0.2, 1.0 + Math.random() * 0.14, 0.06);
    } else {
      fire(this.lib.crashMetal, 0.2 + k * 0.35, 0.95 + Math.random() * 0.15, 0.01);
    }
    return true;
  }

  /** Plays real CC0 compressed-air turbo blow-off hiss. */
  playBlowoff(intensity: number, pan = 0): boolean {
    if (!this.lib) return false;
    const src = new AudioBufferSourceNode(this.ctx, { buffer: this.lib.blowoff, playbackRate: 0.94 + Math.random() * 0.12 });
    const g = new GainNode(this.ctx, { gain: clamp01(intensity) * 0.34 });
    const p = new StereoPannerNode(this.ctx, { pan: clamp(pan, -1, 1) });
    src.connect(g).connect(p).connect(this.dest);
    src.start(this.ctx.currentTime);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      p.disconnect();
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
