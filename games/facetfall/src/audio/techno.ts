import type { FaceId } from "../content/index.ts";

export interface TechnoTelemetry {
  activeFaces: number;
  pressure: number;
  focus: FaceId;
  intensity: number;
  chapter?: number;
  lines?: number;
  speed?: number;
  barIndex?: number;
}

export interface TechnoLayers {
  padAndKick: true;
  hats: boolean;
  bass: boolean;
  stabs: boolean;
  acid: boolean;
}

export const TECHNO_BPM_MIN = 124;
export const TECHNO_BPM_MAX = 136;
export const STEPS_PER_BAR = 16;
export const MUSIC_GAIN = 0.72;
export const SFX_GAIN = 0.36;
export const STINGER_DURATION_SEC = 1.15;

export interface ChordBar {
  readonly name: string;
  readonly bassMidi: number;
  readonly padMidi: readonly number[];
  readonly stabMidi: readonly number[];
}

/** 4-bar minor crystalline techno harmony (Am7 → Fmaj7 → Dm7 → Em7). */
export const TECHNO_PROGRESSION: readonly ChordBar[] = [
  { name: "Am7", bassMidi: 33, padMidi: [57, 60, 64, 67], stabMidi: [57, 60, 64, 67, 72] },
  { name: "Fmaj7", bassMidi: 29, padMidi: [53, 57, 60, 64], stabMidi: [53, 57, 60, 64, 69] },
  { name: "Dm7", bassMidi: 38, padMidi: [50, 53, 57, 60], stabMidi: [50, 53, 57, 60, 65] },
  { name: "Em7", bassMidi: 28, padMidi: [52, 55, 59, 62], stabMidi: [52, 55, 59, 62, 67] },
];

/** 16-step rolling techno bass velocities (0 = rest). */
export const BASS_PATTERN: readonly number[] = [
  0, 0.48, 0.86, 0.56, 0, 0.52, 0.9, 0.44, 0, 0.5, 0.88, 0.62, 0, 0.58, 0.82, 0.48,
];

/** 16-step syncopated minor chord stab trigger gains. */
export const STAB_PATTERN: readonly number[] = [
  0, 0, 0, 0.68, 0, 0, 0.55, 0, 0, 0, 0, 0.62, 0, 0.48, 0, 0,
];

/** 16-step resonant acid lead semitone offsets above root (null = rest). */
export const ACID_PATTERN: readonly (number | null)[] = [
  0, 12, null, 7, 10, null, 12, 3, null, 7, 12, null, 15, 12, 10, null,
];

export const KICK_STEPS: readonly number[] = [0, 4, 8, 12];
export const OPEN_HAT_STEPS: readonly number[] = [2, 6, 10, 14];
export const CLOSED_HAT_PATTERN: readonly number[] = [
  0.18, 0.42, 0.25, 0.58, 0.2, 0.44, 0.28, 0.62, 0.18, 0.42, 0.26, 0.56, 0.22, 0.48, 0.34, 0.72,
];

export const LOSS_STINGER_MIDI: readonly number[] = [76, 72, 69, 64, 57];
export const WIN_STINGER_MIDI: readonly number[] = [69, 73, 76, 81];

export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Normalized 0..1 drive signal combining chapter/level, clears, speed, pressure, and active faces. */
export function computeDrive(t: TechnoTelemetry): number {
  const facesNorm = Math.max(0, Math.min(1, (Math.max(1, t.activeFaces) - 1) / 5));
  const chapterNorm = Math.max(0, Math.min(1, ((t.chapter ?? 1) - 1) / 5));
  const linesNorm = Math.max(0, Math.min(1, (t.lines ?? 0) / 24));
  const speedNorm = Math.max(0, Math.min(1, ((t.speed ?? 1) - 1) / 2.2));
  const pressureNorm = Math.max(0, Math.min(1, t.pressure));
  const intensityNorm = Math.max(0, Math.min(1, t.intensity));
  return Math.max(
    0,
    Math.min(
      1,
      intensityNorm * 0.22 +
        linesNorm * 0.18 +
        chapterNorm * 0.2 +
        facesNorm * 0.18 +
        pressureNorm * 0.14 +
        speedNorm * 0.08,
    ),
  );
}

/** Tempo smoothly climbs from ~124 BPM to 136 BPM with drive. */
export function computeTempoBpm(t: TechnoTelemetry): number {
  const drive = computeDrive(t);
  return Math.round((TECHNO_BPM_MIN + drive * (TECHNO_BPM_MAX - TECHNO_BPM_MIN)) * 10) / 10;
}

/** True only on musical bar boundaries (step 0, 16, 32, ...). */
export function isBarBoundary(step: number): boolean {
  return step % STEPS_PER_BAR === 0;
}

/** Adaptive techno layers: pad+soft kick → hats → bass → stabs → acid lead. */
export function resolveLayers(t: TechnoTelemetry): TechnoLayers {
  const drive = computeDrive(t);
  const bar = t.barIndex ?? 0;
  const chapter = t.chapter ?? 1;
  const lines = t.lines ?? 0;
  const faces = Math.max(1, t.activeFaces);
  return {
    padAndKick: true,
    hats: drive >= 0.12 || lines >= 1 || chapter >= 2 || faces >= 2 || t.pressure >= 0.25 || bar >= 1,
    bass: drive >= 0.26 || lines >= 3 || chapter >= 2 || faces >= 2 || t.pressure >= 0.42 || bar >= 3,
    stabs: drive >= 0.44 || lines >= 6 || chapter >= 3 || faces >= 3 || t.pressure >= 0.6 || bar >= 5,
    acid: drive >= 0.66 || lines >= 10 || chapter >= 4 || faces >= 4 || t.pressure >= 0.78 || bar >= 7,
  };
}

/** Step-accurate gain ratio check: SFX sits ~6 dB below music. */
export function sfxToMusicDb(): number {
  return 20 * Math.log10(SFX_GAIN / MUSIC_GAIN);
}
