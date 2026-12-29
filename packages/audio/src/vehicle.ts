import { clamp, clamp01, damp, lerp } from "@demos/core";

/** Ground surface types that shape tyre roll and skid synthesis. */
export type SurfaceKind = "road" | "sand" | "grass" | "rock" | "water";

export type EngineTopology = "combustion" | "hover";

export interface VehicleAcousticProfile {
  readonly kind: EngineTopology;
  readonly idleRpm: number;
  readonly redlineRpm: number;
  readonly shiftUpRpm: number;
  readonly shiftDownRpm: number;
  /** Forward gear ratios in descending order (first gear highest). Empty for single-ratio hover turbines. */
  readonly gearRatios: readonly number[];
  readonly maxSpeed: number;
  readonly shiftDuration: number;
  /** Engine fundamental pitch (Hz) at idle and redline. */
  readonly baseFreq: number;
  readonly peakFreq: number;
  /** Combustion cylinders / firing pulses per 2 revolutions (or harmonic blades for hover). */
  readonly firingOrder: number;
  readonly turbo: boolean;
  readonly turboFreqSpan: readonly [number, number];
  readonly turboLevel: number;
  readonly blowoffLevel: number;
  readonly exhaustLowFreq: number;
  readonly exhaustHighFreq: number;
  readonly intakeFreq: number;
  readonly volume: number;
}

export interface VehicleAcousticTelemetry {
  readonly speed: number;
  readonly forwardSpeed: number;
  /** Driver throttle command, 0..1 (positive magnitude). */
  readonly throttle: number;
  readonly brake: number;
  readonly boost: boolean;
  /** Combined tyre slip ratio, 0 = pure grip, 0.2..1+ = scrub/skid. */
  readonly slipRatio: number;
  readonly surface: SurfaceKind;
  readonly airborne: boolean;
  /** Distance from listener in metres (0 for player's own vehicle). */
  readonly distance: number;
  /** Closing speed toward listener in m/s (positive = approaching). */
  readonly relativeSpeed: number;
  /** Stereo pan from -1 (left) to +1 (right). */
  readonly pan: number;
  /** Optional normalised RPM override (0..1) from physics simulation. */
  readonly rpmOverride?: number;
}

export interface VehicleGearboxState {
  gear: number;
  /** Normalised RPM between idle (0) and redline (1). */
  rpm: number;
  /** Smoothed engine load, 0..1. */
  load: number;
  shiftTimer: number;
  /** 1 = normal engagement, dips toward 0 during clutch cut. */
  clutchCut: number;
  /** Oscillating rev-limiter fuel cut gate (0..1). */
  revLimitCut: number;
  revPhase: number;
  /** Turbo spool pressure, 0..1. */
  turboBoost: number;
  /** One-shot event energy (0..1) set when a shift or blowoff occurs; caller reads and consumes. */
  pendingShift: number;
  pendingBlowoff: number;
  /** Previous throttle for lift-off blowoff detection. */
  prevThrottle: number;
  /** Whether the vehicle is currently in neutral/stalled wheelspin revving. */
  freeRev: boolean;
}

export interface VehicleMixParams {
  /** Equal-power crossfaded RPM band gains (0..1). */
  readonly idleBand: number;
  readonly lowBand: number;
  readonly midBand: number;
  readonly highBand: number;
  readonly redlineBand: number;
  /** Effective RPM (0..1) after clutch cut and rev limiter. */
  readonly rpm: number;
  readonly gear: number;
  readonly shifting: boolean;
  readonly revLimited: boolean;
  readonly load: number;
  readonly dopplerRatio: number;
  readonly distanceGain: number;
  readonly airCutoffHz: number;
  readonly pan: number;
  /** Engine harmonic oscillator frequencies (Hz, with Doppler applied). */
  readonly fundamentalHz: number;
  readonly firingHz: number;
  readonly harmonicGain: number;
  readonly subGain: number;
  /** Exhaust path. */
  readonly exhaustGain: number;
  readonly exhaustCutoffHz: number;
  readonly exhaustQ: number;
  /** Intake induction path. */
  readonly intakeGain: number;
  readonly intakeCutoffHz: number;
  /** Gearbox / electric / turbo whine layer. */
  readonly whineHz: number;
  readonly whineGain: number;
  readonly turboWhistleHz: number;
  readonly turboWhistleGain: number;
  /** Surface-dependent tyre roll layer. */
  readonly rollGain: number;
  readonly rollFreqHz: number;
  readonly rollQ: number;
  readonly rollHighHz: number;
  /** Slip-ratio skid/scrub layer. */
  readonly skidGain: number;
  readonly skidFreqHz: number;
  readonly skidQ: number;
  /** Aerodynamic wind rush layer. */
  readonly windGain: number;
  readonly windFreqHz: number;
  /** Final vehicle bus output gain (distance-attenuated). */
  readonly masterGain: number;
}

export const SPEED_OF_SOUND = 343;
/** Strict −1.0 dBFS linear ceiling (10^(-1/20)). */
export const TRUE_PEAK_CEILING = 0.8912509381;

interface SurfaceSpec {
  readonly rollFreq: number;
  readonly rollQ: number;
  readonly rollHigh: number;
  readonly rollGain: number;
  readonly skidFreq: number;
  readonly skidQ: number;
  readonly skidGain: number;
}

export const SURFACE_ACOUSTICS: Record<SurfaceKind, SurfaceSpec> = {
  road: { rollFreq: 260, rollQ: 0.7, rollHigh: 1200, rollGain: 0.22, skidFreq: 1850, skidQ: 3.4, skidGain: 0.42 },
  sand: { rollFreq: 420, rollQ: 0.9, rollHigh: 1800, rollGain: 0.28, skidFreq: 760, skidQ: 1.4, skidGain: 0.34 },
  grass: { rollFreq: 560, rollQ: 0.8, rollHigh: 2100, rollGain: 0.2, skidFreq: 980, skidQ: 1.3, skidGain: 0.24 },
  rock: { rollFreq: 340, rollQ: 1.1, rollHigh: 2400, rollGain: 0.3, skidFreq: 1320, skidQ: 2.0, skidGain: 0.36 },
  water: { rollFreq: 680, rollQ: 0.65, rollHigh: 3200, rollGain: 0.38, skidFreq: 1550, skidQ: 0.85, skidGain: 0.44 },
};

export function createGearboxState(): VehicleGearboxState {
  return {
    gear: 1,
    rpm: 0,
    load: 0,
    shiftTimer: 0,
    clutchCut: 1,
    revLimitCut: 1,
    revPhase: 0,
    turboBoost: 0,
    pendingShift: 0,
    pendingBlowoff: 0,
    prevThrottle: 0,
    freeRev: false,
  };
}

/** Relativistic-free classical Doppler pitch multiplier, clamped for extreme relative speeds. */
export function computeDopplerRatio(relativeClosingSpeed: number, speedOfSound = SPEED_OF_SOUND): number {
  const v = clamp(relativeClosingSpeed, -speedOfSound * 0.32, speedOfSound * 0.32);
  return clamp(speedOfSound / (speedOfSound - v), 0.65, 1.45);
}

/** Distance attenuation and exponential air-absorption lowpass cutoff. */
export function computeSpatialAttenuation(distance: number, maxReach = 140): { gain: number; cutoffHz: number } {
  if (distance <= 0.1) return { gain: 1, cutoffHz: 20000 };
  if (distance >= maxReach) return { gain: 0, cutoffHz: 450 };
  const fade = clamp01(1 - distance / maxReach);
  const gain = (fade * fade) / (1 + distance * 0.055);
  const cutoffHz = clamp(18500 * Math.exp(-distance / 58) + 480, 480, 18500);
  return { gain, cutoffHz };
}

/** Smooth equal-power gain ducking curve for background score under foreground energy (0..1+). */
export function computeDuckingFactor(foregroundEnergy: number, maxDuckDb = 8): number {
  const e = clamp01(foregroundEnergy);
  const shaped = e * e * (3 - 2 * e);
  const db = -maxDuckDb * shaped;
  return 10 ** (db / 20);
}

/** Advances the deterministic gearbox/RPM/turbo state by `dt` seconds. */
export function stepVehicleGearbox(
  profile: VehicleAcousticProfile,
  state: VehicleGearboxState,
  tel: VehicleAcousticTelemetry,
  dt: number,
): void {
  const stepDt = clamp(dt, 0, 0.1);
  if (stepDt <= 0) return;

  state.pendingShift = 0;
  state.pendingBlowoff = 0;

  const thr = clamp01(tel.throttle);
  const boostMult = tel.boost ? 1.18 : 1;
  const absFwd = Math.abs(tel.forwardSpeed);
  const gearCount = profile.gearRatios.length;

  // Detect throttle lift-off while turbo is spooled for blow-off valve hiss.
  if (profile.turbo && state.prevThrottle - thr > 0.35 && state.turboBoost > 0.35) {
    state.pendingBlowoff = Math.max(state.pendingBlowoff, clamp01(state.turboBoost));
  }
  state.prevThrottle = thr;

  if (state.shiftTimer > 0) {
    state.shiftTimer = Math.max(0, state.shiftTimer - stepDt);
    const prog = 1 - state.shiftTimer / Math.max(0.05, profile.shiftDuration);
    // Clutch cut dips smoothly then re-engages.
    state.clutchCut = prog < 0.45 ? lerp(1, 0.24, prog / 0.45) : lerp(0.24, 1, (prog - 0.45) / 0.55);
  } else {
    state.clutchCut = damp(state.clutchCut, 1, 18, stepDt);
  }

  let targetRpm = 0;
  state.freeRev = false;

  if (tel.rpmOverride !== undefined && Number.isFinite(tel.rpmOverride)) {
    targetRpm = clamp01(tel.rpmOverride);
  } else if (profile.kind === "hover" || gearCount === 0) {
    const speedNorm = clamp01(absFwd / Math.max(1, profile.maxSpeed));
    targetRpm = clamp01(speedNorm * 0.78 + thr * 0.32 * (tel.boost ? 1.12 : 1));
  } else {
    const speedNorm = clamp01(absFwd / Math.max(1, profile.maxSpeed));
    const ratio = profile.gearRatios[clamp(state.gear - 1, 0, gearCount - 1)]!;
    const topRatio = profile.gearRatios[gearCount - 1]!;
    const wheelRpm = clamp01((speedNorm * ratio) / topRatio / Math.max(1, gearCount * 0.45));

    // Free-rev when stationary, airborne, or bogged with high throttle (e.g. pushing against a wall).
    if (absFwd < 1.2 && thr > 0.08) {
      state.freeRev = true;
      targetRpm = clamp01(thr * 0.92 * boostMult);
    } else if (tel.airborne && thr > 0.1) {
      state.freeRev = true;
      targetRpm = clamp01(Math.max(wheelRpm, thr * 0.96 * boostMult));
    } else {
      const slipBoost = clamp01(tel.slipRatio) * 0.18;
      targetRpm = clamp01(wheelRpm + thr * 0.1 + slipBoost);
    }

    // Automatic gear selection with hysteresis and clutch-cut shift events.
    if (state.shiftTimer <= 0 && !tel.airborne && absFwd > 1.5) {
      const rawRpm = profile.idleRpm + targetRpm * (profile.redlineRpm - profile.idleRpm);
      if (rawRpm >= profile.shiftUpRpm && state.gear < gearCount) {
        state.gear += 1;
        state.shiftTimer = profile.shiftDuration;
        state.pendingShift = 0.7 + thr * 0.3;
        if (profile.turbo && state.turboBoost > 0.25) {
          state.pendingBlowoff = Math.max(state.pendingBlowoff, clamp01(state.turboBoost * 0.9));
        }
        // Recompute target RPM on the higher gear so it immediately dips.
        const nextRatio = profile.gearRatios[state.gear - 1]!;
        targetRpm = clamp01((targetRpm * nextRatio) / ratio);
      } else if (rawRpm <= profile.shiftDownRpm && state.gear > 1) {
        state.gear -= 1;
        state.shiftTimer = profile.shiftDuration * 0.7;
        state.pendingShift = 0.4;
      }
    } else if (absFwd < 0.8 && state.gear !== 1) {
      state.gear = 1;
    }
  }

  // Smooth engine inertia: revs climb faster under throttle than they decay on coast.
  const rate = targetRpm > state.rpm ? (state.freeRev ? 8.5 : 6.2) : 3.6;
  state.rpm = clamp01(damp(state.rpm, targetRpm, rate, stepDt));

  // Rev-limiter bounce near redline (11–14 Hz fuel cut stutter).
  if (profile.kind === "combustion" && state.rpm > 0.935 && thr > 0.4 && state.shiftTimer <= 0) {
    state.revPhase += stepDt * 13.5 * Math.PI * 2;
    state.revLimitCut = Math.sin(state.revPhase) > -0.15 ? 1 : 0.22;
  } else {
    state.revPhase = 0;
    state.revLimitCut = damp(state.revLimitCut, 1, 24, stepDt);
  }

  const targetLoad = clamp01(thr * (0.45 + 0.55 * (tel.airborne ? 0.35 : 1)) * state.clutchCut * (tel.boost ? 1.2 : 1));
  state.load = damp(state.load, targetLoad, 7.5, stepDt);

  if (profile.turbo) {
    const targetBoost = clamp01(Math.max(0, state.rpm - 0.28) * 1.15 * thr * (tel.boost ? 1.25 : 1) * state.clutchCut);
    const boostRate = targetBoost > state.turboBoost ? 3.2 : 9.0;
    state.turboBoost = damp(state.turboBoost, targetBoost, boostRate, stepDt);
  } else {
    state.turboBoost = 0;
  }
}

/** Raised-cosine equal-power band window centered at `center` with half-width `width`. */
function bandWeight(x: number, center: number, width: number): number {
  const d = Math.abs(x - center) / width;
  if (d >= 1) return 0;
  return Math.cos((d * Math.PI) / 2);
}

/** Pure function mapping profile + gearbox state + telemetry into synth parameters. */
export function computeVehicleMix(
  profile: VehicleAcousticProfile,
  state: VehicleGearboxState,
  tel: VehicleAcousticTelemetry,
): VehicleMixParams {
  const rpm = clamp01(state.rpm);
  const load = clamp01(state.load);
  const speed = Math.max(0, Number.isFinite(tel.speed) ? tel.speed : 0);
  const speedNorm = clamp01(speed / Math.max(1, profile.maxSpeed));
  const slip = clamp01((Math.max(0, tel.slipRatio) - 0.08) / 0.85);
  const surf = SURFACE_ACOUSTICS[tel.surface];

  const dopplerRatio = computeDopplerRatio(tel.relativeSpeed);
  const { gain: distanceGain, cutoffHz: airCutoffHz } = computeSpatialAttenuation(Math.max(0, tel.distance));
  const pan = clamp(tel.pan, -1, 1);

  // Overlapping equal-power crossfaded RPM bands across 0..1.
  const idleBand = bandWeight(rpm, 0.0, 0.34);
  const lowBand = bandWeight(rpm, 0.28, 0.34);
  const midBand = bandWeight(rpm, 0.56, 0.34);
  const highBand = bandWeight(rpm, 0.82, 0.32);
  const redlineBand = clamp01((rpm - 0.78) / 0.22);

  const cut = state.clutchCut * state.revLimitCut;
  const rawFund = lerp(profile.baseFreq, profile.peakFreq, rpm);
  const fundamentalHz = rawFund * dopplerRatio;
  const firingHz = fundamentalHz * (profile.kind === "combustion" ? profile.firingOrder * 0.5 : profile.firingOrder);

  const boostExtra = tel.boost ? 0.14 : 0;
  const harmonicGain = clamp01((0.18 + rpm * 0.34 + load * 0.22 + boostExtra) * cut);
  const subGain = clamp01((0.28 + idleBand * 0.2 + load * 0.18 - redlineBand * 0.1) * cut);

  const exhaustGain = clamp01((0.24 + rpm * 0.36 + load * 0.3 + boostExtra) * cut);
  const exhaustCutoffHz = clamp(
    Math.min(airCutoffHz, lerp(profile.exhaustLowFreq, profile.exhaustHighFreq, rpm * 0.72 + load * 0.28) * (tel.boost ? 1.25 : 1)),
    120,
    16000,
  );
  const exhaustQ = profile.kind === "combustion" ? lerp(1.6, 2.8, load) : lerp(1.1, 2.2, rpm);

  const intakeGain = clamp01((0.06 + load * 0.32 + rpm * 0.18) * state.clutchCut);
  const intakeCutoffHz = clamp(Math.min(airCutoffHz, profile.intakeFreq * lerp(0.7, 2.0, rpm * 0.6 + load * 0.4)), 240, 14000);

  const whineHz = lerp(profile.turboFreqSpan[0], profile.turboFreqSpan[1], rpm * 0.8 + (tel.boost ? 0.2 : 0)) * dopplerRatio;
  const whineGain = clamp01((profile.kind === "hover" ? 0.12 + rpm * 0.26 : 0.015 + rpm * 0.055) + (tel.boost ? 0.09 : 0));

  const turboWhistleHz = lerp(1800, 4600, state.turboBoost * 0.85 + (tel.boost ? 0.15 : 0)) * dopplerRatio;
  const turboWhistleGain = profile.turbo ? clamp01(state.turboBoost * profile.turboLevel + (tel.boost ? 0.06 : 0)) : 0;

  // Tyre roll scales with speed on the ground; fades out cleanly when airborne.
  const groundContact = tel.airborne ? 0 : 1;
  const rollGain = clamp01(speedNorm ** 0.75 * surf.rollGain * groundContact * (profile.kind === "hover" ? 0.5 : 1));
  const rollFreqHz = clamp(Math.min(airCutoffHz, surf.rollFreq * lerp(0.65, 1.9, speedNorm)), 80, 12000);
  const rollHighHz = clamp(Math.min(airCutoffHz, surf.rollHigh * lerp(0.75, 1.45, speedNorm)), 200, 14000);

  // Skid / scrub only sounds when grounded and slipping at speed.
  const skidScale = groundContact * clamp01(speed / 4.5);
  const skidGain = clamp01(slip ** 0.85 * surf.skidGain * skidScale * (profile.kind === "hover" ? 0.45 : 1));
  const skidFreqHz = clamp(Math.min(airCutoffHz, surf.skidFreq * lerp(0.86, 1.18, slip) * dopplerRatio), 250, 12000);

  // Aerodynamic wind rush grows quadratically with speed.
  const windGain = clamp01(speedNorm ** 1.35 * (tel.boost ? 1.25 : 1) * 0.34);
  const windFreqHz = clamp(Math.min(airCutoffHz, lerp(280, 3400, speedNorm)), 180, 14000);

  const masterGain = clamp01(profile.volume * distanceGain * (0.62 + rpm * 0.24 + load * 0.14));

  return {
    idleBand,
    lowBand,
    midBand,
    highBand,
    redlineBand,
    rpm,
    gear: state.gear,
    shifting: state.shiftTimer > 0,
    revLimited: state.revLimitCut < 0.9,
    load,
    dopplerRatio,
    distanceGain,
    airCutoffHz,
    pan,
    fundamentalHz,
    firingHz,
    harmonicGain,
    subGain,
    exhaustGain,
    exhaustCutoffHz,
    exhaustQ,
    intakeGain,
    intakeCutoffHz,
    whineHz,
    whineGain,
    turboWhistleHz,
    turboWhistleGain,
    rollGain,
    rollFreqHz,
    rollQ: surf.rollQ,
    rollHighHz,
    skidGain,
    skidFreqHz,
    skidQ: surf.skidQ,
    windGain,
    windFreqHz,
    masterGain,
  };
}

/**
 * Generates a strictly seamless loop buffer using an equal-power tail-to-head crossfade.
 * Guarantees the boundary discontinuity is eliminated for crackle-free looping.
 */
export function synthesizeSeamlessLoopBuffer(
  sampleRate: number,
  seconds: number,
  crossfadeSeconds: number,
  generator: (sampleIndex: number, sampleRate: number) => number,
): Float32Array {
  const n = Math.max(64, Math.floor(seconds * sampleRate));
  const x = clamp(Math.floor(crossfadeSeconds * sampleRate), 8, Math.floor(n / 2));
  const raw = new Float32Array(n + x);
  for (let i = 0; i < raw.length; i++) raw[i] = generator(i, sampleRate);
  const out = new Float32Array(n);
  out.set(raw.subarray(0, n));
  for (let i = 0; i < x; i++) {
    const k = i / x;
    out[i] = raw[i]! * Math.sqrt(k) + raw[n + i]! * Math.sqrt(1 - k);
  }
  return out;
}

/**
 * ITU-R BS.1770 K-weighted integrated loudness estimate (LUFS) and 4× linear-oversampled
 * approximate true-peak (dBTP) for mono or interleaved/channel-array PCM buffers.
 */
export function measureLoudness(channels: readonly Float32Array[], sampleRate: number): {
  lufs: number;
  truePeakDb: number;
  samplePeakDb: number;
  rmsDb: number;
  hasNaN: boolean;
  clipped: boolean;
} {
  if (channels.length === 0 || channels[0]!.length === 0) {
    return { lufs: -Infinity, truePeakDb: -Infinity, samplePeakDb: -Infinity, rmsDb: -Infinity, hasNaN: false, clipped: false };
  }
  const len = channels[0]!.length;
  let hasNaN = false;
  let samplePeak = 0;
  let truePeak = 0;
  let sumSq = 0;
  let count = 0;

  // Compute BS.1770 pre-filter (high-shelf) + RLB (high-pass) biquad coefficients for given sampleRate.
  const kFilter = (data: Float32Array): Float32Array => {
    const out = new Float32Array(data.length);
    // Stage 1: high-shelf (~+4 dB above 1.68 kHz)
    const f0 = 1681.974450955533;
    const G = 3.999843853973347;
    const Q1 = 0.7071752369554196;
    const K1 = Math.tan((Math.PI * f0) / sampleRate);
    const Vh = 10 ** (G / 20);
    const Vb = Vh ** 0.4996667741545416;
    const a0_1 = 1 + K1 / Q1 + K1 * K1;
    const b0_1 = (Vh + (Vb * K1) / Q1 + K1 * K1) / a0_1;
    const b1_1 = (2 * (K1 * K1 - Vh)) / a0_1;
    const b2_1 = (Vh - (Vb * K1) / Q1 + K1 * K1) / a0_1;
    const a1_1 = (2 * (K1 * K1 - 1)) / a0_1;
    const a2_1 = (1 - K1 / Q1 + K1 * K1) / a0_1;

    // Stage 2: RLB high-pass (~38 Hz)
    const f2 = 38.13547087602444;
    const Q2 = 0.5003270373238773;
    const K2 = Math.tan((Math.PI * f2) / sampleRate);
    const a0_2 = 1 + K2 / Q2 + K2 * K2;
    const b0_2 = 1 / a0_2;
    const b1_2 = -2 / a0_2;
    const b2_2 = 1 / a0_2;
    const a1_2 = (2 * (K2 * K2 - 1)) / a0_2;
    const a2_2 = (1 - K2 / Q2 + K2 * K2) / a0_2;

    let x1_1 = 0;
    let x2_1 = 0;
    let y1_1 = 0;
    let y2_1 = 0;
    let x1_2 = 0;
    let x2_2 = 0;
    let y1_2 = 0;
    let y2_2 = 0;
    for (let i = 0; i < data.length; i++) {
      const x = data[i]!;
      const y1 = b0_1 * x + b1_1 * x1_1 + b2_1 * x2_1 - a1_1 * y1_1 - a2_1 * y2_1;
      x2_1 = x1_1;
      x1_1 = x;
      y2_1 = y1_1;
      y1_1 = y1;
      const y2 = b0_2 * y1 + b1_2 * x1_2 + b2_2 * x2_2 - a1_2 * y1_2 - a2_2 * y2_2;
      x2_2 = x1_2;
      x1_2 = y1;
      y2_2 = y1_2;
      y1_2 = y2;
      out[i] = y2;
    }
    return out;
  };

  const kCh = channels.map(kFilter);

  for (const ch of channels) {
    for (let i = 0; i < len; i++) {
      const s = ch[i]!;
      if (!Number.isFinite(s)) {
        hasNaN = true;
        continue;
      }
      const a = Math.abs(s);
      if (a > samplePeak) samplePeak = a;
      if (a > truePeak) truePeak = a;
      sumSq += s * s;
      count++;
      // 4-point cubic Catmull-Rom inter-sample true-peak estimate (4x oversampled)
      if (i >= 1 && i < len - 2) {
        const s0 = ch[i - 1]!;
        const s1 = s;
        const s2 = ch[i + 1]!;
        const s3 = ch[i + 2]!;
        for (const t of [0.25, 0.5, 0.75]) {
          const t2 = t * t;
          const t3 = t2 * t;
          const v = 0.5 * (2 * s1 + (-s0 + s2) * t + (2 * s0 - 5 * s1 + 4 * s2 - s3) * t2 + (-s0 + 3 * s1 - 3 * s2 + s3) * t3);
          const av = Math.abs(v);
          if (av > truePeak) truePeak = av;
        }
      }
    }
  }

  // 400 ms gating blocks with 75% overlap (100 ms step), per BS.1770-4
  const blockLen = Math.max(1, Math.floor(0.4 * sampleRate));
  const stepLen = Math.max(1, Math.floor(0.1 * sampleRate));
  const blockEnergies: number[] = [];
  for (let start = 0; start + blockLen <= len; start += stepLen) {
    let e = 0;
    for (const ch of kCh) {
      let cs = 0;
      for (let i = start; i < start + blockLen; i++) cs += ch[i]! * ch[i]!;
      e += cs / blockLen;
    }
    blockEnergies.push(e);
  }
  if (blockEnergies.length === 0) {
    let e = 0;
    for (const ch of kCh) {
      let cs = 0;
      for (let i = 0; i < len; i++) cs += ch[i]! * ch[i]!;
      e += cs / len;
    }
    blockEnergies.push(e);
  }

  const absThresh = 10 ** ((-70 + 0.691) / 10);
  const aboveAbs = blockEnergies.filter((e) => e > absThresh);
  let lufs = -Infinity;
  if (aboveAbs.length > 0) {
    const absMean = aboveAbs.reduce((a, b) => a + b, 0) / aboveAbs.length;
    const relThresh = absMean * 10 ** (-10 / 10);
    const aboveRel = aboveAbs.filter((e) => e > relThresh);
    const finalPool = aboveRel.length > 0 ? aboveRel : aboveAbs;
    const finalMean = finalPool.reduce((a, b) => a + b, 0) / finalPool.length;
    lufs = -0.691 + 10 * Math.log10(Math.max(finalMean, 1e-12));
  }

  const toDb = (lin: number) => (lin <= 1e-12 ? -Infinity : 20 * Math.log10(lin));
  return {
    lufs,
    truePeakDb: toDb(truePeak),
    samplePeakDb: toDb(samplePeak),
    rmsDb: count > 0 ? toDb(Math.sqrt(sumSq / count)) : -Infinity,
    hasNaN,
    clipped: samplePeak > 1.0,
  };
}
