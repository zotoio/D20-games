import type { ActId, EmotionalState, EndingId } from "../content/index.ts";
import type { DrawPrimitive } from "../world/index.ts";

/** Emotive harmonic palette driving felt piano, warm cello swells, bowed glass, and ghostly wordless breath. */
export interface HarmonicPalette {
  readonly id: string;
  readonly keyName: string;
  readonly celloRootHz: number;
  readonly celloFifthHz: number;
  readonly pianoScaleHz: readonly number[];
  readonly glassHarmonicsHz: readonly number[];
  readonly suspendedDyadHz: readonly [number, number];
  readonly resolvedDyadHz: readonly [number, number];
  readonly ghostlyFormantsHz: readonly [number, number];
  readonly phraseSpacingSec: number;
  readonly celloBias: number;
  readonly pianoBias: number;
  readonly glassBias: number;
  readonly ghostBias: number;
}

/** Spatial & musical guidance cue derived from the current scene's live interactive geometry. */
export interface MusicalGuidanceCue {
  readonly hasTarget: boolean;
  readonly targetX: number;
  readonly targetY: number;
  readonly pan: number; // -0.72 .. +0.72
  readonly proximity: number; // 0..1 smooth warmth as pointer nears active target
  readonly waitingTension: number; // 0..1 gentle unresolved sus2/9th shimmer while waiting
  readonly proximityChordHz: readonly [number, number];
  readonly beckonDyadHz: readonly [number, number];
}

export type ScorePage = "title" | "play" | "ending";

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Welcoming, non-confronting D major 9 threshold palette for the Title sketchbook. */
export const TITLE_PALETTE: HarmonicPalette = {
  id: "title_threshold",
  keyName: "D maj9 (Harbour Threshold)",
  celloRootHz: 73.42, // D2
  celloFifthHz: 110.0, // A2
  pianoScaleHz: [146.83, 220.0, 293.66, 329.63, 369.99, 440.0, 554.37, 587.33], // D3 A3 D4 E4 F#4 A4 C#5 D5
  glassHarmonicsHz: [587.33, 659.25, 739.99, 880.0],
  suspendedDyadHz: [293.66, 329.63], // D4 + E4 (gentle warm add9)
  resolvedDyadHz: [293.66, 440.0], // D4 + A4
  ghostlyFormantsHz: [320, 740], // soft distant warm breath ("oo/oh")
  phraseSpacingSec: 3.1,
  celloBias: 0.72,
  pianoBias: 0.9,
  glassBias: 0.62,
  ghostBias: 0.22,
};

/** 5-Act evolving emotional & harmonic arc across Saltmere's night walk home. */
export const ACT_HARMONIC_PALETTES: Record<ActId, HarmonicPalette> = {
  act1: {
    id: "act1_overbooked",
    keyName: "D min9 -> F maj7 (Misty Late-Night Solitude)",
    celloRootHz: 73.42, // D2
    celloFifthHz: 110.0, // A2
    pianoScaleHz: [174.61, 220.0, 261.63, 293.66, 329.63, 349.23, 440.0, 523.25], // F3 A3 C4 D4 E4 F4 A4 C5
    glassHarmonicsHz: [523.25, 587.33, 659.25, 880.0],
    suspendedDyadHz: [293.66, 329.63], // D4 + E4 sus2
    resolvedDyadHz: [349.23, 523.25], // F4 + C5
    ghostlyFormantsHz: [340, 820],
    phraseSpacingSec: 2.55,
    celloBias: 0.68,
    pianoBias: 0.95,
    glassBias: 0.52,
    ghostBias: 0.16,
  },
  act2: {
    id: "act2_unfinished",
    keyName: "A min9 / C maj7 (Tender Curiosity)",
    celloRootHz: 82.41, // E2 (warm low inversion)
    celloFifthHz: 110.0, // A2
    pianoScaleHz: [164.81, 220.0, 246.94, 261.63, 329.63, 392.0, 440.0, 493.88], // E3 A3 B3 C4 E4 G4 A4 B4
    glassHarmonicsHz: [493.88, 523.25, 659.25, 783.99],
    suspendedDyadHz: [220.0, 246.94], // A3 + B3
    resolvedDyadHz: [261.63, 392.0], // C4 + G4
    ghostlyFormantsHz: [310, 780],
    phraseSpacingSec: 2.75,
    celloBias: 0.78,
    pianoBias: 0.92,
    glassBias: 0.65,
    ghostBias: 0.24,
  },
  act3: {
    id: "act3_fogged",
    keyName: "E min9 / G maj9 (Fogged Harbour Shimmer)",
    celloRootHz: 82.41, // E2
    celloFifthHz: 123.47, // B2
    pianoScaleHz: [196.0, 246.94, 293.66, 329.63, 369.99, 392.0, 493.88, 587.33], // G3 B3 D4 E4 F#4 G4 B4 D5
    glassHarmonicsHz: [587.33, 739.99, 783.99, 987.77],
    suspendedDyadHz: [329.63, 369.99], // E4 + F#4
    resolvedDyadHz: [392.0, 587.33], // G4 + D5
    ghostlyFormantsHz: [290, 710], // ethereal sea-fog choir breath
    phraseSpacingSec: 3.15,
    celloBias: 0.76,
    pianoBias: 0.84,
    glassBias: 0.88,
    ghostBias: 0.38,
  },
  act4: {
    id: "act4_salt_flats",
    keyName: "C min9 -> Eb maj9 (Resonant Depth & Release)",
    celloRootHz: 65.41, // C2 (deep emotive cello)
    celloFifthHz: 98.0, // G2
    pianoScaleHz: [155.56, 196.0, 233.08, 261.63, 293.66, 311.13, 392.0, 466.16], // Eb3 G3 Bb3 C4 D4 Eb4 G4 Bb4
    glassHarmonicsHz: [466.16, 587.33, 622.25, 783.99],
    suspendedDyadHz: [261.63, 293.66], // C4 + D4
    resolvedDyadHz: [311.13, 466.16], // Eb4 + Bb4
    ghostlyFormantsHz: [275, 680],
    phraseSpacingSec: 2.9,
    celloBias: 1.0,
    pianoBias: 0.9,
    glassBias: 0.72,
    ghostBias: 0.32,
  },
  act5: {
    id: "act5_quiet_orbit",
    keyName: "F maj9 (Kitchen Warmth & Harbour Dawn)",
    celloRootHz: 87.31, // F2
    celloFifthHz: 130.81, // C3
    pianoScaleHz: [174.61, 220.0, 261.63, 329.63, 349.23, 392.0, 440.0, 523.25], // F3 A3 C4 E4 F4 G4 A4 C5
    glassHarmonicsHz: [523.25, 659.25, 783.99, 1046.5],
    suspendedDyadHz: [349.23, 392.0], // F4 + G4
    resolvedDyadHz: [349.23, 523.25], // F4 + C5
    ghostlyFormantsHz: [360, 860],
    phraseSpacingSec: 3.3,
    celloBias: 0.92,
    pianoBias: 1.0,
    glassBias: 0.8,
    ghostBias: 0.25,
  },
};

/** 4 Endings harmonic arcs — every ending carries warmth, shelter, and musical dignity. */
export const ENDING_HARMONIC_PALETTES: Record<EndingId, HarmonicPalette> = {
  shared_harbour: {
    id: "ending_shared_harbour",
    keyName: "D Lydian Dawn (Both Hands on the Line)",
    celloRootHz: 73.42, // D2
    celloFifthHz: 110.0, // A2
    pianoScaleHz: [146.83, 220.0, 293.66, 369.99, 415.3, 440.0, 554.37, 587.33], // D3 A3 D4 F#4 G#4 A4 C#5 D5
    glassHarmonicsHz: [587.33, 739.99, 880.0, 1174.66],
    suspendedDyadHz: [293.66, 329.63],
    resolvedDyadHz: [293.66, 440.0],
    ghostlyFormantsHz: [370, 900],
    phraseSpacingSec: 3.4,
    celloBias: 0.95,
    pianoBias: 1.0,
    glassBias: 0.9,
    ghostBias: 0.26,
  },
  honest_morning: {
    id: "ending_honest_morning",
    keyName: "G maj9 (Clear Harbour Morning)",
    celloRootHz: 98.0, // G2
    celloFifthHz: 146.83, // D3
    pianoScaleHz: [196.0, 246.94, 293.66, 369.99, 392.0, 440.0, 493.88, 587.33], // G3 B3 D4 F#4 G4 A4 B4 D5
    glassHarmonicsHz: [587.33, 739.99, 783.99, 987.77],
    suspendedDyadHz: [392.0, 440.0],
    resolvedDyadHz: [392.0, 587.33],
    ghostlyFormantsHz: [360, 880],
    phraseSpacingSec: 3.2,
    celloBias: 0.85,
    pianoBias: 0.96,
    glassBias: 0.84,
    ghostBias: 0.2,
  },
  borrowed_loop: {
    id: "ending_borrowed_loop",
    keyName: "A min9 -> F maj7 (Tender Porch-Light Loop)",
    celloRootHz: 87.31, // F2
    celloFifthHz: 130.81, // C3
    pianoScaleHz: [174.61, 220.0, 246.94, 261.63, 329.63, 392.0, 440.0, 523.25],
    glassHarmonicsHz: [523.25, 659.25, 783.99, 880.0],
    suspendedDyadHz: [220.0, 246.94],
    resolvedDyadHz: [349.23, 523.25],
    ghostlyFormantsHz: [315, 760],
    phraseSpacingSec: 3.35,
    celloBias: 0.9,
    pianoBias: 0.9,
    glassBias: 0.78,
    ghostBias: 0.34,
  },
  quiet_fracture: {
    id: "ending_quiet_fracture",
    keyName: "F maj7 / sus2 (Gentle Shelter)",
    celloRootHz: 87.31, // F2
    celloFifthHz: 130.81, // C3
    pianoScaleHz: [174.61, 196.0, 220.0, 261.63, 329.63, 349.23, 392.0, 440.0], // F3 G3 A3 C4 E4 F4 G4 A4
    glassHarmonicsHz: [523.25, 587.33, 659.25, 783.99],
    suspendedDyadHz: [349.23, 392.0],
    resolvedDyadHz: [261.63, 392.0],
    ghostlyFormantsHz: [300, 720],
    phraseSpacingSec: 3.55,
    celloBias: 0.92,
    pianoBias: 0.88,
    glassBias: 0.7,
    ghostBias: 0.3,
  },
};

/** Selects the active harmonic palette based on page, Act, emotional state, and ending. */
export function resolveHarmonicPalette(
  page: ScorePage,
  act: ActId,
  endingId: EndingId | null,
): HarmonicPalette {
  if (page === "title") return TITLE_PALETTE;
  if (page === "ending" && endingId) return ENDING_HARMONIC_PALETTES[endingId];
  return ACT_HARMONIC_PALETTES[act] ?? ACT_HARMONIC_PALETTES.act1;
}

/** Motif contour patterns for felt-piano phrases (gentle, breathing, never mechanical). */
const MOTIF_CONTOURS: Record<EmotionalState, readonly number[]> = {
  overbooked: [2, 4, 3, 5, 4, 6, 3, 2],
  dissociated: [0, 3, 5, 7, 4, 6, 3, 1],
  unspoken_storm: [0, 2, 4, 3, 5, 2, 4, 6],
  grounded: [1, 3, 5, 7, 6, 5, 3, 4],
};

/** Picks the next expressive felt-piano note & velocity for the generative ambient motif. */
export function pickMotifNote(
  palette: HarmonicPalette,
  stepIndex: number,
  emotionalState: EmotionalState,
  progress: number,
): { freq: number; velocity: number; pan: number; harmonicBloom: boolean } {
  const contour = MOTIF_CONTOURS[emotionalState];
  const baseIdx = contour[Math.abs(stepIndex) % contour.length] ?? 2;
  // Gently lift upper register as the player nears completion of a scene
  const lift = progress > 0.65 && stepIndex % 3 === 0 ? 1 : 0;
  const idx = clamp(baseIdx + lift, 0, palette.pianoScaleHz.length - 1);
  const freq = palette.pianoScaleHz[idx] ?? 293.66;
  const velocity = clamp(0.42 + (stepIndex % 4 === 0 ? 0.2 : 0.06) + progress * 0.14, 0.3, 0.85);
  const pan = clamp(Math.sin(stepIndex * 1.15) * 0.38, -0.45, 0.45);
  const harmonicBloom = stepIndex % 4 === 0 || (progress >= 0.8 && stepIndex % 2 === 0);
  return { freq, velocity, pan, harmonicBloom };
}

/** Maps a pitch index (0..1) cleanly onto the current palette's felt-piano / glass scale. */
export function pickInKeyPitch(palette: HarmonicPalette, norm: number, upperGlass = false): number {
  const list = upperGlass ? palette.glassHarmonicsHz : palette.pianoScaleHz;
  const idx = clamp(Math.round(clamp(norm, 0, 1) * (list.length - 1)), 0, list.length - 1);
  return list[idx] ?? list[0] ?? 440;
}

/**
 * Inspects the active scene primitives to identify the primary beckoning target,
 * stereo pan, pointer proximity warmth (0..1), and suspended waiting tension.
 */
export function computeMusicalGuidanceCue(
  primitives: readonly DrawPrimitive[],
  pointerX: number,
  pointerY: number,
  progress: number,
  readyToResolve: boolean,
  palette: HarmonicPalette,
): MusicalGuidanceCue {
  let bestX = 0.5;
  let bestY = 0.5;
  let bestDist = Infinity;
  let bestScore = -1;
  let hasTarget = false;

  for (let i = 0; i < primitives.length; i++) {
    const p = primitives[i]!;
    let cx = 0.5;
    let cy = 0.5;
    let candidateScore = 0;

    if (p.kind === "rect") {
      // Skip full-stage backdrops
      if (p.w > 0.78 && p.h > 0.65) continue;
      cx = p.x + p.w * 0.5;
      cy = p.y + p.h * 0.5;
      candidateScore = p.active ? 3.2 : p.fill === "accent" ? 2.4 : p.label ? 1.5 : 0.6;
    } else if (p.kind === "circle") {
      cx = p.x;
      cy = p.y;
      candidateScore = p.active ? 3.5 : p.fill === "accent" ? 2.6 : p.label ? 1.8 : 0.9;
    } else {
      continue;
    }

    hasTarget = true;
    const dist = Math.hypot(pointerX - cx, pointerY - cy);
    if (dist < bestDist) bestDist = dist;

    // Prefer highlighted/active targets for beckoning; tie-break softly by proximity
    const totalScore = candidateScore + (1 - clamp(dist, 0, 1)) * 0.45;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestX = cx;
      bestY = cy;
    }
  }

  const clampedX = clamp(bestX, 0.08, 0.92);
  const clampedY = clamp(bestY, 0.12, 0.88);
  const pan = clamp((clampedX - 0.5) * 1.44, -0.72, 0.72);
  const proximity = hasTarget && Number.isFinite(bestDist) ? clamp(1 - bestDist / 0.28, 0, 1) : 0;
  const waitingTension = readyToResolve ? 0 : clamp((1 - clamp(progress, 0, 1)) * 0.85, 0, 1);

  // Proximity chord tunes into an open resonant 5th/9th inside the active palette
  const root = palette.pianoScaleHz[2] ?? palette.resolvedDyadHz[0];
  const fifth = palette.pianoScaleHz[5] ?? palette.resolvedDyadHz[1];
  const beckonA = palette.pianoScaleHz[4] ?? palette.suspendedDyadHz[0];
  const beckonB = palette.glassHarmonicsHz[1] ?? palette.resolvedDyadHz[1];

  return {
    hasTarget,
    targetX: clampedX,
    targetY: clampedY,
    pan,
    proximity,
    waitingTension,
    proximityChordHz: [root, fifth],
    beckonDyadHz: [beckonA, beckonB],
  };
}
