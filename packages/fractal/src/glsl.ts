import { FOLDS, LEAST } from "./field.ts";
import { type FractalLayer, LAYERS } from "./zoom.ts";

const f = (n: number) => (Number.isInteger(n) ? `${n}.` : String(n));

/**
 * The zoom for a fragment shader. `fractalZoom(p)` gives the glow, the edge and the hue at a point, each 0 to 1.
 * Fill the two uniforms with `packLayers`. No step can divide by zero or take the angle of nothing.
 */
export const FRACTAL_GLSL = /* glsl */ `
uniform vec4 uSheetA[${LAYERS}];
uniform vec4 uSheetB[${LAYERS}];
vec2 fractalSheet(vec2 p, vec4 a, vec4 b) {
  float r = length(p) * b.x;
  float cut = 3.14159265 / max(1., a.z);
  float turn = atan(p.y, abs(p.x) + abs(p.y) > 1e-6 ? p.x : 1.) + a.w;
  float m = abs(mod(turn, 2. * cut) - cut);
  vec2 z = vec2(cos(m), sin(m)) * r;
  float glow = 0., near = 1e3;
  for (int i = 0; i < ${FOLDS}; i++) {
    z = abs(z) / max(dot(z, z), ${f(LEAST)}) - a.xy;
    float l = length(z);
    glow += exp(-3.2 * l);
    near = min(near, abs(l - .5));
  }
  return vec2(min(1., glow / 3.5), exp(-14. * near));
}
vec3 fractalZoom(vec2 p) {
  vec3 o = vec3(0.);
  float all = 0.;
  for (int i = 0; i < ${LAYERS}; i++) {
    float w = uSheetB[i].y;
    if (w <= 0.) continue;
    vec2 s = fractalSheet(p, uSheetA[i], uSheetB[i]);
    o.xy += s * w;
    float k = (s.x + s.y + .05) * w;
    o.z += uSheetB[i].z * k;
    all += k;
  }
  o.z /= max(all, 1e-4);
  return o;
}`;

/** Writes the sheets into the arrays behind `uSheetA` and `uSheetB`, four numbers each. */
export function packLayers(layers: readonly FractalLayer[], a: Float32Array, b: Float32Array): void {
  layers.forEach((l, i) => {
    a.set([l.cx, l.cy, l.fold, l.turn], i * 4);
    b.set([l.scale, l.weight, l.hue, 0], i * 4);
  });
}
