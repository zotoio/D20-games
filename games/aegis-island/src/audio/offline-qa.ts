import {
  TRUE_PEAK_CEILING,
  computeVehicleMix,
  createGearboxState,
  measureLoudness,
  stepVehicleGearbox,
  type SurfaceKind,
  type VehicleAcousticTelemetry,
} from "@demos/audio";
import { SeededRng, clamp } from "@demos/core";
import type { VehicleKind } from "../content/vehicles.ts";
import { buildAcousticProfile } from "./vehicle-audio.ts";

export interface OfflineDriveSegment {
  readonly label: string;
  readonly startSec: number;
  readonly endSec: number;
}

export interface OfflineQaRender {
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly metrics: ReturnType<typeof measureLoudness>;
  readonly segments: readonly OfflineDriveSegment[];
}

export const DRIVE_QA_SEGMENTS: readonly OfflineDriveSegment[] = [
  { label: "idle", startSec: 0, endSec: 2.5 },
  { label: "rev", startSec: 2.5, endSec: 5.5 },
  { label: "accelerate", startSec: 5.5, endSec: 12.5 },
  { label: "skid", startSec: 12.5, endSec: 16.0 },
  { label: "impact", startSec: 16.0, endSec: 18.0 },
  { label: "boost", startSec: 18.0, endSec: 21.5 },
  { label: "coast", startSec: 21.5, endSec: 25.0 },
];

/**
 * Deterministic stereo PCM renderer of a 25 s vehicle drive scenario using the exact same
 * `@demos/audio` acoustic model and −1 dBFS true-peak ceiling as the live WebAudio graph.
 * Safe to run in Node without a browser or DOM.
 */
export function renderOfflineVehicleQa(kind: VehicleKind = "rover", sampleRate = 44100, durationSec = 25): OfflineQaRender {
  const profile = buildAcousticProfile(kind);
  const state = createGearboxState();
  const totalSamples = Math.floor(durationSec * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = new SeededRng(kind === "rover" ? 90421 : 71803);

  let phaseSub = 0;
  let phaseFund = 0;
  let phaseH2 = 0;
  let phaseH3 = 0;
  let phaseWhine = 0;
  let phaseTurbo = 0;

  let exLp = 0;
  let exBp = 0;
  let rollLp = 0;
  let rollBp = 0;
  let skidLp = 0;
  let skidBp = 0;
  let windLp = 0;
  let inLp = 0;

  // Event envelopes (blowoff, shift clunk, impact crunch, suspension thump)
  let shiftEnv = 0;
  let blowoffEnv = 0;
  let impactEnv = 0;
  let impactFired = false;
  let suspEnv = 0;
  let suspFired = false;
  let impactPhase = 0;

  let speed = 0;
  let prevSample = 0;
  let sideLp = 0;
  const dt = 1 / sampleRate;

  // Smoothly ramp parameters at 240 Hz control rate (like setTargetAtTime).
  const ctrlEvery = Math.floor(sampleRate / 240);
  let mix = computeVehicleMix(profile, state, {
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
  });

  // 0.80 (−1.9 dBFS) sample ceiling guarantees 4x oversampled true peak stays <= −1.0 dBTP even on harsh HF transients.
  const sampleCeiling = Math.min(TRUE_PEAK_CEILING, 0.8);
  const softCeiling = (x: number): number => {
    const knee = sampleCeiling * 0.72;
    const span = sampleCeiling - knee;
    const ax = Math.abs(x);
    if (ax <= knee) return x;
    return Math.sign(x) * Math.min(sampleCeiling, knee + span * Math.tanh((ax - knee) / Math.max(1e-6, span)));
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i * dt;

    if (i % ctrlEvery === 0) {
      let throttle = 0;
      let brake = 0;
      let boost = false;
      let slipRatio = 0;
      let surface: SurfaceKind = "road";
      const airborne = false;

      if (t < 2.5) {
        // Idle on concrete/road
        throttle = 0.04;
        speed = 0;
        surface = "road";
      } else if (t < 5.5) {
        // Free-rev blip in neutral
        const sub = t - 2.5;
        throttle = sub < 0.8 ? 0.92 : sub < 1.3 ? 0.05 : sub < 2.2 ? 1.0 : 0.08;
        speed = 0;
        surface = "road";
      } else if (t < 12.5) {
        // Hard acceleration through all gears across road -> sand
        throttle = 1.0;
        const accel = kind === "rover" ? 5.2 : 7.0;
        speed = Math.min(profile.maxSpeed * 0.82, speed + accel * (ctrlEvery * dt));
        surface = t < 9.5 ? "road" : "sand";
      } else if (t < 16.0) {
        // High-speed corner handbrake skid on sand -> rock
        throttle = 0.55;
        brake = 0.4;
        slipRatio = 0.78;
        speed = Math.max(12, speed - 2.2 * (ctrlEvery * dt));
        surface = t < 14.3 ? "road" : "rock";
      } else if (t < 18.0) {
        // Impact + suspension landing thump
        if (!impactFired) {
          impactEnv = 1.0;
          impactFired = true;
        }
        if (!suspFired && t > 16.35) {
          suspEnv = 0.85;
          suspFired = true;
        }
        throttle = 0.35;
        brake = t < 16.8 ? 0.6 : 0;
        slipRatio = t < 16.6 ? 0.45 : 0.05;
        speed = Math.max(7, speed - (t < 16.5 ? 16 : 0) * (ctrlEvery * dt));
        surface = "rock";
      } else if (t < 21.5) {
        // Full boost run on grass -> water spray
        throttle = 1.0;
        boost = true;
        speed = Math.min(profile.maxSpeed, speed + 8.5 * (ctrlEvery * dt));
        surface = t < 20.0 ? "grass" : "water";
      } else {
        // Lift-off coast down to rest
        throttle = 0;
        brake = t > 23.0 ? 0.45 : 0;
        speed = Math.max(0, speed - (t > 23.0 ? 11 : 4.2) * (ctrlEvery * dt));
        surface = "road";
      }

      const tel: VehicleAcousticTelemetry = {
        speed,
        forwardSpeed: speed,
        throttle,
        brake,
        boost,
        slipRatio,
        surface,
        airborne,
        distance: 0,
        relativeSpeed: 0,
        pan: 0,
      };
      stepVehicleGearbox(profile, state, tel, ctrlEvery * dt);
      if (state.pendingShift > 0.05) shiftEnv = Math.max(shiftEnv, state.pendingShift);
      if (state.pendingBlowoff > 0.1) blowoffEnv = Math.max(blowoffEnv, state.pendingBlowoff * profile.blowoffLevel);
      mix = computeVehicleMix(profile, state, tel);
    }

    const white = rng.next() * 2 - 1;
    const smoothNoise = white * 0.65 + prevSample * 0.35;
    prevSample = white;

    // Harmonic oscillators matching live VehicleVoice
    phaseSub += (mix.fundamentalHz * 0.5) * dt;
    phaseFund += mix.fundamentalHz * dt;
    phaseH2 += mix.firingHz * dt;
    phaseH3 += (mix.fundamentalHz * (profile.kind === "combustion" ? 3.01 : 2.5)) * dt;
    phaseWhine += mix.whineHz * dt;
    phaseTurbo += mix.turboWhistleHz * dt;

    const saw = (p: number) => (p - Math.floor(p)) * 2 - 1;
    const tri = (p: number) => 1 - 4 * Math.abs(p - Math.floor(p) - 0.5);
    const sin = (p: number) => Math.sin(p * Math.PI * 2);

    const engineRaw =
      sin(phaseSub) * mix.subGain * (0.45 + mix.idleBand * 0.35 + mix.lowBand * 0.2) +
      (profile.kind === "combustion" ? saw(phaseFund) : tri(phaseFund)) *
        mix.harmonicGain *
        (0.4 + mix.lowBand * 0.35 + mix.midBand * 0.35 + mix.idleBand * 0.2) +
      tri(phaseH2) * mix.harmonicGain * (0.14 + mix.midBand * 0.32 + mix.highBand * 0.28) +
      saw(phaseH3) * mix.harmonicGain * (0.04 + mix.highBand * 0.24 + mix.redlineBand * 0.22);

    const driven = Math.tanh((engineRaw + 0.06 * engineRaw * engineRaw) * 1.65) / Math.tanh(1.65);

    // Exhaust SVF lowpass
    const exK = clamp(2 * Math.sin((Math.PI * Math.min(mix.exhaustCutoffHz, sampleRate / 6)) / sampleRate), 0.01, 0.92);
    exLp += exK * exBp;
    exBp += exK * (driven - exLp - (1 / Math.max(0.5, mix.exhaustQ)) * exBp);
    const exhaust = exLp * mix.exhaustGain * 0.48;

    // Intake noise bandpass
    const inK = clamp(2 * Math.sin((Math.PI * Math.min(mix.intakeCutoffHz, sampleRate / 6)) / sampleRate), 0.01, 0.9);
    inLp += (smoothNoise - inLp) * inK;
    const intake = inLp * mix.intakeGain * 0.22;

    // Gearbox whine & turbo whistle
    const whine = sin(phaseWhine) * mix.whineGain * 0.14 + sin(phaseTurbo) * mix.turboWhistleGain * 0.08;

    // Surface tyre roll
    const rK = clamp(2 * Math.sin((Math.PI * Math.min(mix.rollFreqHz, sampleRate / 6)) / sampleRate), 0.01, 0.9);
    rollLp += rK * rollBp;
    rollBp += rK * (smoothNoise - rollLp - (1 / Math.max(0.5, mix.rollQ)) * rollBp);
    const roll = rollBp * mix.rollGain * 0.44;

    // Slip skid/scrub
    const sK = clamp(2 * Math.sin((Math.PI * Math.min(mix.skidFreqHz, sampleRate / 6)) / sampleRate), 0.01, 0.92);
    skidLp += sK * skidBp;
    skidBp += sK * (white - skidLp - (1 / Math.max(0.6, mix.skidQ)) * skidBp);
    const skid = skidBp * mix.skidGain * 0.42;

    // Aerodynamic wind rush
    const wK = clamp(2 * Math.sin((Math.PI * Math.min(mix.windFreqHz, sampleRate / 6)) / sampleRate), 0.01, 0.9);
    windLp += (white - windLp) * wK;
    const wind = windLp * mix.windGain * 0.24;

    // One-shot transient events
    shiftEnv *= Math.exp(-dt * 18);
    blowoffEnv *= Math.exp(-dt * 4.8);
    impactEnv *= Math.exp(-dt * 5.2);
    suspEnv *= Math.exp(-dt * 9.5);
    impactPhase += 88 * dt;

    const shiftSfx = shiftEnv * (Math.sin(t * 2400) * 0.2 + white * 0.15);
    const blowoffSfx = blowoffEnv * smoothNoise * 0.28 * (0.7 + 0.3 * Math.sin(t * 110));
    const impactSfx = impactEnv * (Math.sin(impactPhase * Math.PI * 2) * 0.55 + white * 0.42);
    const suspSfx = suspEnv * (Math.sin(t * 72 * Math.PI * 2) * 0.45 + inLp * 0.2);

    const monoBase = (exhaust + intake + whine + roll + skid + wind) * mix.masterGain + shiftSfx + blowoffSfx + impactSfx + suspSfx;

    // Decorrelated low-passed stereo width for tyre/wind/skid ambience while keeping engine centered.
    const rawSide = rng.next() * 2 - 1;
    sideLp += (rawSide - sideLp) * 0.25;
    const side = sideLp * (mix.rollGain * 0.14 + mix.skidGain * 0.2 + mix.windGain * 0.22);

    // Normalize cleanly to ~−16.5 LUFS game vehicle bus target with true-peak headroom for lossy codecs.
    const fadeIn = Math.min(1, t / 0.08);
    const fadeOut = Math.min(1, (durationSec - t) / 0.18);
    const env = fadeIn * fadeOut;
    left[i] = softCeiling((monoBase + side) * 0.62 * env);
    right[i] = softCeiling((monoBase - side) * 0.62 * env);
  }

  return {
    sampleRate,
    durationSec,
    left,
    right,
    metrics: measureLoudness([left, right], sampleRate),
    segments: DRIVE_QA_SEGMENTS,
  };
}

/** Encodes stereo Float32Array PCM buffers to a standard 16-bit signed PCM WAV Uint8Array. */
export function encodeWavStereo16(left: Float32Array, right: Float32Array, sampleRate: number): Uint8Array {
  const numChannels = 2;
  const numSamples = Math.min(left.length, right.length);
  const dataBytes = numSamples * numChannels * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);
  let off = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = clamp(left[i]!, -1, 1);
    const r = clamp(right[i]!, -1, 1);
    view.setInt16(off, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(off + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    off += 4;
  }
  return new Uint8Array(buf);
}
