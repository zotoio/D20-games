import { clamp01, SeededRng, hashString } from "@demos/core";

/** Sheets of fractal that lie over each other. Each grows until it is past us, and by then a new one has come up behind it. */
export const LAYERS = 4;
/** How many times bigger a sheet is when it goes than when it came, as a power of e. */
export const SPAN = 4.2;

/** One sheet, ready for a shader or for `sampleField`. */
export interface FractalLayer {
  /** What is taken away after each fold. It decides the shape more than anything else. */
  cx: number;
  cy: number;
  /** Mirrors round the middle. */
  fold: number;
  /** Radians the sheet is turned by. */
  turn: number;
  /** Size of the window on the sheet. It falls as we go in. */
  scale: number;
  /** 0 to 1. All the weights together are always 1. */
  weight: number;
  /** 0 to 1, for a game to colour it by. */
  hue: number;
}

/** What a game may say about the sheet that comes up `generation`th. */
export interface LayerLook {
  fold: number;
  hue: number;
}

export const blankLayer = (): FractalLayer => ({ cx: 0.7, cy: 0.5, fold: 6, turn: 0, scale: 1, weight: 0, hue: 0 });

/**
 * The sheets at a depth, where 1 is the time between two new ones. It is a function of seed and depth alone, so a zoom can
 * run for ever, start anywhere and be played again. A sheet's shape only changes while its weight is 0.
 */
export function layersAt(seed: number, depth: number, look?: (generation: number) => LayerLook, out: FractalLayer[] = Array.from({ length: LAYERS }, blankLayer)): FractalLayer[] {
  const at = Number.isFinite(depth) ? Math.max(0, depth) : 0;
  for (let i = 0; i < LAYERS; i++) {
    const t = (at + i) / LAYERS;
    const life = Math.floor(t);
    const k = clamp01(t - life);
    const generation = life * LAYERS + (LAYERS - 1 - i);
    const rng = new SeededRng(hashString(`${seed}/${generation}`));
    const layer = out[i]!;
    const own = look?.(generation);
    layer.cx = rng.range(0.52, 0.94);
    layer.cy = rng.range(0.34, 0.86);
    layer.fold = own?.fold ?? rng.int(3, 9);
    layer.turn = rng.range(0, Math.PI * 2) + (rng.chance(0.5) ? 1 : -1) * k * 0.9;
    layer.hue = own?.hue ?? rng.next();
    layer.scale = Math.exp(SPAN * (0.32 - k));
    // Squared sines a quarter of a turn apart add up to the same everywhere.
    layer.weight = (Math.sin(Math.PI * k) ** 2 * 2) / LAYERS;
  }
  return out;
}
