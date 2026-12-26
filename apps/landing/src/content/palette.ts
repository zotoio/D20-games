import { type Munsell, munsell, toHex, toRgba } from "@demos/core";

export interface PaletteToken {
  cssVar: string;
  label: string;
  role: string;
  notation: string;
  color: Munsell;
  hex: string;
}

/**
 * Split-complementary Munsell harmony:
 * - Atmospheric Indigo-Slate anchor (`5PB`, hue 75) at low value & low chroma for quiet, luminous canvases
 * - Warm Alabaster ink (`5Y`, hue 25) at high value & trace chroma for crisp editorial legibility
 * - Burnished Amber-Gold (`10YR`, hue 20) as the exact Munsell complement of `5PB` for primary CTAs
 * - Verdigris Teal (`2.5BG`, hue 52.5) and Terracotta Coral (`7.5R`, hue 7.5) for semantic accents
 */
const RAW_TOKENS = [
  { cssVar: "--bg-void", label: "Void Slate", role: "Page canvas", notation: "5PB 1.0/1.2" },
  { cssVar: "--bg-surface", label: "Studio Surface", role: "Cards & theater frames", notation: "5PB 1.6/1.4" },
  { cssVar: "--bg-elevated", label: "Elevated Well", role: "Prompt blocks & drawers", notation: "5PB 2.2/1.6" },
  { cssVar: "--bg-subtle", label: "Interactive Hover", role: "Pills & active hover", notation: "5PB 2.8/1.8" },
  { cssVar: "--border-subtle", label: "Hairline Rule", role: "Architectural dividers", notation: "5PB 3.5/1.8" },
  { cssVar: "--border-strong", label: "Focused Edge", role: "Active frames & focus", notation: "5PB 5.0/2.4" },
  { cssVar: "--ink-primary", label: "Warm Ivory", role: "Primary headings & copy", notation: "5Y 9.3/0.4" },
  { cssVar: "--ink-secondary", label: "Cool Silver", role: "Body & descriptions", notation: "5PB 7.6/1.2" },
  { cssVar: "--ink-muted", label: "Drafting Slate", role: "Metadata & captions", notation: "5PB 6.6/1.2" },
  { cssVar: "--accent-gold", label: "Burnished Gold", role: "Primary action & D20 mark", notation: "10YR 7.4/10" },
  { cssVar: "--accent-gold-hover", label: "Corona Gold", role: "CTA hover state", notation: "10YR 8.1/11" },
  { cssVar: "--accent-gold-ink", label: "Obsidian Ink", role: "Text on gold buttons", notation: "5PB 1.1/1.4" },
  { cssVar: "--accent-teal", label: "Verdigris Teal", role: "Live status & audio/copy", notation: "2.5BG 7.0/7" },
  { cssVar: "--accent-coral", label: "Terracotta Coral", role: "Checkpoints & warnings", notation: "7.5R 6.4/9" },
] as const;

export const PALETTE_TOKENS: readonly PaletteToken[] = RAW_TOKENS.map((t) => {
  const color = munsell(t.notation);
  return { ...t, color, hex: toHex(color) };
});

export const PALETTE_BY_VAR: Readonly<Record<string, PaletteToken>> = Object.fromEntries(
  PALETTE_TOKENS.map((t) => [t.cssVar, t]),
);

/** Curated six-chip Munsell colophon displayed in the studio footer. */
export const COLOPHON_SWATCHES: readonly PaletteToken[] = [
  "--bg-void",
  "--bg-surface",
  "--ink-primary",
  "--accent-gold",
  "--accent-teal",
  "--accent-coral",
].map((v) => PALETTE_BY_VAR[v]!);

/** Writes computed Munsell CSS custom properties onto the document root element. */
export function applyMunsellPalette(root: HTMLElement): void {
  for (const token of PALETTE_TOKENS) {
    root.style.setProperty(token.cssVar, token.hex);
  }
  const gold = PALETTE_BY_VAR["--accent-gold"]!.color;
  const teal = PALETTE_BY_VAR["--accent-teal"]!.color;
  const coral = PALETTE_BY_VAR["--accent-coral"]!.color;
  const surface = PALETTE_BY_VAR["--bg-surface"]!.color;

  root.style.setProperty("--accent-gold-soft", toRgba(gold, 0.14));
  root.style.setProperty("--accent-gold-ring", toRgba(gold, 0.42));
  root.style.setProperty("--accent-teal-soft", toRgba(teal, 0.14));
  root.style.setProperty("--accent-coral-soft", toRgba(coral, 0.14));
  root.style.setProperty("--glass-surface", toRgba(surface, 0.84));
}

/** Computes accent hex and translucent wash variables for a game card from its Munsell notations. */
export function gameAccentColors(accentNotation: string, secondaryNotation: string): {
  primary: string;
  primarySoft: string;
  primaryEdge: string;
  secondary: string;
  secondarySoft: string;
} {
  const p = munsell(accentNotation);
  const s = munsell(secondaryNotation);
  return {
    primary: toHex(p),
    primarySoft: toRgba(p, 0.13),
    primaryEdge: toRgba(p, 0.42),
    secondary: toHex(s),
    secondarySoft: toRgba(s, 0.12),
  };
}
