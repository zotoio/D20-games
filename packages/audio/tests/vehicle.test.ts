import { describe, expect, it } from "vitest";
import {
  SURFACE_ACOUSTICS,
  TRUE_PEAK_CEILING,
  computeDopplerRatio,
  computeDuckingFactor,
  computeSpatialAttenuation,
  computeVehicleMix,
  createGearboxState,
  measureLoudness,
  stepVehicleGearbox,
  synthesizeSeamlessLoopBuffer,
  type SurfaceKind,
  type VehicleAcousticProfile,
  type VehicleAcousticTelemetry,
} from "../src/vehicle.ts";

const ROVER_PROFILE: VehicleAcousticProfile = {
  kind: "combustion",
  idleRpm: 850,
  redlineRpm: 4600,
  shiftUpRpm: 4100,
  shiftDownRpm: 1950,
  gearRatios: [3.2, 2.15, 1.48, 1.05],
  maxSpeed: 34,
  shiftDuration: 0.24,
  baseFreq: 36,
  peakFreq: 128,
  firingOrder: 4,
  turbo: true,
  turboFreqSpan: [460, 1200],
  turboLevel: 0.11,
  blowoffLevel: 0.65,
  exhaustLowFreq: 210,
  exhaustHighFreq: 1650,
  intakeFreq: 540,
  volume: 1,
};

const baseTel: VehicleAcousticTelemetry = {
  speed: 0,
  forwardSpeed: 0,
  throttle: 0,
  brake: 0,
  boost: false,
  slipRatio: 0,
  surface: "road",
  airborne: false,
  distance: 0,
  relativeSpeed: 0,
  pan: 0,
};

describe("vehicle acoustics", () => {
  it("maps fundamental pitch, exhaust cutoff, wind, and roll monotonically with RPM and speed", () => {
    const freqs: number[] = [];
    const cutoffs: number[] = [];
    const winds: number[] = [];
    const rolls: number[] = [];

    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      const state = createGearboxState();
      state.rpm = k;
      state.load = 0.6;
      const mix = computeVehicleMix(ROVER_PROFILE, state, {
        ...baseTel,
        speed: k * 34,
        forwardSpeed: k * 34,
        throttle: 0.6,
      });
      freqs.push(mix.fundamentalHz);
      cutoffs.push(mix.exhaustCutoffHz);
      winds.push(mix.windGain);
      rolls.push(mix.rollGain);
      for (const v of Object.values(mix)) {
        if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
      }
    }

    for (let i = 1; i < freqs.length; i++) {
      expect(freqs[i]!).toBeGreaterThan(freqs[i - 1]!);
      expect(cutoffs[i]!).toBeGreaterThan(cutoffs[i - 1]!);
      expect(winds[i]!).toBeGreaterThanOrEqual(winds[i - 1]!);
      expect(rolls[i]!).toBeGreaterThanOrEqual(rolls[i - 1]!);
    }
  });

  it("keeps equal-power RPM band crossfades active with no dead holes across 0..1", () => {
    const state = createGearboxState();
    for (let i = 0; i <= 40; i++) {
      state.rpm = i / 40;
      const m = computeVehicleMix(ROVER_PROFILE, state, baseTel);
      const energy = m.idleBand + m.lowBand + m.midBand + m.highBand + m.redlineBand;
      expect(energy).toBeGreaterThan(0.75);
    }
  });

  it("upshifts with clutch cut and emits blowoff under hard acceleration", () => {
    const state = createGearboxState();
    let shifts = 0;
    let blowoffs = 0;
    let minClutch = 1;
    let speed = 0;
    for (let i = 0; i < 600; i++) {
      speed = Math.min(34, speed + 0.06);
      stepVehicleGearbox(ROVER_PROFILE, state, { ...baseTel, speed, forwardSpeed: speed, throttle: 1 }, 1 / 60);
      if (state.pendingShift > 0) shifts++;
      if (state.pendingBlowoff > 0) blowoffs++;
      minClutch = Math.min(minClutch, state.clutchCut);
    }
    expect(state.gear).toBeGreaterThanOrEqual(3);
    expect(shifts).toBeGreaterThanOrEqual(2);
    expect(blowoffs).toBeGreaterThanOrEqual(1);
    expect(minClutch).toBeLessThan(0.5);
  });

  it("triggers rev limiter near redline and free-revs when stationary with throttle", () => {
    const state = createGearboxState();
    let sawLimiter = false;
    for (let i = 0; i < 240; i++) {
      stepVehicleGearbox(ROVER_PROFILE, state, { ...baseTel, throttle: 1, boost: true }, 1 / 60);
      if (state.revLimitCut < 0.5) sawLimiter = true;
    }
    expect(state.rpm).toBeGreaterThan(0.88);
    expect(sawLimiter).toBe(true);
  });

  it("gives every ground surface distinct roll and skid spectra", () => {
    const surfaces = Object.keys(SURFACE_ACOUSTICS) as SurfaceKind[];
    const freqs = new Set(surfaces.map((s) => SURFACE_ACOUSTICS[s].rollFreq));
    const skidFreqs = new Set(surfaces.map((s) => SURFACE_ACOUSTICS[s].skidFreq));
    expect(freqs.size).toBe(surfaces.length);
    expect(skidFreqs.size).toBe(surfaces.length);
  });

  it("computes physically signed Doppler shifts, spatial rolloff, and score ducking", () => {
    expect(computeDopplerRatio(25)).toBeGreaterThan(1);
    expect(computeDopplerRatio(-25)).toBeLessThan(1);
    expect(computeDopplerRatio(0)).toBeCloseTo(1, 6);

    const near = computeSpatialAttenuation(2);
    const far = computeSpatialAttenuation(80);
    expect(near.gain).toBeGreaterThan(far.gain);
    expect(near.cutoffHz).toBeGreaterThan(far.cutoffHz);
    expect(computeSpatialAttenuation(200).gain).toBe(0);

    expect(computeDuckingFactor(0)).toBeCloseTo(1, 5);
    expect(computeDuckingFactor(0.5)).toBeLessThan(computeDuckingFactor(0.1));
    expect(computeDuckingFactor(1)).toBeLessThan(0.5);
  });

  it("produces seamless crossfaded loop buffers and accurate loudness metrics", () => {
    const buf = synthesizeSeamlessLoopBuffer(44100, 1, 0.1, (i, sr) => Math.sin((2 * Math.PI * 100 * i) / sr));
    const wrapDiff = Math.abs(buf[0]! - buf[buf.length - 1]!);
    expect(wrapDiff).toBeLessThan(0.05);

    // Full-scale 1 kHz sine at TRUE_PEAK_CEILING should report ~ -1 dBTP and not clip.
    const sine = new Float32Array(44100);
    for (let i = 0; i < sine.length; i++) sine[i] = Math.sin((2 * Math.PI * 1000 * i) / 44100) * TRUE_PEAK_CEILING;
    const m = measureLoudness([sine, sine], 44100);
    expect(m.hasNaN).toBe(false);
    expect(m.clipped).toBe(false);
    expect(m.truePeakDb).toBeLessThanOrEqual(-0.95);
    expect(m.truePeakDb).toBeGreaterThan(-1.15);
    expect(Number.isFinite(m.lufs)).toBe(true);
  });
});
