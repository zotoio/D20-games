/**
 * Colour planned in Munsell terms: hue on a wheel of 100 steps, value 0 to 10, chroma from grey upwards.
 * Neutral greys use `N <value>/` notation (e.g. `N 1.5/`).
 * Conversion goes through CIELAB with a hue table, close enough for harmony work and free of lookup files.
 */
export interface Munsell {
  /** 0 to 100 round the wheel. 5R is 5, 5YR is 15, and so on. */
  h: number;
  v: number;
  c: number;
}

export type Rgb = [r: number, g: number, b: number];

const FAMILIES = ["R", "YR", "Y", "GY", "G", "BG", "B", "PB", "P", "RP"] as const;
/** CIELAB hue angle, in degrees, at the 5 of each family. Rises by a full turn over the wheel. */
const ANGLES = [27, 60, 90, 122, 163, 200, 236, 276, 316, 352] as const;

const CHROMATIC_RE = /^(\d+(?:\.\d+)?)(R|YR|Y|GY|G|BG|B|PB|P|RP) (\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/;
const NEUTRAL_RE = /^N (\d+(?:\.\d+)?)\/(?:0(?:\.0+)?)?$/;

/** Reads notation such as `5PB 4/10`, `10YR 7.4/10`, or neutral `N 1.5/`. */
export function munsell(notation: string): Munsell {
  const trimmed = notation.trim();
  const neutral = NEUTRAL_RE.exec(trimmed);
  if (neutral) {
    const v = Number(neutral[1]);
    if (v < 0 || v > 10) throw new Error(`Munsell value out of 0..10 range: ${notation}`);
    return { h: 0, v, c: 0 };
  }
  const match = CHROMATIC_RE.exec(trimmed);
  if (!match) throw new Error(`Not a Munsell colour: ${notation}`);
  const step = Number(match[1]);
  const v = Number(match[3]);
  const c = Number(match[4]);
  if (step < 0 || step > 10) throw new Error(`Munsell hue step out of 0..10 range: ${notation}`);
  if (v < 0 || v > 10) throw new Error(`Munsell value out of 0..10 range: ${notation}`);
  const familyIndex = FAMILIES.indexOf(match[2] as (typeof FAMILIES)[number]);
  return { h: (familyIndex * 10 + step) % 100, v, c };
}

/** True when a string parses as valid Munsell notation. */
export function isMunsell(notation: string): boolean {
  try {
    munsell(notation);
    return true;
  } catch {
    return false;
  }
}

/** Interpolates along the short side of the hue wheel so blends stay vivid and never pass through mud. */
export function mixMunsell(a: Munsell, b: Munsell, t: number): Munsell {
  if (a.c === 0 && b.c === 0) return { h: 0, v: a.v + (b.v - a.v) * t, c: 0 };
  if (a.c === 0) return { h: b.h, v: a.v + (b.v - a.v) * t, c: b.c * t };
  if (b.c === 0) return { h: a.h, v: a.v + (b.v - a.v) * t, c: a.c * (1 - t) };
  const turn = ((b.h - a.h + 150) % 100) - 50;
  return { h: (a.h + turn * t + 100) % 100, v: a.v + (b.v - a.v) * t, c: a.c + (b.c - a.c) * t };
}

/** Rotates a Munsell colour round the 100-step hue wheel (50 = complement). */
export const turnMunsell = (m: Munsell, steps: number): Munsell => ({
  ...m,
  h: (((m.h + steps) % 100) + 100) % 100,
});

function labHue(h: number): number {
  const at = (h - 5 + 100) / 10;
  const i = Math.floor(at);
  const from = ANGLES[i % 10]! + 360 * Math.floor(i / 10);
  const to = ANGLES[(i + 1) % 10]! + 360 * Math.floor((i + 1) / 10);
  return ((from + (to - from) * (at - i)) * Math.PI) / 180;
}

const unlab = (t: number): number => (t > 6 / 29 ? t * t * t : 3 * (6 / 29) * (6 / 29) * (t - 4 / 29));

function linearFromLch(l: number, c: number, hue: number): Rgb {
  const fy = (l + 16) / 116;
  const x = 0.95047 * unlab(fy + (c * Math.cos(hue)) / 500);
  const y = unlab(fy);
  const z = 1.08883 * unlab(fy - (c * Math.sin(hue)) / 200);
  return [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  ];
}

/** Linear sRGB. Out-of-gamut chroma is gently pulled in while preserving hue and value. */
export function toLinear(m: Munsell, out: Rgb = [0, 0, 0]): Rgb {
  const hue = labHue(m.h);
  let c = m.c * 5.3;
  let rgb = linearFromLch(m.v * 10, c, hue);
  for (let i = 0; i < 24 && rgb.some((v) => v < -0.0005 || v > 1.0005); i++) {
    c *= 0.93;
    rgb = linearFromLch(m.v * 10, c, hue);
  }
  for (let i = 0; i < 3; i++) out[i] = Math.min(1, Math.max(0, rgb[i]!));
  return out;
}

function srgbChannel(linearValue: number): number {
  const encoded = linearValue <= 0.0031308 ? 12.92 * linearValue : 1.055 * linearValue ** (1 / 2.4) - 0.055;
  return Math.round(255 * Math.min(1, Math.max(0, encoded)));
}

/** Converts a Munsell colour to `#rrggbb` sRGB hex. */
export function toHex(m: Munsell): string {
  return `#${toLinear(m)
    .map((v) => srgbChannel(v).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** Converts a Munsell colour to CSS `rgba(r, g, b, alpha)`. */
export function toRgba(m: Munsell, alpha: number): string {
  const [r, g, b] = toLinear(m).map(srgbChannel);
  return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, alpha))})`;
}

/** WCAG 2.1 relative luminance in `[0, 1]`. */
export function relativeLuminance(m: Munsell): number {
  const [r, g, b] = toLinear(m);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio in `[1, 21]`. */
export function contrastRatio(a: Munsell, b: Munsell): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}
