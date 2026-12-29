import { type Munsell, type Rgb, mixMunsell, munsell, toHex, toLinear, toRgba } from "@demos/core";

export type EmotionalState = "overbooked" | "dissociated" | "unspoken_storm" | "grounded";

export const EMOTIONAL_STATES: readonly EmotionalState[] = [
  "overbooked",
  "dissociated",
  "unspoken_storm",
  "grounded",
] as const;

export interface EmotionPalette {
  readonly id: EmotionalState;
  readonly label: string;
  readonly subtitle: string;
  readonly paper: Munsell;
  readonly ink: Munsell;
  readonly inkMuted: Munsell;
  readonly washPrimary: Munsell;
  readonly washSecondary: Munsell;
  readonly accent: Munsell;
  readonly danger: Munsell;
  readonly vignette: number;
  readonly inkJitter: number;
  readonly fogDensity: number;
  readonly rainAmount: number;
  readonly bloomWarmth: number;
}

export const PALETTES: Readonly<Record<EmotionalState, EmotionPalette>> = {
  overbooked: {
    id: "overbooked",
    label: "Overbooked",
    subtitle: "Tight margins, graphite & slate",
    paper: munsell("5Y 9.0/1.0"),
    ink: munsell("5PB 2.0/1.2"),
    inkMuted: munsell("5PB 4.4/1.6"),
    washPrimary: munsell("5PB 5.2/4.6"),
    washSecondary: munsell("N 6.4/"),
    accent: munsell("5PB 4.2/5.4"),
    danger: munsell("5YR 4.6/6.0"),
    vignette: 0.62,
    inkJitter: 1.35,
    fogDensity: 0.28,
    rainAmount: 0.08,
    bloomWarmth: 0.14,
  },
  dissociated: {
    id: "dissociated",
    label: "Drifting",
    subtitle: "Washed sea-fog & soft edges",
    paper: munsell("5BG 8.8/0.9"),
    ink: munsell("5BG 2.6/1.4"),
    inkMuted: munsell("5BG 5.0/1.8"),
    washPrimary: munsell("5BG 6.0/4.0"),
    washSecondary: munsell("5B 7.0/2.6"),
    accent: munsell("5BG 4.6/4.6"),
    danger: munsell("5PB 4.0/4.5"),
    vignette: 0.34,
    inkJitter: 0.65,
    fogDensity: 0.78,
    rainAmount: 0.12,
    bloomWarmth: 0.22,
  },
  unspoken_storm: {
    id: "unspoken_storm",
    label: "Unspoken Storm",
    subtitle: "Iron-indigo & ochre rain",
    paper: munsell("2.5Y 8.3/1.1"),
    ink: munsell("5PB 1.8/1.6"),
    inkMuted: munsell("5PB 4.0/2.2"),
    washPrimary: munsell("5PB 3.6/4.4"),
    washSecondary: munsell("5YR 5.4/6.2"),
    accent: munsell("5YR 5.0/6.4"),
    danger: munsell("5R 4.2/6.2"),
    vignette: 0.72,
    inkJitter: 1.15,
    fogDensity: 0.56,
    rainAmount: 0.85,
    bloomWarmth: 0.26,
  },
  grounded: {
    id: "grounded",
    label: "Grounded",
    subtitle: "Sunlit parchment, sage & terracotta",
    paper: munsell("10YR 9.2/1.4"),
    ink: munsell("5YR 2.2/1.0"),
    inkMuted: munsell("5YR 4.5/1.8"),
    washPrimary: munsell("5GY 5.8/4.6"),
    washSecondary: munsell("2.5YR 5.8/5.6"),
    accent: munsell("5GY 4.6/5.2"),
    danger: munsell("5YR 4.8/6.8"),
    vignette: 0.22,
    inkJitter: 0.32,
    fogDensity: 0.14,
    rainAmount: 0.0,
    bloomWarmth: 0.84,
  },
};

export interface BlendedAtmosphere {
  paperHex: string;
  inkHex: string;
  inkMutedHex: string;
  washPrimaryHex: string;
  washSecondaryHex: string;
  accentHex: string;
  dangerHex: string;
  paperRgb: Rgb;
  washPrimaryRgb: Rgb;
  washSecondaryRgb: Rgb;
  inkRgb: Rgb;
  washPrimaryRgba: (alpha: number) => string;
  washSecondaryRgba: (alpha: number) => string;
  inkRgba: (alpha: number) => string;
  accentRgba: (alpha: number) => string;
  dangerRgba: (alpha: number) => string;
  vignette: number;
  inkJitter: number;
  fogDensity: number;
  rainAmount: number;
  bloomWarmth: number;
}

const HC_PAPER = munsell("5Y 9.7/0.4");
const HC_INK = munsell("N 0.8/");
const HC_INK_MUTED = munsell("N 2.8/");

export function blendAtmosphere(
  from: EmotionPalette,
  to: EmotionPalette,
  t: number,
  highContrast: boolean,
  reducedMotion: boolean,
): BlendedAtmosphere {
  const k = Math.max(0, Math.min(1, t));
  const paper = highContrast ? HC_PAPER : mixMunsell(from.paper, to.paper, k);
  const ink = highContrast ? HC_INK : mixMunsell(from.ink, to.ink, k);
  const inkMuted = highContrast ? HC_INK_MUTED : mixMunsell(from.inkMuted, to.inkMuted, k);
  const washPrimary = mixMunsell(from.washPrimary, to.washPrimary, k);
  const washSecondary = mixMunsell(from.washSecondary, to.washSecondary, k);
  const accent = mixMunsell(from.accent, to.accent, k);
  const danger = mixMunsell(from.danger, to.danger, k);
  const lerp = (a: number, b: number) => a + (b - a) * k;
  const jitter = lerp(from.inkJitter, to.inkJitter) * (reducedMotion ? 0.15 : 1);

  return {
    paperHex: toHex(paper),
    inkHex: toHex(ink),
    inkMutedHex: toHex(inkMuted),
    washPrimaryHex: toHex(washPrimary),
    washSecondaryHex: toHex(washSecondary),
    accentHex: toHex(accent),
    dangerHex: toHex(danger),
    paperRgb: toLinear(paper),
    washPrimaryRgb: toLinear(washPrimary),
    washSecondaryRgb: toLinear(washSecondary),
    inkRgb: toLinear(ink),
    washPrimaryRgba: (a) => toRgba(washPrimary, a),
    washSecondaryRgba: (a) => toRgba(washSecondary, a),
    inkRgba: (a) => toRgba(ink, a),
    accentRgba: (a) => toRgba(accent, a),
    dangerRgba: (a) => toRgba(danger, a),
    vignette: lerp(from.vignette, to.vignette) * (highContrast ? 0.45 : 1),
    inkJitter: jitter,
    fogDensity: lerp(from.fogDensity, to.fogDensity) * (highContrast ? 0.45 : 1),
    rainAmount: lerp(from.rainAmount, to.rainAmount) * (reducedMotion ? 0.35 : 1),
    bloomWarmth: lerp(from.bloomWarmth, to.bloomWarmth),
  };
}
