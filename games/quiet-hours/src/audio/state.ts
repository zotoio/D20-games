import { clamp } from "@demos/core";
import {
  AUDIO_DEFAULTS,
  type ActId,
  type AudioEnergyBands,
  EMOTIONAL_STATES,
  type EmotionalState,
  type EndingId,
  MECHANICS,
  type MechanicId,
  SILENT_ENERGY_BANDS,
} from "../content/index.ts";
import type { NarrativeState, OrbitAudioBody, SceneSnapshot } from "../world/index.ts";

export { type AudioEnergyBands, SILENT_ENERGY_BANDS };

export interface HarmonicPalette {
  readonly id: string;
  readonly rootHz: number;
  readonly warmth: number; // 0..1 darker/misty -> luminous dawn
  readonly melodyScale: readonly number[]; // felt piano & beckon cue frequencies
  readonly celloRoots: readonly number[]; // deep resonant string swell roots
  readonly chords: readonly (readonly number[])[]; // progressions (4 chords)
  readonly susChord: readonly number[]; // waiting suspended sus2/9th shimmer
  readonly releaseChord: readonly number[]; // hopeful harmonic release into next Act/beat
  readonly glassNotes: readonly number[]; // bowed glass harmonics
  readonly choirFreqs: readonly number[]; // ghostly wordless formant pad roots
}

/** Musical arc evolving across all 5 Acts: misty late-night solitude -> tender curiosity -> resonant warmth -> hopeful dawn. */
export const ACT_HARMONIC_PALETTES: Readonly<Record<ActId, HarmonicPalette>> = {
  act1: {
    id: "act1_d_dorian",
    rootHz: 146.83, // D3
    warmth: 0.22,
    melodyScale: [293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 587.33, 659.25],
    celloRoots: [73.42, 87.31, 65.41, 82.41],
    chords: [
      [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
      [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
      [110.0, 130.81, 164.81, 196.0, 246.94], // Am9
      [98.0, 116.54, 146.83, 174.61, 220.0], // Gm9
    ],
    susChord: [293.66, 329.63, 440.0, 587.33], // Dsus2
    releaseChord: [146.83, 220.0, 293.66, 329.63, 440.0], // D5add9
    glassNotes: [587.33, 659.25, 880.0, 1174.66],
    choirFreqs: [146.83, 220.0, 293.66],
  },
  act2: {
    id: "act2_c_minor_eb",
    rootHz: 130.81, // C3
    warmth: 0.36,
    melodyScale: [261.63, 293.66, 311.13, 349.23, 392.0, 466.16, 523.25, 587.33],
    celloRoots: [65.41, 77.78, 87.31, 58.27],
    chords: [
      [130.81, 155.56, 196.0, 233.08, 293.66], // Cm9
      [155.56, 196.0, 233.08, 293.66, 349.23], // Ebmaj9
      [116.54, 146.83, 174.61, 233.08, 261.63], // Bbadd9
      [103.83, 130.81, 155.56, 196.0, 233.08], // Abmaj9
    ],
    susChord: [261.63, 293.66, 392.0, 523.25], // Csus2
    releaseChord: [155.56, 233.08, 293.66, 349.23, 466.16], // Ebmaj9 warm turn
    glassNotes: [523.25, 622.25, 783.99, 932.33],
    choirFreqs: [130.81, 196.0, 233.08],
  },
  act3: {
    id: "act3_e_minor_g_lydian",
    rootHz: 164.81, // E3
    warmth: 0.5,
    melodyScale: [329.63, 369.99, 392.0, 440.0, 493.88, 587.33, 659.25, 739.99],
    celloRoots: [82.41, 98.0, 73.42, 65.41],
    chords: [
      [164.81, 196.0, 246.94, 293.66, 369.99], // Em9
      [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
      [196.0, 246.94, 293.66, 369.99, 440.0], // Gmaj9
      [146.83, 185.0, 220.0, 293.66, 329.63], // Dadd9
    ],
    susChord: [329.63, 369.99, 493.88, 659.25], // Esus2
    releaseChord: [196.0, 246.94, 293.66, 369.99, 493.88], // Gmaj9 lift
    glassNotes: [659.25, 739.99, 987.77, 1174.66],
    choirFreqs: [164.81, 246.94, 329.63],
  },
  act4: {
    id: "act4_a_minor_c_horizon",
    rootHz: 110.0, // A2
    warmth: 0.68,
    melodyScale: [261.63, 293.66, 329.63, 392.0, 440.0, 493.88, 523.25, 659.25],
    celloRoots: [55.0, 87.31, 65.41, 73.42],
    chords: [
      [110.0, 164.81, 196.0, 246.94, 261.63], // Am9
      [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
      [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
      [146.83, 196.0, 220.0, 293.66, 329.63], // Dsus4/9
    ],
    susChord: [220.0, 246.94, 329.63, 440.0], // Asus2
    releaseChord: [130.81, 196.0, 246.94, 329.63, 392.0], // Cmaj9 horizon
    glassNotes: [523.25, 659.25, 783.99, 1046.5],
    choirFreqs: [130.81, 196.0, 261.63],
  },
  act5: {
    id: "act5_d_lydian_dawn",
    rootHz: 146.83, // D3
    warmth: 0.92,
    melodyScale: [293.66, 329.63, 369.99, 415.3, 440.0, 493.88, 554.37, 587.33],
    celloRoots: [73.42, 92.5, 98.0, 82.41],
    chords: [
      [146.83, 185.0, 220.0, 277.18, 329.63], // Dmaj9
      [185.0, 220.0, 277.18, 329.63, 369.99], // F#m7add11
      [196.0, 246.94, 293.66, 369.99, 415.3], // Gmaj9#11
      [164.81, 220.0, 246.94, 329.63, 369.99], // Aadd9/E
    ],
    susChord: [293.66, 329.63, 440.0, 554.37], // Dmaj9 sus shimmer
    releaseChord: [146.83, 220.0, 277.18, 329.63, 369.99], // Radiant Dmaj9
    glassNotes: [587.33, 739.99, 880.0, 1108.73],
    choirFreqs: [146.83, 220.0, 277.18],
  },
};

export const ENDING_HARMONIC_PALETTES: Readonly<Record<EndingId, HarmonicPalette>> = {
  shared_harbour: ACT_HARMONIC_PALETTES.act5,
  honest_morning: {
    id: "ending_g_morning",
    rootHz: 196.0,
    warmth: 0.96,
    melodyScale: [293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 587.33, 659.25],
    celloRoots: [98.0, 82.41, 65.41, 73.42],
    chords: [
      [196.0, 246.94, 293.66, 369.99, 440.0], // Gmaj9
      [164.81, 196.0, 246.94, 293.66, 369.99], // Em9
      [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
      [146.83, 220.0, 261.63, 293.66, 369.99], // D9sus
    ],
    susChord: [392.0, 440.0, 587.33, 739.99],
    releaseChord: [196.0, 293.66, 369.99, 440.0, 493.88],
    glassNotes: [587.33, 783.99, 987.77, 1174.66],
    choirFreqs: [196.0, 246.94, 293.66],
  },
  borrowed_loop: {
    id: "ending_bm_porchlight",
    rootHz: 123.47,
    warmth: 0.62,
    melodyScale: [246.94, 293.66, 329.63, 369.99, 440.0, 493.88, 554.37, 587.33],
    celloRoots: [61.74, 73.42, 98.0, 82.41],
    chords: [
      [123.47, 146.83, 185.0, 220.0, 277.18], // Bm9
      [146.83, 185.0, 220.0, 277.18, 329.63], // Dmaj9
      [196.0, 246.94, 293.66, 369.99, 440.0], // Gmaj9
      [164.81, 220.0, 246.94, 329.63, 369.99], // Em9/A
    ],
    susChord: [246.94, 277.18, 369.99, 493.88],
    releaseChord: [146.83, 220.0, 277.18, 329.63, 369.99],
    glassNotes: [493.88, 587.33, 739.99, 880.0],
    choirFreqs: [123.47, 185.0, 220.0],
  },
  quiet_fracture: {
    id: "ending_em_open_door",
    rootHz: 164.81,
    warmth: 0.56,
    melodyScale: [246.94, 293.66, 329.63, 369.99, 392.0, 493.88, 587.33, 659.25],
    celloRoots: [82.41, 65.41, 98.0, 73.42],
    chords: [
      [164.81, 196.0, 246.94, 293.66, 369.99], // Em9
      [130.81, 164.81, 196.0, 246.94, 329.63], // Cmaj7
      [196.0, 246.94, 293.66, 369.99, 440.0], // Gmaj9
      [146.83, 196.0, 220.0, 293.66, 329.63], // Dsus
    ],
    susChord: [329.63, 369.99, 493.88, 587.33],
    releaseChord: [196.0, 246.94, 293.66, 369.99, 493.88],
    glassNotes: [493.88, 659.25, 783.99, 987.77],
    choirFreqs: [164.81, 246.94, 293.66],
  },
};

export function resolveHarmonicPalette(actId: ActId, endingId: EndingId | null): HarmonicPalette {
  if (endingId) return ENDING_HARMONIC_PALETTES[endingId];
  return ACT_HARMONIC_PALETTES[actId];
}

export interface PointerAudioTelemetry {
  readonly x: number;
  readonly y: number;
  readonly velocity: number; // smoothed 0..1
  readonly down: boolean;
}

export const IDLE_POINTER_TELEMETRY: PointerAudioTelemetry = {
  x: 0.5,
  y: 0.5,
  velocity: 0,
  down: false,
};

export type StemWeights = Record<EmotionalState, number>;

export interface AudioSceneContext {
  readonly sceneId: MechanicId;
  readonly actId: ActId;
  readonly endingId: EndingId | null;
  readonly emotion: EmotionalState;
  readonly isEnding: boolean;
  readonly progress: number;
  readonly rainLevel: number;
  readonly truthsSpoken: number;
  readonly rewindCount: number;
  readonly strayVoices: number;
  readonly voiceScarcity: number;
  readonly caveDepth: number;
  readonly crossPatchedCount: number;
  readonly mirrorStolenCount: number;
  readonly orbits: readonly OrbitAudioBody[];
  readonly pointer: PointerAudioTelemetry;
}

export interface StemMixPlan {
  readonly stemGains: StemWeights;
  readonly stoneHallSend: number;
  readonly seaCaveSend: number;
  readonly tapeDelaySend: number;
  readonly airGain: number;
  readonly rainGain: number;
  readonly choirGain: number;
  readonly orbitScale: number;
  readonly tapeWowDepth: number;
  readonly tapeFlutterDepth: number;
  readonly tapeFeedback: number;
  readonly radioStaticGain: number;
  readonly radioFilterHz: number;
  readonly cavePresenceGain: number;
  readonly mirrorFilterHz: number;
  readonly airShimmerHz: number;
}

export interface RewindWeirdnessParams {
  readonly rewindCount: number;
  readonly chimeFreqs: readonly number[];
  readonly chimeDuration: number;
  readonly dissonance: number; // 0..1
  readonly scrapeStartHz: number;
  readonly scrapeEndHz: number;
  readonly scrapeDuration: number;
  readonly flutterBoost: number;
  readonly backwardsTickChance: number;
}

export interface ChoirVoiceSpec {
  readonly index: number;
  readonly periodSeconds: number;
  readonly freqHz: number;
  readonly timbre: "metallic" | "woodblock" | "reed";
  readonly pan: number;
}

export interface EchoTapSpec {
  readonly delaySeconds: number;
  readonly gain: number;
  readonly pan: number;
  readonly pitchRatio: number;
}

export interface EchoPlan {
  readonly taps: readonly EchoTapSpec[];
  readonly caveSend: number;
  readonly filterHz: number;
  readonly baseDecay: number;
}

export interface MirrorIntervalPair {
  readonly dryHz: number;
  readonly reflectionHz: number;
  readonly detuneCents: number;
  readonly panSpread: number;
}

export interface OrbitPartialSpec {
  readonly freqHz: number;
  readonly gain: number;
  readonly pan: number;
  readonly dopplerRatio: number;
  readonly waveform: "sine" | "triangle";
  readonly spiraling: boolean;
}

export interface ChimeBloomPlan {
  readonly notes: readonly number[];
  readonly spreadSeconds: number;
  readonly gain: number;
}

export function createStemWeights(initial: EmotionalState = "overbooked"): StemWeights {
  return {
    overbooked: initial === "overbooked" ? 1 : 0,
    dissociated: initial === "dissociated" ? 1 : 0,
    unspoken_storm: initial === "unspoken_storm" ? 1 : 0,
    grounded: initial === "grounded" ? 1 : 0,
  };
}

/** Smoothly crossfades all 4 emotional stem weights toward `target`, preserving unit sum. */
export function stepStemWeights(
  current: StemWeights,
  target: EmotionalState,
  dt: number,
  crossfadeSeconds: number = AUDIO_DEFAULTS.crossfadeSeconds,
): StemWeights {
  const safeDt = Math.max(0, dt);
  const tau = Math.max(0.05, crossfadeSeconds * 0.45);
  const alpha = 1 - Math.exp(-safeDt / tau);
  const next: StemWeights = {
    overbooked: current.overbooked + ((target === "overbooked" ? 1 : 0) - current.overbooked) * alpha,
    dissociated: current.dissociated + ((target === "dissociated" ? 1 : 0) - current.dissociated) * alpha,
    unspoken_storm: current.unspoken_storm + ((target === "unspoken_storm" ? 1 : 0) - current.unspoken_storm) * alpha,
    grounded: current.grounded + ((target === "grounded" ? 1 : 0) - current.grounded) * alpha,
  };
  let sum = 0;
  for (const e of EMOTIONAL_STATES) {
    next[e] = next[e] < 0.0005 ? 0 : next[e];
    sum += next[e];
  }
  if (sum > 0) {
    for (const e of EMOTIONAL_STATES) {
      next[e] /= sum;
    }
  } else {
    next[target] = 1;
  }
  return next;
}

export function createDefaultSceneContext(emotion: EmotionalState = "overbooked"): AudioSceneContext {
  return {
    sceneId: "booked_floor",
    actId: "act1",
    endingId: null,
    emotion,
    isEnding: false,
    progress: 0,
    rainLevel: emotion === "unspoken_storm" ? 0.85 : 0.08,
    truthsSpoken: 0,
    rewindCount: 0,
    strayVoices: 0,
    voiceScarcity: 0,
    caveDepth: 0,
    crossPatchedCount: 0,
    mirrorStolenCount: 0,
    orbits: [],
    pointer: IDLE_POINTER_TELEMETRY,
  };
}

export function extractAudioSceneContext(
  snapshot: SceneSnapshot,
  state: NarrativeState,
  pointer: PointerAudioTelemetry = IDLE_POINTER_TELEMETRY,
  isEnding = Boolean(state.activeEnding),
): AudioSceneContext {
  const hints = snapshot.audioHints;
  const noraRewinds = state.npcMemories.nora?.rewindsWitnessed ?? 0;
  const endingId = isEnding ? state.activeEnding : null;
  // On every ending screen (even harder paths), resolve into a gentle, breathable grounded harmonic bed.
  const resolvedEmotion: EmotionalState = isEnding ? "grounded" : snapshot.liveEmotion;
  const defaultRain =
    resolvedEmotion === "unspoken_storm" ? 0.82 : resolvedEmotion === "dissociated" ? 0.14 : 0.04;
  return {
    sceneId: snapshot.id,
    actId: MECHANICS[snapshot.id].actId,
    endingId,
    emotion: resolvedEmotion,
    isEnding,
    progress: clamp(snapshot.progress, 0, 1),
    rainLevel: isEnding ? 0.02 : clamp(snapshot.rainOverride ?? defaultRain, 0, 1),
    truthsSpoken: Math.max(state.truthsSpoken, isEnding ? 4 : 0),
    rewindCount: isEnding
      ? 0
      : Math.max(hints?.rewindCount ?? 0, snapshot.id === "borrowed_hours" ? noraRewinds : 0),
    strayVoices: isEnding ? 0 : clamp(hints?.strayVoices ?? 0, 0, 8),
    voiceScarcity: isEnding ? 0 : clamp(hints?.voiceScarcity ?? 0, 0, 1),
    caveDepth: isEnding ? 0 : clamp(hints?.caveDepth ?? 0, 0, 1),
    crossPatchedCount: isEnding ? 0 : clamp(hints?.crossPatchedCount ?? 0, 0, 4),
    mirrorStolenCount: isEnding ? 0 : clamp(hints?.mirrorStolenCount ?? 0, 0, 3),
    orbits: isEnding ? [] : (hints?.orbits ?? []),
    pointer: {
      x: clamp(pointer.x, 0, 1),
      y: clamp(pointer.y, 0, 1),
      velocity: clamp(pointer.velocity, 0, 1),
      down: pointer.down,
    },
  };
}

/**
 * Computes live continuous bus levels, reverb/tape sends, and mechanic-weirdness filters.
 * When `ambientIntensity === 0`, ALL ambient/send/rain/air/choir/radio/cave/orbit gains resolve
 * strictly to exact `0` so the soundscape reaches true 0.0 silence with zero bleed.
 */
export function computeStemTargets(
  weights: StemWeights,
  ambientIntensity: number,
  ctx: AudioSceneContext,
): StemMixPlan {
  const intensity = clamp(ambientIntensity, 0, 1);
  const vel = clamp(ctx.pointer.velocity, 0, 1);
  const rewindFactor = clamp(ctx.rewindCount / 4, 0, 1);
  const silent = intensity <= 0.0001;

  const stemGains: StemWeights = silent
    ? { overbooked: 0, dissociated: 0, unspoken_storm: 0, grounded: 0 }
    : {
        overbooked: weights.overbooked * intensity,
        dissociated: weights.dissociated * intensity,
        unspoken_storm: weights.unspoken_storm * intensity,
        grounded: weights.grounded * intensity,
      };

  // Spatial FX sends morph dynamically by emotional blend & active mechanic (strictly 0 when silent)
  const stoneHallSend = silent
    ? 0
    : clamp(
        (0.28 * weights.overbooked + 0.46 * weights.dissociated + 0.36 * weights.unspoken_storm + 0.6 * weights.grounded) *
          (0.35 + 0.65 * intensity),
        0,
        0.88,
      );
  const seaCaveSend = silent
    ? 0
    : clamp(
        (0.1 * weights.overbooked +
          0.68 * weights.dissociated +
          0.56 * weights.unspoken_storm +
          0.26 * weights.grounded +
          ctx.caveDepth * 0.3 +
          ctx.voiceScarcity * 0.14) *
          (0.32 + 0.68 * intensity),
        0,
        0.95,
      );
  const tapeDelaySend = silent
    ? 0
    : clamp(
        (0.16 * weights.overbooked +
          0.54 * weights.dissociated +
          0.3 * weights.unspoken_storm +
          0.36 * weights.grounded +
          rewindFactor * 0.25) *
          (0.3 + 0.7 * intensity),
        0,
        0.88,
      );

  const airGain = silent ? 0 : clamp((0.012 + vel * 0.008) * intensity, 0, 0.025);
  const rainGain = silent ? 0 : clamp((0.016 + ctx.rainLevel * 0.068) * intensity, 0, 0.11);
  // Strictly subtle, ghostly, wordless mist-choir breath woven softly beneath dissociated/storm/dawn beds
  const choirGain = silent
    ? 0
    : clamp(
        (0.006 * weights.overbooked + 0.017 * weights.dissociated + 0.012 * weights.unspoken_storm + 0.014 * weights.grounded) *
          intensity,
        0,
        0.026,
      );
  const orbitScale = silent ? 0 : intensity;

  // Tape wow & flutter intensify in Drifting/Dissociated and escalate dramatically with Borrowed Hours rewinds
  const tapeWowDepth = silent
    ? 0
    : clamp(
        0.0014 + weights.dissociated * 0.0038 + rewindFactor * 0.0065 + vel * 0.0012,
        0.0008,
        0.015,
      );
  const tapeFlutterDepth = silent
    ? 0
    : clamp(
        0.00035 + weights.dissociated * 0.0008 + rewindFactor * 0.0018,
        0.0002,
        0.004,
      );
  const tapeFeedback = silent
    ? 0
    : clamp(
        0.22 + weights.dissociated * 0.22 + ctx.caveDepth * 0.16 + rewindFactor * 0.15,
        0.15,
        0.68,
      );

  // Switchboard City ghostly filtered radio-static harmonics when lines are cross-patched
  const isSwitchboard = ctx.sceneId === "switchboard_city";
  const radioStaticGain =
    !silent && isSwitchboard && ctx.crossPatchedCount > 0
      ? clamp((0.02 + (ctx.crossPatchedCount / 4) * 0.052 + vel * 0.022) * intensity, 0, 0.12)
      : 0;
  const radioFilterHz = clamp(520 + ctx.pointer.x * 1680 + ctx.crossPatchedCount * 170 + vel * 480, 360, 3200);

  // Echo Cartographer / Salt & Silence cave presence hum reacting to noise-well scarcity & movement
  const isEchoScene = ctx.sceneId === "echo_cartographer" || ctx.sceneId === "salt_and_silence";
  const cavePresenceGain =
    !silent && isEchoScene
      ? clamp((0.016 + ctx.voiceScarcity * 0.042 + vel * 0.02) * intensity, 0, 0.1)
      : 0;

  // Symmetry Thief pointer-reactive water mirror filter (sweeps around y = 0.5 mirror split)
  const mirrorProximity = 1 - Math.min(1, Math.abs(ctx.pointer.y - 0.5) * 2);
  const mirrorFilterHz = clamp(420 + mirrorProximity * 1450 + ctx.mirrorStolenCount * 180, 320, 2600);

  // Global coastal air shimmer filter reacting smoothly to pointer velocity
  const airShimmerHz = clamp(640 + vel * 1500 + weights.grounded * 320 + weights.dissociated * 420, 400, 3400);

  return {
    stemGains,
    stoneHallSend,
    seaCaveSend,
    tapeDelaySend,
    airGain,
    rainGain,
    choirGain,
    orbitScale,
    tapeWowDepth,
    tapeFlutterDepth,
    tapeFeedback,
    radioStaticGain,
    radioFilterHz,
    cavePresenceGain,
    mirrorFilterHz,
    airShimmerHz,
  };
}

/** Borrowed Hours: escalating reverse-envelope pocket-watch chimes & time-scrape pitch-bends per rewind loop. */
export function computeRewindWeirdness(rewindCount: number): RewindWeirdnessParams {
  const n = Math.max(1, Math.floor(rewindCount));
  const dissonance = clamp((n - 1) * 0.28, 0, 1);
  // Pass 1: haunting hollow fifth; Pass 2: minor 2nd rub; Pass 3+: tritone & bent pocket-watch cluster
  const baseFreqs =
    n === 1
      ? [880.0, 1318.51]
      : n === 2
        ? [880.0, 1244.51, 932.33]
        : n === 3
          ? [880.0, 1244.51, 622.25, 1396.91]
          : [880.0, 1244.51, 622.25, 932.33, 1661.22];
  const bendFactor = 1 - dissonance * 0.045;
  return {
    rewindCount: n,
    chimeFreqs: baseFreqs.map((f, idx) => f * (idx % 2 === 1 ? bendFactor : 1)),
    chimeDuration: clamp(0.48 + n * 0.14, 0.5, 1.25),
    dissonance,
    scrapeStartHz: 780 + n * 140,
    scrapeEndHz: Math.max(92, 230 - n * 28),
    scrapeDuration: clamp(0.32 + n * 0.08, 0.34, 0.72),
    flutterBoost: clamp(0.002 + n * 0.0022, 0.002, 0.012),
    backwardsTickChance: clamp(0.18 + n * 0.18, 0, 0.85),
  };
}

/** Choir of Machines: missed beats spawn eccentric polyrhythmic tuned metallic/woodblock/reed voices. */
export function computeChoirPolyrhythm(strayVoices: number): readonly ChoirVoiceSpec[] {
  const count = clamp(Math.floor(strayVoices), 0, 8);
  const catalog: readonly Omit<ChoirVoiceSpec, "index">[] = [
    { periodSeconds: 0.57, freqHz: 587.33, timbre: "woodblock", pan: -0.62 }, // D5 (5:4-ish against 0.71s)
    { periodSeconds: 0.83, freqHz: 440.0, timbre: "metallic", pan: 0.58 }, // A4
    { periodSeconds: 0.43, freqHz: 739.99, timbre: "woodblock", pan: -0.34 }, // F#5
    { periodSeconds: 1.09, freqHz: 329.63, timbre: "reed", pan: 0.38 }, // E4
    { periodSeconds: 0.67, freqHz: 880.0, timbre: "metallic", pan: -0.78 }, // A5
    { periodSeconds: 0.97, freqHz: 493.88, timbre: "reed", pan: 0.76 }, // B4
    { periodSeconds: 0.51, freqHz: 1174.66, timbre: "metallic", pan: -0.18 }, // D6
    { periodSeconds: 1.23, freqHz: 659.25, timbre: "woodblock", pan: 0.22 }, // E5
  ];
  return catalog.slice(0, count).map((spec, index) => ({ index, ...spec }));
}

/** Echo Cartographer & Salt and Silence: multi-tap spatial cave echoes shifting decay & pitch with voice scarcity. */
export function computeEchoParameters(voiceScarcity: number, caveDepth: number): EchoPlan {
  const scarcity = clamp(voiceScarcity, 0, 1);
  const depth = clamp(caveDepth, 0, 1);
  const baseDecay = clamp(0.46 + scarcity * 0.34 + depth * 0.12, 0.4, 0.92);
  const tapSpacing = 0.17 + depth * 0.08 + scarcity * 0.09;
  const tapCount = 6;
  const taps: EchoTapSpec[] = [];
  for (let i = 0; i < tapCount; i++) {
    const step = i + 1;
    // As noise-well becomes scarce, each reflection drifts downward into haunting microtonal cave harmonics
    const pitchDrift = 1 - scarcity * 0.055 * step + (i % 2 === 1 ? scarcity * 0.018 * step : 0);
    taps.push({
      delaySeconds: Number((tapSpacing * step * (1 + i * 0.07)).toFixed(3)),
      gain: Number((0.46 * Math.pow(baseDecay, step)).toFixed(4)),
      pan: i % 2 === 0 ? clamp(-0.78 + i * 0.08, -0.85, -0.2) : clamp(0.78 - i * 0.08, 0.2, 0.85),
      pitchRatio: clamp(pitchDrift, 0.62, 1.18),
    });
  }
  return {
    taps,
    caveSend: clamp(0.45 + depth * 0.35 + scarcity * 0.18, 0.35, 0.96),
    filterHz: clamp(2200 - scarcity * 950 - depth * 350, 680, 2400),
    baseDecay,
  };
}

/** Symmetry Thief: shimmering mirrored interval chords around D4 axis, scarring slightly with each stolen reflection. */
export function computeMirrorIntervals(stolenCount: number): MirrorIntervalPair {
  const stolen = clamp(Math.floor(stolenCount), 0, 3);
  // Axis = D4 (293.66 Hz). Intact = pure mirrored fifth (A4 / G3). Stolen = increasingly bittersweet inverted sixths/sevenths
  const table: readonly MirrorIntervalPair[] = [
    { dryHz: 440.0, reflectionHz: 196.0, detuneCents: 2, panSpread: 0.55 }, // A4 <-> G3 (pure mirror)
    { dryHz: 493.88, reflectionHz: 174.61, detuneCents: 8, panSpread: 0.68 }, // B4 <-> F3 (first scar)
    { dryHz: 554.37, reflectionHz: 164.81, detuneCents: 15, panSpread: 0.78 }, // C#5 <-> E3 (footbridge pulled)
    { dryHz: 587.33, reflectionHz: 146.83, detuneCents: 24, panSpread: 0.88 }, // D5 <-> D3 (full mirror scar shimmer)
  ];
  return table[stolen]!;
}

/** Local Gravity Garden: orbiting harmonic partials tuned to planetoid stone/rain/seed orbital radii & angles. */
export function computeOrbitPartials(orbits: readonly OrbitAudioBody[]): readonly OrbitPartialSpec[] {
  // Pentatonic Lydian harmonic series over D3 (146.83 Hz)
  const scaleRatios = [1, 1.125, 1.25, 1.5, 1.6875, 2, 2.25, 2.5, 3];
  const baseD3 = 146.83;
  return orbits.slice(0, 6).map((body) => {
    // Inner orbits = higher crystalline partials; outer orbits = deeper warm harmonics
    const normR = clamp((body.radius - 0.08) / 0.28, 0, 1);
    const invIdx = Math.round((1 - normR) * (scaleRatios.length - 1));
    const ratio = scaleRatios[clamp(invIdx, 0, scaleRatios.length - 1)]!;
    const kindOctave = body.kind === "stone" ? 1 : body.kind === "rain" ? 2 : 3;
    const freqHz = clamp(baseD3 * ratio * kindOctave, 130, 1980);
    const pan = clamp(Math.cos(body.angle) * 0.82, -0.88, 0.88);
    // Subtle orbital Doppler pitch shimmer as body swings across the lantern
    const dopplerRatio = 1 + Math.sin(body.angle) * (body.spiraling ? 0.018 : 0.0045);
    return {
      freqHz,
      gain: body.spiraling ? 0.036 : body.kind === "stone" ? 0.028 : body.kind === "rain" ? 0.022 : 0.018,
      pan,
      dopplerRatio,
      waveform: body.kind === "stone" ? "triangle" : "sine",
      spiraling: body.spiraling,
    };
  });
}

/** Grounded wind-chime overtones that bloom outward as Mara speaks more honest truths. */
export function computeGroundedChimeBloom(truthsSpoken: number): ChimeBloomPlan {
  const fullScale = [587.33, 880.0, 1174.66, 1318.51, 1479.98, 1760.0, 2217.46, 2349.32];
  const count = clamp(2 + Math.floor(Math.max(0, truthsSpoken) / 2), 2, fullScale.length);
  return {
    notes: fullScale.slice(0, count),
    spreadSeconds: clamp(0.085 - Math.min(truthsSpoken, 10) * 0.003, 0.045, 0.09),
    gain: clamp(0.022 + Math.min(truthsSpoken, 12) * 0.0022, 0.02, 0.052),
  };
}
