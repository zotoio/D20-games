import { clamp } from "@demos/core";
import type { ActId, EndingId, MechanicId } from "../content/index.ts";
import type { FoleyCue, InteractionKind } from "../world/index.ts";
import { resolveHarmonicPalette } from "./state.ts";

/**
 * Pure acoustic parameter planners for Quiet Hours' organic interaction foley.
 * Keeps every transient variation, charcoal/breeze drag texture, interaction-kind mapping,
 * off-target nudge, hover sigh, menu rustle, and transition gust deterministic and unit-testable.
 */

export interface OrganicVariation {
  readonly pitchCents: number; // strictly within [-14,-6] U [6,14]
  readonly pitchRatio: number; // 2^(pitchCents / 1200)
  readonly filterScale: number; // strictly within [0.85,0.92] U [1.08,1.15]
  readonly attackScale: number; // [0.84, 1.22]
  readonly decayScale: number; // [0.86, 1.18]
  readonly transientBalance: number; // [0.78, 1.22] (higher = crisper paper/wood attack)
  readonly panJitter: number; // [-0.08, 0.08]
}

export interface DragFoleyPlan {
  readonly active: boolean;
  readonly masterGain: number; // exact 0 when muted / ambientIntensity === 0 / still
  readonly paperGain: number;
  readonly charcoalGain: number;
  readonly breezeGain: number;
  readonly formantHz: number; // cotton-paper resonant formant ~450..1600 Hz
  readonly formantQ: number;
  readonly toothHz: number; // charcoal tooth grit
  readonly breezeHz: number; // coastal breeze brush
  readonly pan: number;
}

export type OrganicFoleyLayer =
  | "paper_wood"
  | "felt_bloom"
  | "glass_brass"
  | "sea_pebble"
  | "water_ripple"
  | "wood_creak"
  | "rain_linen"
  | "switch_plug"
  | "print_block"
  | "cave_ping"
  | "brass_detent";

export interface InteractionFoleyProfile {
  readonly layer: OrganicFoleyLayer;
  readonly woodFreqHz: number; // warm damped wood-body resonance (~260..520 Hz)
  readonly harmonicHz: number; // Act-keyed chord/scale tone
  readonly overtoneRatio: number;
  readonly transientHz: number;
  readonly transientQ: number;
  readonly attackSec: number;
  readonly durationSec: number;
  readonly paperMix: number;
  readonly woodMix: number;
  readonly tonalMix: number;
  readonly glassMix: number;
  readonly pebbleMix: number;
  readonly hallSend: number;
  readonly caveSend: number;
  readonly tapeSend: number;
  readonly pan: number;
}

export interface TransitionGustPlan {
  readonly active: boolean;
  readonly breezeGain: number;
  readonly paperFlutterGain: number;
  readonly creakGain: number;
  readonly chordGain: number;
  readonly durationSec: number;
  readonly panStart: number;
  readonly panEnd: number;
  readonly playCreak: boolean;
  readonly playChord: boolean;
}

export interface OffTargetNudgePlan {
  readonly active: boolean;
  readonly brushGain: number;
  readonly knockGain: number;
  readonly knockFreqHz: number;
  readonly ghostHarmonicHz: number;
  readonly ghostGain: number;
  readonly pan: number;
}

export interface ProximitySighPlan {
  readonly active: boolean;
  readonly gain: number;
  readonly airGain: number;
  readonly baseHz: number;
  readonly fifthHz: number;
  readonly filterHz: number;
  readonly pan: number;
}

export type MenuFoleyAction = "open" | "close" | "tab" | "toggle";

export interface MenuFoleyPlan {
  readonly active: boolean;
  readonly rustleGain: number;
  readonly woodGain: number;
  readonly filterHz: number;
  readonly durationSec: number;
  readonly pan: number;
}

function lcgNext(state: { s: number }): number {
  state.s = (Math.imul(state.s, 1664525) + 1013904223) >>> 0;
  return state.s / 4294967296;
}

/** Deterministic per-event micro-variation so repeated taps never sound robotic or identical. */
export function computeOrganicVariation(seed: number): OrganicVariation {
  const st = { s: (Math.floor(Math.abs(seed)) ^ 0x9e3779b9) >>> 0 };
  const rPitchSign = lcgNext(st) < 0.5 ? -1 : 1;
  const rPitchMag = 6 + lcgNext(st) * 8; // 6..14 cents
  const pitchCents = Number((rPitchSign * rPitchMag).toFixed(3));
  const pitchRatio = Math.pow(2, pitchCents / 1200);

  const rFiltSign = lcgNext(st) < 0.5 ? -1 : 1;
  const rFiltMag = 0.08 + lcgNext(st) * 0.07; // 8..15%
  const filterScale = Number((1 + rFiltSign * rFiltMag).toFixed(4));

  const attackScale = Number((0.84 + lcgNext(st) * 0.38).toFixed(4));
  const decayScale = Number((0.86 + lcgNext(st) * 0.32).toFixed(4));
  const transientBalance = Number((0.78 + lcgNext(st) * 0.44).toFixed(4));
  const panJitter = Number(((lcgNext(st) - 0.5) * 0.16).toFixed(4));

  return {
    pitchCents,
    pitchRatio,
    filterScale,
    attackScale,
    decayScale,
    transientBalance,
    panJitter,
  };
}

/**
 * Velocity-reactive willow-charcoal-on-cotton-paper + soft coastal breeze-brush drag texture.
 * Yields exact 0.0 on stillness, mute, or `ambientIntensity === 0`.
 */
export function computeDragFoleyPlan(
  velocity: number,
  pointerX: number,
  pointerDown: boolean,
  interactionKind: InteractionKind,
  ambientIntensity: number,
  muted: boolean,
): DragFoleyPlan {
  const intensity = clamp(ambientIntensity, 0, 1);
  const v = clamp(velocity, 0, 1);
  const silent = muted || intensity <= 0.0001 || v <= 0.015;
  const pan = clamp((pointerX - 0.5) * 1.65, -0.82, 0.82);

  if (silent) {
    return {
      active: false,
      masterGain: 0,
      paperGain: 0,
      charcoalGain: 0,
      breezeGain: 0,
      formantHz: 680,
      formantQ: 1.7,
      toothHz: 1450,
      breezeHz: 520,
      pan,
    };
  }

  const drive = Math.pow(clamp((v - 0.015) / 0.985, 0, 1), 1.24);
  const isTrace = interactionKind === "trace";
  const isDrag = interactionKind === "drag";
  const isDial = interactionKind === "dial";

  const downBoost = pointerDown ? 1.48 : 0.72;
  const kindWeight = isTrace ? 1.28 : isDrag ? 1.12 : isDial ? 0.95 : 0.82;
  const masterGain = clamp(drive * 0.072 * downBoost * kindWeight * intensity, 0, 0.14);

  const charcoalWeight = isTrace ? 0.95 : pointerDown ? 0.68 : 0.28;
  const breezeWeight = isDrag ? 0.92 : pointerDown ? 0.52 : 0.85;
  const paperWeight = isDial ? 0.62 : 0.86;

  // Resonant cotton-paper formants strictly inside ~450–1,600 Hz
  const formantHz = clamp(
    470 + drive * 880 + (pointerDown ? 140 : 0) + (isTrace ? 110 : 0) - (isDrag ? 80 : 0),
    450,
    1600,
  );
  const formantQ = isTrace ? 2.2 : isDial ? 2.6 : 1.55;
  const toothHz = clamp(1020 + drive * 1280 + (isTrace ? 240 : 0), 900, 2650);
  const breezeHz = clamp(360 + drive * 540 + (isDrag ? 90 : 0), 320, 1020);

  return {
    active: true,
    masterGain,
    paperGain: paperWeight,
    charcoalGain: charcoalWeight,
    breezeGain: breezeWeight,
    formantHz,
    formantQ,
    toothHz,
    breezeHz,
    pan,
  };
}

/** Per-mechanic + interaction-kind mapping to organic acoustic foley recipes. */
export function computeInteractionFoleyProfile(
  cue: FoleyCue,
  interactionKind: InteractionKind,
  sceneId: MechanicId,
  actId: ActId,
  endingId: EndingId | null,
  screenX: number,
  variation: OrganicVariation,
  progress = 0,
): InteractionFoleyProfile {
  const pal = resolveHarmonicPalette(actId, endingId);
  const scaleIdx = Math.floor(clamp(progress * 5 + screenX * 3, 0, pal.melodyScale.length - 0.01));
  const baseScaleHz = pal.melodyScale[scaleIdx] ?? pal.rootHz * 2;
  const chordHz = pal.chords[scaleIdx % pal.chords.length]?.[scaleIdx % 4] ?? pal.rootHz;
  const pan = clamp((screenX - 0.5) * 1.45 + variation.panJitter, -0.84, 0.84);

  const pickLayer = (): OrganicFoleyLayer => {
    if (cue === "bloom") return "felt_bloom";
    if (cue === "creak") return "wood_creak";
    if (cue === "rain") return "rain_linen";
    if (cue === "water") return "water_ripple";
    if (cue === "echo") return "cave_ping";
    if (cue === "plug") return "switch_plug";
    if (cue === "press") return "print_block";
    if (cue === "brass") {
      if (interactionKind === "dial" || sceneId === "drifting_stop" || sceneId === "one_digit" || sceneId === "tide_ledger") {
        return "brass_detent";
      }
      if (sceneId === "unreliable_lighthouse" || sceneId === "local_gravity_garden") {
        return "glass_brass";
      }
      return "paper_wood";
    }
    if (cue === "brush") {
      if (sceneId === "local_gravity_garden") return "sea_pebble";
      return "paper_wood";
    }
    if (cue === "foghorn") return "felt_bloom";
    return "paper_wood";
  };

  const layer = pickLayer();
  const tb = variation.transientBalance;

  switch (layer) {
    case "paper_wood":
      return {
        layer,
        woodFreqHz: clamp((sceneId === "booked_floor" ? 310 : sceneId === "peeled_number" ? 285 : 355) * variation.pitchRatio, 260, 520),
        harmonicHz: baseScaleHz * variation.pitchRatio,
        overtoneRatio: 2,
        transientHz: clamp((interactionKind === "trace" ? 1320 : 980) * variation.filterScale, 480, 2200),
        transientQ: interactionKind === "trace" ? 1.8 : 2.1,
        attackSec: 0.006 * variation.attackScale,
        durationSec: 0.24 * variation.decayScale,
        paperMix: 0.072 * tb,
        woodMix: 0.088 * (2 - tb * 0.65),
        tonalMix: 0.032,
        glassMix: 0.008,
        pebbleMix: 0,
        hallSend: 0.34,
        caveSend: 0.08,
        tapeSend: 0.14,
        pan,
      };
    case "brass_detent":
      return {
        layer,
        woodFreqHz: clamp(410 * variation.pitchRatio, 260, 520),
        harmonicHz: baseScaleHz * variation.pitchRatio,
        overtoneRatio: 2.76,
        transientHz: clamp(2150 * variation.filterScale, 1200, 3200),
        transientQ: 3.4,
        attackSec: 0.003 * variation.attackScale,
        durationSec: 0.19 * variation.decayScale,
        paperMix: 0.022 * tb,
        woodMix: 0.052,
        tonalMix: 0.026,
        glassMix: 0.044 * (2 - tb * 0.65),
        pebbleMix: 0.018,
        hallSend: 0.36,
        caveSend: 0.08,
        tapeSend: 0.16,
        pan,
      };
    case "glass_brass":
      return {
        layer,
        woodFreqHz: clamp(380 * variation.pitchRatio, 260, 520),
        harmonicHz: baseScaleHz * 1.5 * variation.pitchRatio,
        overtoneRatio: 2.42,
        transientHz: clamp(2480 * variation.filterScale, 1400, 3400),
        transientQ: 3.8,
        attackSec: 0.005 * variation.attackScale,
        durationSec: 0.42 * variation.decayScale,
        paperMix: 0.018,
        woodMix: 0.026,
        tonalMix: 0.034,
        glassMix: 0.054 * tb,
        pebbleMix: 0.024,
        hallSend: 0.56,
        caveSend: 0.24,
        tapeSend: 0.28,
        pan,
      };
    case "sea_pebble":
      return {
        layer,
        woodFreqHz: clamp(445 * variation.pitchRatio, 260, 520),
        harmonicHz: baseScaleHz * variation.pitchRatio,
        overtoneRatio: 2.0,
        transientHz: clamp(1680 * variation.filterScale, 900, 2600),
        transientQ: 2.6,
        attackSec: 0.003 * variation.attackScale,
        durationSec: 0.28 * variation.decayScale,
        paperMix: 0.012,
        woodMix: 0.032,
        tonalMix: 0.028,
        glassMix: 0.024,
        pebbleMix: 0.095 * tb,
        hallSend: 0.48,
        caveSend: 0.28,
        tapeSend: 0.22,
        pan,
      };
    case "water_ripple":
      return {
        layer,
        woodFreqHz: clamp(315 * variation.pitchRatio, 260, 520),
        harmonicHz: baseScaleHz * variation.pitchRatio,
        overtoneRatio: 1.5,
        transientHz: clamp(1180 * variation.filterScale, 680, 1950),
        transientQ: 2.4,
        attackSec: 0.012 * variation.attackScale,
        durationSec: 0.46 * variation.decayScale,
        paperMix: 0.016,
        woodMix: 0.018,
        tonalMix: 0.044,
        glassMix: 0.036,
        pebbleMix: 0.072 * tb,
        hallSend: 0.52,
        caveSend: 0.34,
        tapeSend: 0.28,
        pan,
      };
    case "rain_linen":
      return {
        layer,
        woodFreqHz: clamp(295 * variation.pitchRatio, 260, 520),
        harmonicHz: baseScaleHz * 1.5 * variation.pitchRatio,
        overtoneRatio: 2.0,
        transientHz: clamp(1520 * variation.filterScale, 820, 2500),
        transientQ: 1.65,
        attackSec: 0.009 * variation.attackScale,
        durationSec: 0.32 * variation.decayScale,
        paperMix: 0.056 * tb,
        woodMix: 0.018,
        tonalMix: 0.022,
        glassMix: 0.038,
        pebbleMix: 0.048,
        hallSend: 0.48,
        caveSend: 0.22,
        tapeSend: 0.2,
        pan,
      };
    case "wood_creak":
      return {
        layer,
        woodFreqHz: clamp(268 * variation.pitchRatio, 260, 520),
        harmonicHz: chordHz * variation.pitchRatio,
        overtoneRatio: 1.5,
        transientHz: clamp(680 * variation.filterScale, 380, 1200),
        transientQ: 3.1,
        attackSec: 0.048 * variation.attackScale,
        durationSec: 0.52 * variation.decayScale,
        paperMix: 0.028,
        woodMix: 0.095 * tb,
        tonalMix: 0.018,
        glassMix: 0,
        pebbleMix: 0,
        hallSend: 0.42,
        caveSend: 0.28,
        tapeSend: 0.16,
        pan,
      };
    case "switch_plug":
      return {
        layer,
        woodFreqHz: clamp(465 * variation.pitchRatio, 260, 520),
        harmonicHz: baseScaleHz * variation.pitchRatio,
        overtoneRatio: 2.756,
        transientHz: clamp(2050 * variation.filterScale, 1200, 3100),
        transientQ: 3.0,
        attackSec: 0.003 * variation.attackScale,
        durationSec: 0.2 * variation.decayScale,
        paperMix: 0.034,
        woodMix: 0.072,
        tonalMix: 0.02,
        glassMix: 0.058 * tb,
        pebbleMix: 0.022,
        hallSend: 0.26,
        caveSend: 0.05,
        tapeSend: 0.14,
        pan,
      };
    case "print_block":
      return {
        layer,
        woodFreqHz: clamp(275 * variation.pitchRatio, 260, 520),
        harmonicHz: chordHz * variation.pitchRatio,
        overtoneRatio: 1.5,
        transientHz: clamp(740 * variation.filterScale, 420, 1300),
        transientQ: 1.9,
        attackSec: 0.005 * variation.attackScale,
        durationSec: 0.22 * variation.decayScale,
        paperMix: 0.058 * tb,
        woodMix: 0.105,
        tonalMix: 0.022,
        glassMix: 0.008,
        pebbleMix: 0,
        hallSend: 0.34,
        caveSend: 0.08,
        tapeSend: 0.1,
        pan,
      };
    case "cave_ping":
      return {
        layer,
        woodFreqHz: clamp(335 * variation.pitchRatio, 260, 520),
        harmonicHz: baseScaleHz * variation.pitchRatio,
        overtoneRatio: 2.0,
        transientHz: clamp(1280 * variation.filterScale, 760, 2100),
        transientQ: 2.8,
        attackSec: 0.01 * variation.attackScale,
        durationSec: 0.68 * variation.decayScale,
        paperMix: 0.016,
        woodMix: 0.024,
        tonalMix: 0.048,
        glassMix: 0.052 * tb,
        pebbleMix: 0.044,
        hallSend: 0.38,
        caveSend: 0.72,
        tapeSend: 0.38,
        pan,
      };
    default:
      return {
        layer: "felt_bloom",
        woodFreqHz: clamp(325 * variation.pitchRatio, 260, 520),
        harmonicHz: baseScaleHz * variation.pitchRatio,
        overtoneRatio: 1.5,
        transientHz: clamp(920 * variation.filterScale, 520, 1650),
        transientQ: 1.4,
        attackSec: 0.016 * variation.attackScale,
        durationSec: 1.45 * variation.decayScale,
        paperMix: 0.036,
        woodMix: 0.046 * tb,
        tonalMix: 0.054,
        glassMix: 0.028,
        pebbleMix: 0,
        hallSend: 0.56,
        caveSend: 0.28,
        tapeSend: 0.34,
        pan,
      };
  }
}

/** Reassuring cotton-paper brush + muffled wooden knock for off-target taps (zero error buzz!). */
export function computeOffTargetNudgePlan(
  screenX: number,
  actId: ActId,
  endingId: EndingId | null,
  variation: OrganicVariation,
  ambientIntensity: number,
  muted: boolean,
): OffTargetNudgePlan {
  const intensity = clamp(ambientIntensity, 0, 1);
  const pan = clamp((screenX - 0.5) * 1.5 + variation.panJitter, -0.82, 0.82);
  if (muted || intensity <= 0.0001) {
    return {
      active: false,
      brushGain: 0,
      knockGain: 0,
      knockFreqHz: 255,
      ghostHarmonicHz: 293.66,
      ghostGain: 0,
      pan,
    };
  }
  const pal = resolveHarmonicPalette(actId, endingId);
  const idx = Math.floor(clamp(screenX, 0, 0.99) * pal.melodyScale.length);
  const ghostHarmonicHz = (pal.melodyScale[idx] ?? pal.rootHz * 2) * variation.pitchRatio;
  return {
    active: true,
    brushGain: 0.046 * variation.transientBalance * intensity,
    knockGain: 0.052 * (2 - variation.transientBalance * 0.65) * intensity,
    knockFreqHz: clamp(248 * variation.pitchRatio, 210, 315),
    ghostHarmonicHz,
    ghostGain: 0.015 * intensity,
    pan,
  };
}

/** Subtle bowed-glass / acoustic string harmonic sigh when hovering near an interactive subject. */
export function computeProximitySighPlan(
  proximity: number,
  screenX: number,
  dragging: boolean,
  actId: ActId,
  endingId: EndingId | null,
  ambientIntensity: number,
  muted: boolean,
): ProximitySighPlan {
  const intensity = clamp(ambientIntensity, 0, 1);
  const p = clamp(proximity, 0, 1);
  const pan = clamp((screenX - 0.5) * 1.6, -0.82, 0.82);
  if (muted || intensity <= 0.0001 || p <= 0.1) {
    return {
      active: false,
      gain: 0,
      airGain: 0,
      baseHz: 293.66,
      fifthHz: 440.0,
      filterHz: 420,
      pan,
    };
  }
  const pal = resolveHarmonicPalette(actId, endingId);
  const curve = Math.pow((p - 0.1) / 0.9, 1.45);
  const lift = dragging ? 0.022 : 0.015;
  const baseHz = pal.susChord[0] ?? pal.rootHz * 2;
  const fifthHz = pal.susChord[2] ?? baseHz * 1.5;
  return {
    active: true,
    gain: curve * lift * intensity,
    airGain: curve * (dragging ? 0.01 : 0.0065) * intensity,
    baseHz: baseHz * (1 + p * 0.0025),
    fifthHz: fifthHz * (dragging ? 1.002 : 1),
    filterHz: 420 + p * 1050 + (dragging ? 280 : 0),
    pan,
  };
}

/** Organic transition gust plan: coastal breeze breath + linen/paper flutter + distant creak + chord release. */
export function computeTransitionGustPlan(
  gustStrength: number,
  dirX: number,
  actChanged: boolean,
  ambientIntensity: number,
  muted: boolean,
): TransitionGustPlan {
  const intensity = clamp(ambientIntensity, 0, 1);
  const s = clamp(gustStrength, 0, 1);
  if (muted || intensity <= 0.0001 || s <= 0.01) {
    return {
      active: false,
      breezeGain: 0,
      paperFlutterGain: 0,
      creakGain: 0,
      chordGain: 0,
      durationSec: 0,
      panStart: 0,
      panEnd: 0,
      playCreak: false,
      playChord: false,
    };
  }
  const d = dirX >= 0 ? 1 : -1;
  return {
    active: true,
    breezeGain: clamp((0.032 + s * 0.042) * intensity, 0, 0.09),
    paperFlutterGain: clamp((0.026 + s * 0.038) * intensity, 0, 0.08),
    creakGain: actChanged ? 0.034 * intensity : s >= 0.9 ? 0.018 * intensity : 0,
    chordGain: actChanged ? 0.028 * intensity : s >= 0.72 ? 0.018 * intensity : 0,
    durationSec: actChanged ? 1.85 : 0.95 + s * 0.45,
    panStart: clamp(-0.55 * d, -0.75, 0.75),
    panEnd: clamp(0.55 * d, -0.75, 0.75),
    playCreak: actChanged || s >= 0.9,
    playChord: actChanged || s >= 0.72,
  };
}

/** Whisper-soft cotton sketchbook page-turn rustle for menu open/close/tab/setting toggles. */
export function computeMenuFoleyPlan(
  action: MenuFoleyAction,
  variation: OrganicVariation,
  ambientIntensity: number,
  muted: boolean,
): MenuFoleyPlan {
  const intensity = clamp(ambientIntensity, 0, 1);
  if (muted || intensity <= 0.0001) {
    return { active: false, rustleGain: 0, woodGain: 0, filterHz: 900, durationSec: 0, pan: 0 };
  }
  if (action === "toggle") {
    return {
      active: true,
      rustleGain: 0.028 * variation.transientBalance * intensity,
      woodGain: 0.042 * intensity,
      filterHz: clamp(1350 * variation.filterScale, 750, 2200),
      durationSec: 0.14 * variation.decayScale,
      pan: clamp(0.18 + variation.panJitter, -0.6, 0.6),
    };
  }
  return {
    active: true,
    rustleGain: (action === "open" ? 0.056 : action === "close" ? 0.044 : 0.038) * variation.transientBalance * intensity,
    woodGain: (action === "open" ? 0.032 : 0.022) * intensity,
    filterHz: clamp((action === "open" ? 1180 : action === "close" ? 860 : 1420) * variation.filterScale, 600, 2200),
    durationSec: (action === "tab" ? 0.19 : 0.27) * variation.decayScale,
    pan: clamp((action === "open" ? -0.35 : action === "close" ? 0.32 : 0.08) + variation.panJitter, -0.7, 0.7),
  };
}
