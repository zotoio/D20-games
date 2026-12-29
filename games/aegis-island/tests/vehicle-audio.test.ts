import { TRUE_PEAK_CEILING, computeVehicleMix, createGearboxState, renderWaveguideLoop, stepVehicleGearbox } from "@demos/audio";
import { describe, expect, it } from "vitest";
import { encodeWavStereo16, renderOfflineVehicleQa } from "../src/audio/offline-qa.ts";
import { ROVER_RPM_POINTS, SKIFF_OFF_SOURCE_IDS, SKIFF_ON_SOURCE_IDS, SKIFF_RATE_MAX, SKIFF_RATE_MIN, SKIFF_RPM_POINTS, buildAcousticProfile, computeRpmBandWeights, computeSkiffBandWeights, followSkiffEnvelope, makeTruePeakCurve, skiffAirCutoffHz, skiffBandRate, suppressSkiffSharedSources } from "../src/audio/vehicle-audio.ts";

describe("aegis vehicle audio", () => {
  it("builds valid acoustic profiles for every vehicle kind", () => {
    for (const kind of ["rover", "skiff"] as const) {
      const p = buildAcousticProfile(kind);
      expect(p.baseFreq).toBeGreaterThan(20);
      expect(p.peakFreq).toBeGreaterThan(p.baseFreq);
      expect(p.maxSpeed).toBeGreaterThan(10);
      const state = createGearboxState();
      stepVehicleGearbox(p, state, { speed: 12, forwardSpeed: 12, throttle: 0.7, brake: 0, boost: false, slipRatio: 0.2, surface: "sand", airborne: false, distance: 0, relativeSpeed: 0, pan: 0 }, 1 / 60);
      const m = computeVehicleMix(p, state, { speed: 12, forwardSpeed: 12, throttle: 0.7, brake: 0, boost: false, slipRatio: 0.2, surface: "sand", airborne: false, distance: 0, relativeSpeed: 0, pan: 0 });
      expect(Number.isFinite(m.fundamentalHz)).toBe(true);
      expect(m.masterGain).toBeGreaterThan(0);
    }
  });

  it("bounds the master true-peak safety curve strictly at −1.0 dBFS", () => {
    const curve = makeTruePeakCurve(TRUE_PEAK_CEILING);
    let maxAbs = 0;
    for (const s of curve) {
      expect(Number.isFinite(s)).toBe(true);
      maxAbs = Math.max(maxAbs, Math.abs(s));
    }
    expect(maxAbs).toBeLessThanOrEqual(TRUE_PEAK_CEILING + 1e-6);
    expect(maxAbs).toBeGreaterThan(TRUE_PEAK_CEILING * 0.96);
  });

  it("renders a 25s offline rover drive QA clip with no NaN, no clipping, and true peak <= -1 dBFS", () => {
    const qa = renderOfflineVehicleQa("rover", 44100, 25);
    expect(qa.metrics.hasNaN).toBe(false);
    expect(qa.metrics.clipped).toBe(false);
    expect(qa.metrics.truePeakDb).toBeLessThanOrEqual(-0.98);
    expect(qa.metrics.lufs).toBeGreaterThan(-32);
    expect(qa.metrics.lufs).toBeLessThan(-10);

    const segRms = (label: string) => {
      const seg = qa.segments.find((s) => s.label === label)!;
      const i0 = Math.floor(seg.startSec * qa.sampleRate);
      const i1 = Math.floor(seg.endSec * qa.sampleRate);
      let sum = 0;
      for (let i = i0; i < i1; i++) sum += qa.left[i]! * qa.left[i]!;
      return Math.sqrt(sum / Math.max(1, i1 - i0));
    };
    const idleRms = segRms("idle");
    const accelRms = segRms("accelerate");
    const boostRms = segRms("boost");
    expect(accelRms).toBeGreaterThan(idleRms * 1.4);
    expect(boostRms).toBeGreaterThan(idleRms * 1.5);

    const wav = encodeWavStereo16(qa.left, qa.right, qa.sampleRate);
    expect(wav.byteLength).toBe(44 + qa.left.length * 4);
    expect(String.fromCharCode(wav[0]!, wav[1]!, wav[2]!, wav[3]!)).toBe("RIFF");
    expect(String.fromCharCode(wav[8]!, wav[9]!, wav[10]!, wav[11]!)).toBe("WAVE");
  });

  it("renders a 25s offline skiff hover drive QA clip cleanly", () => {
    const qa = renderOfflineVehicleQa("skiff", 44100, 25);
    expect(qa.metrics.hasNaN).toBe(false);
    expect(qa.metrics.clipped).toBe(false);
    expect(qa.metrics.truePeakDb).toBeLessThanOrEqual(-0.98);
  });

  it("crossfades 7-band RPM loops with equal power and max ±15% pitch shift", () => {
    for (const points of [ROVER_RPM_POINTS]) {
      for (let rpm = points[0]!; rpm <= points.at(-1)!; rpm += 120) {
        const { weights, rates } = computeRpmBandWeights(rpm, points);
        let power = 0;
        for (let i = 0; i < weights.length; i++) {
          power += weights[i]! * weights[i]!;
          if (weights[i]! > 0.01) {
            expect(rates[i]!).toBeGreaterThanOrEqual(0.85);
            expect(rates[i]!).toBeLessThanOrEqual(1.16);
          }
        }
        expect(power).toBeCloseTo(1, 5);
      }
    }
  });

  it("crossfades skiff bands with equal power and keeps recorded pitch", () => {
    for (let rpm = SKIFF_RPM_POINTS[0]!; rpm <= SKIFF_RPM_POINTS.at(-1)!; rpm += 40) {
      const { weights } = computeSkiffBandWeights(rpm);
      let power = 0;
      let active = 0;
      for (let i = 0; i < weights.length; i++) {
        power += weights[i]! * weights[i]!;
        if (weights[i]! > 0.02) active += 1;
        expect(skiffBandRate(rpm, i)).toBeGreaterThanOrEqual(SKIFF_RATE_MIN);
        expect(skiffBandRate(rpm, i)).toBeLessThanOrEqual(SKIFF_RATE_MAX);
        expect(skiffBandRate(rpm, i)).toBeCloseTo(1, 5);
      }
      expect(power).toBeCloseTo(1, 5);
      expect(active).toBeGreaterThanOrEqual(1);
      expect(active).toBeLessThanOrEqual(2);
    }
    const mid = Math.sqrt(SKIFF_RPM_POINTS[2]! * SKIFF_RPM_POINTS[3]!);
    const { weights } = computeSkiffBandWeights(mid);
    expect(weights[2]!).toBeGreaterThan(0.2);
    expect(weights[3]!).toBeGreaterThan(0.2);
  });

  it("ramps skiff boost and water envelopes instead of stepping them", () => {
    let boost = 0;
    let water = 0;
    const dt = 1 / 60;
    boost = followSkiffEnvelope(boost, 1, dt, 0.8);
    water = followSkiffEnvelope(water, 1, dt, 0.85);
    expect(boost).toBeLessThan(0.03);
    expect(water).toBeLessThan(0.03);
    let swell = 0;
    for (let i = 0; i < 48; i++) {
      boost = followSkiffEnvelope(boost, 1, dt, 0.8);
      swell = followSkiffEnvelope(swell, 1, dt, 0.62);
    }
    expect(boost).toBeGreaterThan(0.55);
    expect(boost).toBeLessThan(0.72);
    expect(swell).toBeGreaterThan(boost);
    for (let i = 0; i < 20; i++) boost = followSkiffEnvelope(boost, 0, dt, 0.7);
    expect(boost).toBeGreaterThan(0.25);
  });

  it("keeps distant skiff low-pass and attenuation under the air-absorption curve", () => {
    const profile = buildAcousticProfile("skiff");
    const state = createGearboxState();
    const mixAt = (distance: number) =>
      computeVehicleMix(profile, state, {
        speed: 18,
        forwardSpeed: 18,
        throttle: 0.7,
        brake: 0,
        boost: false,
        slipRatio: 0.1,
        surface: "water",
        airborne: false,
        distance,
        relativeSpeed: 0,
        pan: 0,
      });
    const near = mixAt(0);
    const mid = mixAt(100);
    const far = mixAt(120);
    expect(near.airCutoffHz).toBeGreaterThan(4200);
    expect(skiffAirCutoffHz(near.airCutoffHz, 0)).toBe(4200);
    expect(skiffAirCutoffHz(near.airCutoffHz, 1)).toBe(2800);
    expect(mid.airCutoffHz).toBeLessThan(4200);
    expect(mid.airCutoffHz).toBeGreaterThan(far.airCutoffHz);
    expect(skiffAirCutoffHz(mid.airCutoffHz, 0)).toBeCloseTo(mid.airCutoffHz, 5);
    expect(skiffAirCutoffHz(far.airCutoffHz, 0)).toBeCloseTo(far.airCutoffHz, 5);
    expect(skiffAirCutoffHz(far.airCutoffHz, 0)).toBeLessThan(skiffAirCutoffHz(mid.airCutoffHz, 0));
    expect(mid.masterGain).toBeLessThan(near.masterGain);
    expect(far.masterGain).toBeLessThan(mid.masterGain);
    expect(far.distanceGain).toBeLessThan(mid.distanceGain);
  });

  it("never keeps two skiff layers from the same recording", () => {
    for (let i = 0; i < SKIFF_RPM_POINTS.length - 1; i++) {
      expect(SKIFF_ON_SOURCE_IDS[i]).not.toBe(SKIFF_ON_SOURCE_IDS[i + 1]);
      expect(SKIFF_OFF_SOURCE_IDS[i]).not.toBe(SKIFF_OFF_SOURCE_IDS[i + 1]);
      expect(SKIFF_ON_SOURCE_IDS[i]).not.toBe(SKIFF_OFF_SOURCE_IDS[i]);
    }
    const gains = [0.4, 0.7, 0.2];
    suppressSkiffSharedSources(gains, [637203, 637203, 177702]);
    expect(gains[0]).toBe(0);
    expect(gains[1]).toBe(0.7);
    expect(gains[2]).toBe(0.2);
  });

  it("renders a finite, bounded 4-stroke waveguide loop deterministically", () => {
    const a = renderWaveguideLoop({ sampleRate: 48000, rpm: 2020, load: 0.9, durationSec: 0.5, seed: 1977 });
    const b = renderWaveguideLoop({ sampleRate: 48000, rpm: 2020, load: 0.9, durationSec: 0.5, seed: 1977 });
    expect(a.length).toBe(b.length);
    let maxAbs = 0;
    for (let i = 0; i < a.length; i++) {
      expect(Number.isFinite(a[i]!)).toBe(true);
      expect(a[i]).toBe(b[i]);
      maxAbs = Math.max(maxAbs, Math.abs(a[i]!));
    }
    expect(maxAbs).toBeGreaterThan(0.2);
    expect(maxAbs).toBeLessThanOrEqual(0.75);
  });
});
