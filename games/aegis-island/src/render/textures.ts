import * as THREE from "three";
import { clamp01, hash2, lerp, smoothstep } from "@demos/core";

/**
 * Procedural PBR surfaces. Each one packs into two textures so a triplanar material needs only
 * two samplers: `albedo` (sRGB, alpha = height) and `detail` (normal.xy, roughness, metalness).
 */
export interface Surface {
  albedo: Uint8Array;
  detail: Uint8Array;
  size: number;
}

interface Texel {
  h: number;
  r: number;
  g: number;
  b: number;
  rough: number;
  metal: number;
}

type SurfaceFn = (u: number, v: number, out: Texel) => void;

const fade = (t: number) => t * t * (3 - 2 * t);

/** Value noise that tiles over `period` cells. */
function tile(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  return lerp(lerp(hash2(x0, y0, seed), hash2(x1, y0, seed), fx), lerp(hash2(x0, y1, seed), hash2(x1, y1, seed), fx), fy);
}

function fbm(u: number, v: number, period: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tile(u, v, period, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

const cellOut = { f1: 0, f2: 0, id: 0 };
/** Tiling Worley noise: nearest and second-nearest distances in cell units. */
function cells(u: number, v: number, period: number, seed: number): typeof cellOut {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = (((ix + i) % period) + period) % period;
      const cy = (((iy + j) % period) + period) % period;
      const px = ix + i + 0.1 + 0.8 * hash2(cx, cy, seed) - x;
      const py = iy + j + 0.1 + 0.8 * hash2(cx, cy, seed + 5) - y;
      const d = px * px + py * py;
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash2(cx, cy, seed + 9);
      } else if (d < f2) f2 = d;
    }
  }
  cellOut.f1 = Math.sqrt(f1);
  cellOut.f2 = Math.sqrt(f2);
  cellOut.id = id;
  return cellOut;
}

const mix3 = (o: Texel, a: readonly number[], b: readonly number[], t: number) => {
  o.r = lerp(a[0]!, b[0]!, t);
  o.g = lerp(a[1]!, b[1]!, t);
  o.b = lerp(a[2]!, b[2]!, t);
};
const shade = (o: Texel, k: number) => {
  o.r *= k;
  o.g *= k;
  o.b *= k;
};

const SURFACES = {
  jungle(u: number, v: number, o: Texel) {
    const base = fbm(u, v, 6, 5, 11);
    const c = cells(u + 0.02 * base, v, 26, 21);
    const leaf = smoothstep(0.55, 0.1, c.f1) * (c.id > 0.35 ? 1 : 0);
    const id = c.id;
    const moss = smoothstep(0.42, 0.62, fbm(u, v, 9, 4, 31));
    mix3(o, [0.16, 0.115, 0.07], [0.15, 0.21, 0.07], moss);
    if (leaf > 0.05) {
      const dry = id > 0.72;
      const k = leaf * 0.75;
      o.r = lerp(o.r, dry ? 0.36 : 0.17, k);
      o.g = lerp(o.g, dry ? 0.25 : 0.26, k);
      o.b = lerp(o.b, dry ? 0.12 : 0.08, k);
    }
    o.h = base * 0.55 + leaf * 0.3 + moss * 0.15;
    shade(o, 0.72 + 0.5 * o.h);
    o.rough = lerp(0.95, 0.62, leaf * 0.7);
    o.metal = 0;
  },
  sand(u: number, v: number, o: Texel) {
    const warp = fbm(u, v, 5, 3, 41);
    const ripple = 0.5 + 0.5 * Math.sin((v * 22 + warp * 3.4) * Math.PI * 2);
    const grain = tile(u, v, 256, 43);
    o.h = ripple * 0.42 + warp * 0.4 + grain * 0.12;
    mix3(o, [0.5, 0.41, 0.29], [0.68, 0.58, 0.43], clamp01(o.h * 0.9 + (grain - 0.5) * 0.4));
    o.rough = 0.92 - grain * 0.08;
    o.metal = 0;
  },
  basalt(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 5, 5, 51);
    const c = cells(u + w * 0.05, v + w * 0.05, 7, 53);
    const crack = smoothstep(0.0, 0.1, c.f2 - c.f1);
    const facet = c.id;
    const fine = fbm(u, v, 24, 4, 57);
    o.h = crack * (0.45 + facet * 0.3) + fine * 0.26;
    mix3(o, [0.085, 0.082, 0.085], [0.25, 0.235, 0.225], clamp01(facet * 0.35 + fine * 0.6));
    shade(o, 0.45 + 0.6 * crack);
    o.rough = 0.92 - facet * 0.2 - (1 - fine) * 0.08;
    o.metal = 0;
  },
  concrete(u: number, v: number, o: Texel) {
    const stain = fbm(u, v, 4, 5, 61);
    const fine = fbm(u, v, 40, 3, 63);
    const board = v * 8;
    const seam = smoothstep(0.0, 0.035, Math.abs(board - Math.round(board)));
    const joint = smoothstep(0.0, 0.006, Math.abs(u - Math.round(u))) * smoothstep(0.0, 0.006, Math.abs(v * 2 - Math.round(v * 2)) / 2);
    const plank = hash2(Math.floor(board) % 8, 0, 65);
    const c = cells(u, v, 34, 67);
    const pore = c.id > 0.8 ? smoothstep(0.06, 0.2, c.f1) : 1;
    o.h = 0.62 + plank * 0.07 + fine * 0.12 - (1 - seam) * 0.1 - (1 - joint) * 0.4 - (1 - pore) * 0.3;
    mix3(o, [0.4, 0.395, 0.38], [0.6, 0.59, 0.565], clamp01(stain * 1.3 - 0.15 + plank * 0.1));
    shade(o, (0.86 + fine * 0.22) * (0.72 + 0.28 * joint) * (0.7 + 0.3 * pore));
    o.rough = 0.8 + stain * 0.14;
    o.metal = 0;
  },
  asphalt(u: number, v: number, o: Texel) {
    const c = cells(u, v, 90, 71);
    const w = fbm(u, v, 6, 4, 73);
    const k = cells(u + w * 0.08, v, 4, 75);
    const crack = smoothstep(0, 0.03, k.f2 - k.f1);
    cells(u, v, 90, 71);
    const agg = smoothstep(0.55, 0.15, c.f1);
    o.h = agg * 0.35 + w * 0.35 + crack * 0.3;
    mix3(o, [0.075, 0.077, 0.08], [0.2, 0.2, 0.198], agg * 0.55 * c.id + w * 0.32);
    shade(o, 0.55 + 0.45 * crack);
    o.rough = 0.86 - w * 0.2;
    o.metal = 0;
  },
  ash(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 6, 5, 81);
    const c = cells(u, v, 34, 83);
    const peb = smoothstep(0.5, 0.12, c.f1) * (c.id > 0.45 ? 1 : 0.2);
    o.h = w * 0.55 + peb * 0.4;
    mix3(o, [0.095, 0.088, 0.086], [0.215, 0.2, 0.192], clamp01(w * 0.8 + peb * 0.3 * c.id));
    if (c.id > 0.93) {
      o.r += peb * 0.08;
      o.g += peb * 0.02;
    }
    o.rough = 0.95 - peb * 0.14;
    o.metal = 0;
  },
  metal(u: number, v: number, o: Texel) {
    const brush = tile(u, v * 0.06, 256, 91) * 0.6 + tile(u, v * 0.12, 128, 93) * 0.4;
    const w = fbm(u, v, 5, 5, 95);
    const s = cells(u, v * 0.3, 12, 97);
    const scratch = smoothstep(0.035, 0.0, Math.abs(s.f2 - s.f1)) * (s.id > 0.62 ? 1 : 0);
    const grime = fbm(u, v, 24, 3, 99);
    const worn = smoothstep(0.46, 0.8, w) * (0.4 + grime);
    o.h = 0.6 + brush * 0.08 - scratch * 0.16 - worn * 0.1;
    mix3(o, [0.62, 0.63, 0.64], [0.47, 0.44, 0.41], clamp01(worn * 0.55));
    shade(o, 0.82 + brush * 0.2 + grime * 0.12);
    o.rough = clamp01(0.34 + brush * 0.16 + worn * 0.16 - scratch * 0.1);
    o.metal = clamp01(0.92 - worn * 0.14);
  },
  stone(u: number, v: number, o: Texel) {
    const row = Math.floor(v * 4);
    const uu = u * 3 + (row % 2) * 0.5;
    const joint = smoothstep(0, 0.035, Math.min(Math.abs(v * 4 - Math.round(v * 4)), Math.abs(uu - Math.round(uu)) * 1.3));
    const w = fbm(u, v, 7, 5, 101);
    const moss = smoothstep(0.46, 0.66, fbm(u, v, 5, 5, 103) + (1 - joint) * 0.16);
    const id = hash2(Math.floor(uu) % 3, row % 4, 107);
    o.h = joint * (0.5 + id * 0.12) + w * 0.34 + moss * 0.1;
    mix3(o, [0.33, 0.325, 0.29], [0.55, 0.54, 0.49], clamp01(w * 0.8 + id * 0.3 - 0.1));
    o.r = lerp(o.r, 0.13, moss * 0.85);
    o.g = lerp(o.g, 0.19, moss * 0.85);
    o.b = lerp(o.b, 0.06, moss * 0.85);
    shade(o, 0.5 + 0.5 * joint);
    o.rough = 0.9;
    o.metal = 0;
  },
} satisfies Record<string, SurfaceFn>;

export type SurfaceName = keyof typeof SURFACES;

const NORMAL_STRENGTH: Record<SurfaceName, number> = {
  jungle: 5,
  sand: 3.2,
  basalt: 7,
  concrete: 3.4,
  asphalt: 3,
  ash: 5,
  metal: 1.3,
  stone: 6,
};

export function makeSurface(name: SurfaceName, size: number): Surface {
  const fn = SURFACES[name] as SurfaceFn;
  const albedo = new Uint8Array(size * size * 4);
  const detail = new Uint8Array(size * size * 4);
  const h = new Float32Array(size * size);
  const o: Texel = { h: 0, r: 0, g: 0, b: 0, rough: 1, metal: 0 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      fn(x / size, y / size, o);
      const k = y * size + x;
      h[k] = o.h;
      // The palettes above are authored as display values, so they store directly as sRGB.
      albedo[k * 4] = clamp01(Math.sqrt(o.r) * 0.35 + o.r * 0.65) * 255;
      albedo[k * 4 + 1] = clamp01(Math.sqrt(o.g) * 0.35 + o.g * 0.65) * 255;
      albedo[k * 4 + 2] = clamp01(Math.sqrt(o.b) * 0.35 + o.b * 0.65) * 255;
      albedo[k * 4 + 3] = clamp01(o.h) * 255;
      detail[k * 4 + 2] = clamp01(o.rough) * 255;
      detail[k * 4 + 3] = clamp01(o.metal) * 255;
    }
  }
  const s = NORMAL_STRENGTH[name] * (size / 512);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = h[y * size + ((x + size - 1) % size)]!;
      const r = h[y * size + ((x + 1) % size)]!;
      const u = h[((y + size - 1) % size) * size + x]!;
      const d = h[((y + 1) % size) * size + x]!;
      const nx = (l - r) * s;
      const ny = (u - d) * s;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const k = (y * size + x) * 4;
      detail[k] = (nx * inv * 0.5 + 0.5) * 255;
      detail[k + 1] = (ny * inv * 0.5 + 0.5) * 255;
    }
  }
  return { albedo, detail, size };
}

function finish<T extends THREE.Texture>(t: T, srgb: boolean, aniso: number): T {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export interface SurfacePair {
  albedo: THREE.DataTexture;
  detail: THREE.DataTexture;
}

export function surfaceTextures(s: Surface, aniso: number): SurfacePair {
  return {
    albedo: finish(new THREE.DataTexture(s.albedo, s.size, s.size, THREE.RGBAFormat), true, aniso),
    detail: finish(new THREE.DataTexture(s.detail, s.size, s.size, THREE.RGBAFormat), false, aniso),
  };
}

export function surfaceArray(list: Surface[], aniso: number): { albedo: THREE.DataArrayTexture; detail: THREE.DataArrayTexture } {
  const size = list[0]!.size;
  const layer = size * size * 4;
  const albedo = new Uint8Array(layer * list.length);
  const detail = new Uint8Array(layer * list.length);
  list.forEach((s, i) => {
    albedo.set(s.albedo, i * layer);
    detail.set(s.detail, i * layer);
  });
  const make = (data: Uint8Array<ArrayBuffer>, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(data, size, size, list.length);
    t.format = THREE.RGBAFormat;
    t.type = THREE.UnsignedByteType;
    return finish(t, srgb, aniso);
  };
  return { albedo: make(albedo, true), detail: make(detail, false) };
}

/** Tiling water normals from summed directional waves plus noise. */
export function waterNormals(size = 256): THREE.DataTexture {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let s = 0;
      for (const [kx, ky, a, p] of [[3, 1, 0.5, 0], [-2, 4, 0.35, 1.7], [6, -3, 0.22, 4], [5, 7, 0.16, 2.2], [-9, 4, 0.1, 0.6], [12, 9, 0.06, 3]] as const) {
        s += a * (1 - Math.abs(Math.sin((kx * u + ky * v) * Math.PI + p + fbm(u, v, 4, 2, 7) * 2)));
      }
      h[y * size + x] = s + fbm(u, v, 16, 3, 9) * 0.35;
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (h[y * size + ((x + size - 1) % size)]! - h[y * size + ((x + 1) % size)]!) * 5;
      const ny = (h[((y + size - 1) % size) * size + x]! - h[((y + 1) % size) * size + x]!) * 5;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const k = (y * size + x) * 4;
      data[k] = (nx * inv * 0.5 + 0.5) * 255;
      data[k + 1] = (ny * inv * 0.5 + 0.5) * 255;
      data[k + 2] = clamp01(h[y * size + x]! / 1.6) * 255;
      data[k + 3] = 255;
    }
  }
  return finish(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), false, 8);
}

/** Cloud and general-purpose noise: four independent tiling fbm fields. */
export function noiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const k = (y * size + x) * 4;
      data[k] = fbm(u, v, 4, 6, 201) * 255;
      data[k + 1] = fbm(u, v, 8, 5, 211) * 255;
      data[k + 2] = fbm(u, v, 16, 4, 221) * 255;
      data[k + 3] = hash2(x, y, 231) * 255;
    }
  }
  return finish(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), false, 4);
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable");
  return [c, ctx];
}

function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A pinnate frond (palm or fern) on transparent ground, stem along +v. */
export function frondTexture(kind: "palm" | "fern"): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 512);
  const palm = kind === "palm";
  const n = palm ? 44 : 34;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = 500 - t * 480;
    const len = palm ? 118 * Math.sin(Math.PI * (0.12 + 0.84 * (1 - t * 0.86))) : 116 * Math.pow(1 - t, 0.8) * smoothstep(0, 0.12, t + 0.05) + 4;
    for (const s of [-1, 1]) {
      const shadeK = 0.75 + 0.5 * hash2(i, s + 2, 5);
      const g = ctx.createLinearGradient(128, y, 128 + s * len, y - len * 0.5);
      const a = palm ? [70, 98, 34] : [54, 92, 30];
      g.addColorStop(0, `rgb(${a[0]! * 0.6 * shadeK},${a[1]! * 0.7 * shadeK},${a[2]! * 0.6 * shadeK})`);
      g.addColorStop(1, `rgb(${a[0]! * 1.35 * shadeK},${a[1]! * 1.25 * shadeK},${a[2]! * 1.1 * shadeK})`);
      ctx.fillStyle = g;
      const w = palm ? 5.4 : 8.5;
      ctx.beginPath();
      ctx.moveTo(128, y + w);
      ctx.quadraticCurveTo(128 + s * len * 0.5, y - len * 0.12 + w * 0.6, 128 + s * len, y - len * (palm ? 0.52 : 0.28));
      ctx.quadraticCurveTo(128 + s * len * 0.45, y - len * 0.24 - w * 0.6, 128, y - w);
      ctx.fill();
    }
  }
  ctx.strokeStyle = palm ? "#7c7a3c" : "#4c5a26";
  ctx.lineWidth = palm ? 5 : 4;
  ctx.beginPath();
  ctx.moveTo(128, 511);
  ctx.lineTo(128, 18);
  ctx.stroke();
  return canvasTexture(c);
}

/** 4x1 particle atlas: soft glow, smoke puff, spark streak, shock ring. */
export function particleAtlas(): THREE.DataTexture {
  const s = 128;
  const w = s * 4;
  const data = new Uint8Array(w * s * 4);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < w; x++) {
      const cell = Math.floor(x / s);
      const u = ((x % s) + 0.5) / s - 0.5;
      const v = (y + 0.5) / s - 0.5;
      const r = Math.hypot(u, v) * 2;
      let a = 0;
      let l = 1;
      if (cell === 0) a = Math.pow(clamp01(1 - r), 2.2);
      else if (cell === 1) {
        const n = fbm(u + 0.5, v + 0.5, 4, 5, 301);
        const m = fbm(u + 0.5, v + 0.5, 6, 4, 311);
        a = smoothstep(1, 0.25, r + (n - 0.5) * 0.9) * clamp01(1.1 - r);
        l = 0.62 + 0.38 * clamp01(m * 1.4 - 0.15 - v * 0.7);
      } else if (cell === 2) a = Math.pow(clamp01(1 - Math.abs(v) * 9), 1.5) * Math.pow(clamp01(1 - Math.abs(u) * 2), 0.7);
      else a = Math.pow(clamp01(1 - Math.abs(r - 0.82) * 7), 2) + 0.16 * smoothstep(0.2, 0.82, r) * (r < 0.82 ? 1 : 0);
      const k = (y * w + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = l * 255;
      data[k + 3] = clamp01(a) * 255;
    }
  }
  const t = new THREE.DataTexture(data, w, s, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
