import {
  TRUE_PEAK_CEILING,
  computeVehicleMix,
  createGearboxState,
  stepVehicleGearbox,
  synthesizeSeamlessLoopBuffer,
  type SurfaceKind,
  type VehicleAcousticProfile,
  type VehicleAcousticTelemetry,
  type VehicleGearboxState,
  type VehicleMixParams,
} from "@demos/audio";
import { SeededRng, clamp, clamp01 } from "@demos/core";
import { VEHICLES, type VehicleKind } from "../content/vehicles.ts";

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
export function makeWarmDriveCurve(drive = 1.65, size = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(size * 4));
  for (let i = 0; i < size; i++) {
    const x = (i * 2) / (size - 1) - 1;
    const asym = x + 0.08 * x * x;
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

interface SharedNoiseBuffers {
  readonly roll: AudioBuffer;
  readonly skid: AudioBuffer;
  readonly wind: AudioBuffer;
}

function createSharedNoise(ctx: BaseAudioContext): SharedNoiseBuffers {
  const sr = ctx.sampleRate;
  const rng = new SeededRng(42071);

  // Pink-weighted seamless buffer for tyre roll & textured chassis rumble.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  const rollData = synthesizeSeamlessLoopBuffer(sr, 3.5, 0.4, () => {
    const white = rng.next() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    return clamp((b0 + b1 + b2 + white * 0.14) * 2.2, -0.95, 0.95);
  });

  // Slightly gritty white/band-weighted noise for tyre squeal / gravel scrub.
  let prev = 0;
  const skidData = synthesizeSeamlessLoopBuffer(sr, 2.8, 0.35, (i) => {
    const white = rng.next() * 2 - 1;
    const flutter = 0.85 + 0.15 * Math.sin((i / sr) * Math.PI * 2 * 11);
    const s = (white * 0.7 + prev * 0.3) * flutter;
    prev = white;
    return clamp(s, -0.95, 0.95);
  });

  // Smooth filtered wind texture for aerodynamic rush.
  let w0 = 0;
  let w1 = 0;
  const windData = synthesizeSeamlessLoopBuffer(sr, 4.0, 0.5, () => {
    const white = rng.next() * 2 - 1;
    w0 = 0.96 * w0 + white * 0.04;
    w1 = 0.85 * w1 + (white - w0) * 0.15;
    return clamp((w0 * 2.8 + w1 * 1.4) * 1.2, -0.95, 0.95);
  });

  const make = (data: Float32Array) => {
    const buf = ctx.createBuffer(1, data.length, sr);
    buf.getChannelData(0).set(data);
    return buf;
  };
  return { roll: make(rollData), skid: make(skidData), wind: make(windData) };
}

class VehicleVoice {
  kind: VehicleKind;
  lastSeen = 0;
  private profile: VehicleAcousticProfile;
  private readonly state: VehicleGearboxState = createGearboxState();
  private readonly sources: (OscillatorNode | AudioBufferSourceNode)[] = [];
  private readonly sub: OscillatorNode;
  private readonly fund: OscillatorNode;
  private readonly harm2: OscillatorNode;
  private readonly harm3: OscillatorNode;
  private readonly subGain: GainNode;
  private readonly fundGain: GainNode;
  private readonly harm2Gain: GainNode;
  private readonly harm3Gain: GainNode;
  private readonly exhaustDrive: WaveShaperNode;
  private readonly exhaustLp: BiquadFilterNode;
  private readonly exhaustBody: BiquadFilterNode;
  private readonly exhaustGain: GainNode;
  private readonly intakeBp: BiquadFilterNode;
  private readonly intakeGain: GainNode;
  private readonly whine: OscillatorNode;
  private readonly whineGain: GainNode;
  private readonly turbo: OscillatorNode;
  private readonly turboGain: GainNode;
  private readonly rollBp: BiquadFilterNode;
  private readonly rollLp: BiquadFilterNode;
  private readonly rollGain: GainNode;
  private readonly skidBp: BiquadFilterNode;
  private readonly skidGain: GainNode;
  private readonly windBp: BiquadFilterNode;
  private readonly windGain: GainNode;
  private readonly airLp: BiquadFilterNode;
  private readonly panner: StereoPannerNode;
  private readonly out: GainNode;
  private disposed = false;

  constructor(ctx: BaseAudioContext, dest: AudioNode, noise: SharedNoiseBuffers, kind: VehicleKind) {
    this.kind = kind;
    this.profile = buildAcousticProfile(kind);

    this.out = new GainNode(ctx, { gain: 0 });
    this.panner = new StereoPannerNode(ctx, { pan: 0 });
    this.airLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 18000, Q: 0.4 });
    this.airLp.connect(this.panner).connect(this.out).connect(dest);

    // Exhaust path: 4 crossfaded harmonic oscillators -> warm saturation -> lowpass + body resonance.
    this.sub = new OscillatorNode(ctx, { type: "sine", frequency: 30 });
    this.fund = new OscillatorNode(ctx, { type: kind === "rover" ? "sawtooth" : "triangle", frequency: 60 });
    this.harm2 = new OscillatorNode(ctx, { type: "triangle", frequency: 120 });
    this.harm3 = new OscillatorNode(ctx, { type: "sawtooth", frequency: 180 });

    this.subGain = new GainNode(ctx, { gain: 0 });
    this.fundGain = new GainNode(ctx, { gain: 0 });
    this.harm2Gain = new GainNode(ctx, { gain: 0 });
    this.harm3Gain = new GainNode(ctx, { gain: 0 });

    this.exhaustDrive = new WaveShaperNode(ctx, { curve: makeWarmDriveCurve(kind === "rover" ? 1.85 : 1.15), oversample: "2x" });
    this.exhaustLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 320, Q: 1.6 });
    this.exhaustBody = new BiquadFilterNode(ctx, { type: "peaking", frequency: 145, Q: 1.2, gain: 4.5 });
    this.exhaustGain = new GainNode(ctx, { gain: 0 });

    this.sub.connect(this.subGain).connect(this.exhaustDrive);
    this.fund.connect(this.fundGain).connect(this.exhaustDrive);
    this.harm2.connect(this.harm2Gain).connect(this.exhaustDrive);
    this.harm3.connect(this.harm3Gain).connect(this.exhaustDrive);
    this.exhaustDrive.connect(this.exhaustLp).connect(this.exhaustBody).connect(this.exhaustGain).connect(this.airLp);

    // Intake induction roar (filtered noise opened by load & throttle).
    const intakeSrc = new AudioBufferSourceNode(ctx, { buffer: noise.roll, loop: true });
    this.intakeBp = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 520, Q: 1.4 });
    this.intakeGain = new GainNode(ctx, { gain: 0 });
    intakeSrc.connect(this.intakeBp).connect(this.intakeGain).connect(this.airLp);

    // Gearbox / hover turbine whine + turbo spool whistle.
    this.whine = new OscillatorNode(ctx, { type: kind === "skiff" ? "sine" : "triangle", frequency: 480 });
    this.whineGain = new GainNode(ctx, { gain: 0 });
    this.whine.connect(this.whineGain).connect(this.airLp);

    this.turbo = new OscillatorNode(ctx, { type: "sine", frequency: 2200 });
    this.turboGain = new GainNode(ctx, { gain: 0 });
    this.turbo.connect(this.turboGain).connect(this.airLp);

    // Surface-dependent tyre roll.
    const rollSrc = new AudioBufferSourceNode(ctx, { buffer: noise.roll, loop: true });
    this.rollBp = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 320, Q: 0.8 });
    this.rollLp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1400, Q: 0.5 });
    this.rollGain = new GainNode(ctx, { gain: 0 });
    rollSrc.connect(this.rollBp).connect(this.rollLp).connect(this.rollGain).connect(this.airLp);

    // Slip-ratio skid / scrub.
    const skidSrc = new AudioBufferSourceNode(ctx, { buffer: noise.skid, loop: true });
    this.skidBp = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 1600, Q: 2.8 });
    this.skidGain = new GainNode(ctx, { gain: 0 });
    skidSrc.connect(this.skidBp).connect(this.skidGain).connect(this.airLp);

    // Aerodynamic wind rush.
    const windSrc = new AudioBufferSourceNode(ctx, { buffer: noise.wind, loop: true });
    this.windBp = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 700, Q: 0.55 });
    this.windGain = new GainNode(ctx, { gain: 0 });
    windSrc.connect(this.windBp).connect(this.windGain).connect(this.airLp);

    this.sources.push(this.sub, this.fund, this.harm2, this.harm3, this.whine, this.turbo, intakeSrc, rollSrc, skidSrc, windSrc);
    const now = ctx.currentTime;
    for (const s of this.sources) s.start(now);
  }

  setKind(kind: VehicleKind): void {
    if (this.kind === kind) return;
    this.kind = kind;
    this.profile = buildAcousticProfile(kind);
    this.fund.type = kind === "rover" ? "sawtooth" : "triangle";
    this.whine.type = kind === "skiff" ? "sine" : "triangle";
    this.exhaustDrive.curve = makeWarmDriveCurve(kind === "rover" ? 1.85 : 1.15);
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

    // Smooth setTargetAtTime updates eliminate zipper noise across RPM sweeps & shifts.
    const tcFast = 0.025;
    const tcMed = 0.05;
    const tcSlow = 0.085;

    this.sub.frequency.setTargetAtTime(Math.max(18, m.fundamentalHz * 0.5), t, tcFast);
    this.fund.frequency.setTargetAtTime(Math.max(24, m.fundamentalHz), t, tcFast);
    this.harm2.frequency.setTargetAtTime(Math.max(48, m.firingHz), t, tcFast);
    this.harm3.frequency.setTargetAtTime(Math.max(72, m.fundamentalHz * (this.profile.kind === "combustion" ? 3.01 : 2.5)), t, tcFast);

    // Equal-power RPM-banded harmonic crossfade.
    this.subGain.gain.setTargetAtTime(m.subGain * (0.45 + m.idleBand * 0.35 + m.lowBand * 0.2), t, tcFast);
    this.fundGain.gain.setTargetAtTime(m.harmonicGain * (0.4 + m.lowBand * 0.35 + m.midBand * 0.35 + m.idleBand * 0.2), t, tcFast);
    this.harm2Gain.gain.setTargetAtTime(m.harmonicGain * (0.14 + m.midBand * 0.32 + m.highBand * 0.28), t, tcFast);
    this.harm3Gain.gain.setTargetAtTime(m.harmonicGain * (0.04 + m.highBand * 0.24 + m.redlineBand * 0.22), t, tcFast);

    this.exhaustLp.frequency.setTargetAtTime(m.exhaustCutoffHz, t, tcMed);
    this.exhaustLp.Q.setTargetAtTime(m.exhaustQ, t, tcMed);
    this.exhaustGain.gain.setTargetAtTime(m.exhaustGain * 0.34, t, tcFast);

    this.intakeBp.frequency.setTargetAtTime(m.intakeCutoffHz, t, tcMed);
    this.intakeGain.gain.setTargetAtTime(m.intakeGain * 0.28, t, tcFast);

    this.whine.frequency.setTargetAtTime(clamp(m.whineHz, 120, 8000), t, tcMed);
    this.whineGain.gain.setTargetAtTime(m.whineGain * 0.16, t, tcMed);

    this.turbo.frequency.setTargetAtTime(clamp(m.turboWhistleHz, 800, 9000), t, tcMed);
    this.turboGain.gain.setTargetAtTime(m.turboWhistleGain * 0.09, t, tcMed);

    this.rollBp.frequency.setTargetAtTime(m.rollFreqHz, t, tcSlow);
    this.rollBp.Q.setTargetAtTime(m.rollQ, t, tcSlow);
    this.rollLp.frequency.setTargetAtTime(m.rollHighHz, t, tcSlow);
    this.rollGain.gain.setTargetAtTime(m.rollGain * 0.42, t, tcMed);

    this.skidBp.frequency.setTargetAtTime(m.skidFreqHz, t, tcFast);
    this.skidBp.Q.setTargetAtTime(m.skidQ, t, tcMed);
    this.skidGain.gain.setTargetAtTime(m.skidGain * 0.36, t, tcFast);

    this.windBp.frequency.setTargetAtTime(m.windFreqHz, t, tcSlow);
    this.windGain.gain.setTargetAtTime(m.windGain * 0.3, t, tcSlow);

    this.airLp.frequency.setTargetAtTime(m.airCutoffHz, t, tcSlow);
    this.panner.pan.setTargetAtTime(m.pan, t, tcMed);
    this.out.gain.setTargetAtTime(m.masterGain * 0.56, t, tcFast);
    return m;
  }

  fadeOut(ctx: BaseAudioContext): void {
    this.out.gain.setTargetAtTime(0, ctx.currentTime, 0.09);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        // Already stopped
      }
      s.disconnect();
    }
    for (const n of [
      this.subGain,
      this.fundGain,
      this.harm2Gain,
      this.harm3Gain,
      this.exhaustDrive,
      this.exhaustLp,
      this.exhaustBody,
      this.exhaustGain,
      this.intakeBp,
      this.intakeGain,
      this.whineGain,
      this.turboGain,
      this.rollBp,
      this.rollLp,
      this.rollGain,
      this.skidBp,
      this.skidGain,
      this.windBp,
      this.windGain,
      this.airLp,
      this.panner,
      this.out,
    ]) {
      n.disconnect();
    }
  }
}

const MAX_VEHICLE_VOICES = 3;

/** Multi-voice WebAudio vehicle sound bank with Doppler/distance support and zero-leak disposal. */
export class VehicleAudioBank {
  private readonly ctx: BaseAudioContext;
  private readonly dest: AudioNode;
  private readonly noise: SharedNoiseBuffers;
  private readonly voices = new Map<string, VehicleVoice>();
  private readonly hooks: VehicleAudioHooks;
  energy = 0;

  constructor(ctx: BaseAudioContext, dest: AudioNode, hooks: VehicleAudioHooks) {
    this.ctx = ctx;
    this.dest = dest;
    this.hooks = hooks;
    this.noise = createSharedNoise(ctx);
  }

  get activeCount(): number {
    return this.voices.size;
  }

  update(dt: number, list: readonly VehicleVoiceInput[]): number {
    const active = list.slice(0, MAX_VEHICLE_VOICES);
    const keep = new Set<string>();
    let totalEnergy = 0;

    for (const item of active) {
      keep.add(item.id);
      let voice = this.voices.get(item.id);
      if (!voice) {
        if (this.voices.size >= MAX_VEHICLE_VOICES) {
          // Reuse the oldest idle voice to stay within the voice cap.
          const oldest = [...this.voices.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen)[0];
          if (oldest) {
            this.voices.delete(oldest[0]);
            voice = oldest[1];
            voice.setKind(item.kind);
            this.voices.set(item.id, voice);
          }
        }
        if (!voice) {
          voice = new VehicleVoice(this.ctx, this.dest, this.noise, item.kind);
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
    for (const v of this.voices.values()) v.dispose();
    this.voices.clear();
    this.energy = 0;
  }
}
