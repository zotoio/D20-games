/**
 * Colour is planned in Munsell terms: hue on a wheel of 100 steps, value 0 to 10, chroma from grey upwards.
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

/** Reads notation such as `5PB 4/10`. */
export function munsell(notation: string): Munsell {
  const m = /^(\d+(?:\.\d+)?)(R|YR|Y|GY|G|BG|B|PB|P|RP) (\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(notation);
  if (!m) throw new Error(`Not a Munsell colour: ${notation}`);
  return { h: (FAMILIES.indexOf(m[2] as (typeof FAMILIES)[number]) * 10 + Number(m[1])) % 100, v: Number(m[3]), c: Number(m[4]) };
}

/** Halfway round the short side of the wheel, so a blend passes through real hues and never through mud. */
export function mixMunsell(a: Munsell, b: Munsell, t: number): Munsell {
  const turn = ((b.h - a.h + 150) % 100) - 50;
  return { h: (a.h + turn * t + 100) % 100, v: a.v + (b.v - a.v) * t, c: a.c + (b.c - a.c) * t };
}

export const turnMunsell = (m: Munsell, steps: number): Munsell => ({ ...m, h: (((m.h + steps) % 100) + 100) % 100 });

function labHue(h: number): number {
  const at = (h - 5 + 100) / 10;
  const i = Math.floor(at);
  const from = ANGLES[i % 10]! + 360 * Math.floor(i / 10);
  const to = ANGLES[(i + 1) % 10]! + 360 * Math.floor((i + 1) / 10);
  return ((from + (to - from) * (at - i)) * Math.PI) / 180;
}

const unlab = (t: number): number => (t > 6 / 29 ? t * t * t : 3 * (6 / 29) ** 2 * (t - 4 / 29));

function linear(l: number, c: number, hue: number): Rgb {
  const fy = (l + 16) / 116;
  const x = 0.95047 * unlab(fy + (c * Math.cos(hue)) / 500);
  const y = unlab(fy);
  const z = 1.08883 * unlab(fy - (c * Math.sin(hue)) / 200);
  return [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
}

/** Linear sRGB. Chroma the screen cannot show is given up; hue and value are kept. */
export function toLinear(m: Munsell, out: Rgb = [0, 0, 0]): Rgb {
  const hue = labHue(m.h);
  let c = m.c * 5.3;
  let rgb = linear(m.v * 10, c, hue);
  for (let i = 0; i < 24 && rgb.some((v) => v < -0.0005 || v > 1.0005); i++) rgb = linear(m.v * 10, (c *= 0.93), hue);
  for (let i = 0; i < 3; i++) out[i] = Math.min(1, Math.max(0, rgb[i]!));
  return out;
}

export function toHex(m: Munsell): string {
  return `#${toLinear(m)
    .map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0"))
    .join("")}`;
}
