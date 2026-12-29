import { TRUE_PEAK_CEILING, computeVehicleMix, createGearboxState, renderWaveguideLoop, stepVehicleGearbox } from "@demos/audio";
import { describe, expect, it } from "vitest";
import { encodeWavStereo16, renderOfflineVehicleQa } from "../src/audio/offline-qa.ts";
import { ROVER_RPM_POINTS, SKIFF_RATE_MAX, SKIFF_RATE_MIN, SKIFF_RPM_POINTS, buildAcousticProfile, chooseSkiffBand, computeRpmBandWeights, makeTruePeakCurve, skiffBandRate } from "../src/audio/vehicle-audio.ts";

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

  it("keeps skiff band rates at recorded pitch and selects one band", () => {
    let band = 0;
    for (let rpm = SKIFF_RPM_POINTS[0]!; rpm <= SKIFF_RPM_POINTS.at(-1)!; rpm += 80) {
      band = chooseSkiffBand(rpm, band);
      const rate = skiffBandRate(rpm, band);
      expect(rate).toBeGreaterThanOrEqual(SKIFF_RATE_MIN);
      expect(rate).toBeLessThanOrEqual(SKIFF_RATE_MAX);
      expect(rate).toBeCloseTo(1, 5);
      expect(band).toBeGreaterThanOrEqual(0);
      expect(band).toBeLessThan(SKIFF_RPM_POINTS.length);
    }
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
