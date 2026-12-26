import type { FractalLayer } from "./zoom.ts";

/** Folds done at each point. */
export const FOLDS = 9;
/** Nothing is ever divided by less than this. */
export const LEAST = 1e-4;

/** What the shader sees at one point, both 0 to 1: `glow` fills the shapes, `edge` draws their outlines. */
export interface Sample {
  glow: number;
  edge: number;
}

/** The same sums as `fractalSheet` in glsl.ts, for tests and for rules that want to know what is at a point. */
export function sampleSheet(x: number, y: number, layer: FractalLayer): Sample {
  const r = Math.hypot(x, y) * layer.scale;
  const cut = Math.PI / Math.max(1, layer.fold);
  const a = Math.atan2(y, r > 0 || x !== 0 ? x : 1) + layer.turn;
  const m = Math.abs((((a % (2 * cut)) + 2 * cut) % (2 * cut)) - cut);
  let [zx, zy] = [Math.cos(m) * r, Math.sin(m) * r];
  let glow = 0;
  let near = 1e3;
  for (let i = 0; i < FOLDS; i++) {
    const d = Math.max(zx * zx + zy * zy, LEAST);
    zx = Math.abs(zx) / d - layer.cx;
    zy = Math.abs(zy) / d - layer.cy;
    const l = Math.hypot(zx, zy);
    glow += Math.exp(-3.2 * l);
    near = Math.min(near, Math.abs(l - 0.5));
  }
  return { glow: Math.min(1, glow / 3.5), edge: Math.exp(-14 * near) };
}

/** All the sheets together. */
export function sampleField(x: number, y: number, layers: readonly FractalLayer[]): Sample {
  const out = { glow: 0, edge: 0 };
  for (const l of layers) {
    if (l.weight <= 0) continue;
    const s = sampleSheet(x, y, l);
    out.glow += s.glow * l.weight;
    out.edge += s.edge * l.weight;
  }
  return out;
}
