import { clamp01, hash2, lerp, smoothstep } from "@demos/core";
import * as THREE from "three";

/**
 * Tiling surfaces. Each is one texture: the normal's x and y, how light it is (0.5 is the vertex colour as given), and
 * roughness. Colour always comes from the mesh, so one texture serves every paint job.
 */
interface Texel {
  h: number;
  shade: number;
  rough: number;
}
type SurfaceFn = (u: number, v: number, o: Texel) => void;

const fade = (t: number) => t * t * (3 - 2 * t);

/** Value noise that tiles over `period` cells. */
function tile(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const w = (i: number) => ((i % period) + period) % period;
  return lerp(lerp(hash2(w(ix), w(iy), seed), hash2(w(ix + 1), w(iy), seed), fx), lerp(hash2(w(ix), w(iy + 1), seed), hash2(w(ix + 1), w(iy + 1), seed), fx), fy);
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

const cell = { f1: 0, f2: 0, id: 0 };
/** Tiling Worley noise: distances to the nearest two points, in cells, and a number for the nearest. */
function cells(u: number, v: number, period: number, seed: number): typeof cell {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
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
        cell.id = hash2(cx, cy, seed + 9);
      } else if (d < f2) f2 = d;
    }
  }
  cell.f1 = Math.sqrt(f1);
  cell.f2 = Math.sqrt(f2);
  return cell;
}

/** A panel layout: splits the unit square into rows of plates of different widths. Returns distance to the nearest seam. */
function seams(u: number, v: number, rows: number, across: number, seed: number): { edge: number; id: number } {
  const row = Math.floor(v * rows);
  const fv = v * rows - row;
  const n = across + Math.floor(hash2(row, 3, seed) * 3) - 1;
  const uu = u * n + hash2(row, 7, seed);
  const col = Math.floor(uu);
  const fu = uu - col;
  const edge = Math.min(Math.min(fv, 1 - fv) / rows, Math.min(fu, 1 - fu) / n);
  return { edge, id: hash2(((col % n) + n) % n, row, seed + 1) };
}

const SURFACES = {
  /** Stratified fractured basalt and granite: irregular fault lines, crystalline facets and dusty crevices. */
  rock(u: number, v: number, o: Texel) {
    const w1 = fbm(u, v, 4, 5, 51);
    const w2 = fbm(u + 0.37, v + 0.61, 8, 4, 55);
    const ridge = 1 - Math.abs(fbm(u + w1 * 0.14, v + w2 * 0.14, 7, 5, 61) * 2 - 1);
    const strata = 0.5 + 0.5 * Math.sin((v * 5 + w1 * 2.2 + w2 * 0.9) * Math.PI * 2);
    // Heavily warped irregular faults broken by scree so no polygon grid repeats.
    const c = cells(u + w1 * 0.18, v + w2 * 0.18, 5, 53);
    const fault = smoothstep(0, 0.08, c.f2 - c.f1 + (w2 - 0.5) * 0.14);
    const fine = fbm(u, v, 28, 4, 57);
    const grit = tile(u, v, 192, 67);
    o.h = ridge * 0.42 + w1 * 0.24 + strata * 0.12 + fault * 0.18 + fine * 0.22 + grit * 0.05;
    const crevice = 0.62 + 0.38 * fault;
    o.shade = (0.32 + 0.26 * fine + 0.16 * ridge + 0.08 * strata + (grit - 0.5) * 0.09) * crevice;
    o.rough = clamp01(0.96 - ridge * 0.22 - (1 - fault) * 0.08 + (fine - 0.5) * 0.18);
  },
  /** Wind-swept regolith, volcanic ash and gravelly soil. */
  grit(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 4, 5, 81);
    const w2 = fbm(u + 0.43, v + 0.19, 9, 4, 85);
    const c = cells(u + w * 0.07, v + w2 * 0.07, 26, 83);
    const clast = smoothstep(0.46, 0.11, c.f1) * (c.id > 0.52 ? 1 : 0.18);
    const c2 = cells(u, v, 58, 89);
    const pebble = smoothstep(0.38, 0.12, c2.f1) * (c2.id > 0.64 ? 0.55 : 0);
    const grain = tile(u, v, 240, 87);
    // Broken, domain-warped wind ripples that never read as flat parallel stripes.
    const ripple = (0.5 + 0.5 * Math.sin(((v + u * 0.28) * 7 + w * 3.4 + w2 * 1.4) * Math.PI * 2)) * smoothstep(0.25, 0.78, w2);
    o.h = w * 0.46 + clast * 0.34 + pebble * 0.16 + ripple * 0.14 + grain * 0.07;
    o.shade = 0.35 + w * 0.2 + clast * 0.15 * c.id + pebble * 0.08 + (grain - 0.5) * 0.15 + ripple * 0.05;
    o.rough = clamp01(0.95 - clast * 0.24 - pebble * 0.14 + (w2 - 0.5) * 0.12);
  },
  /** Wind-scoured glacier: sculpted sastrugi drifts, deep translucent fracture veins and frosted crust. */
  ice(u: number, v: number, o: Texel) {
    const w1 = fbm(u, v, 4, 5, 121);
    const w2 = fbm(u + 0.52, v + 0.27, 8, 4, 125);
    // Wind-carved sastrugi ridges aligned obliquely across the ice sheet.
    const sastrugi = Math.pow(0.5 + 0.5 * Math.sin(((u * 0.6 + v * 1.1) * 5 + w1 * 2.8) * Math.PI * 2), 1.6) * (0.45 + 0.55 * w2);
    const c = cells(u + w1 * 0.22, v + w2 * 0.22, 4, 123);
    // Subtle hairline pressure veins masked by frost drifts — never a bright tile grid.
    const frost = smoothstep(0.36, 0.72, fbm(u + w2 * 0.08, v - w1 * 0.08, 10, 5, 127));
    const fracture = (1 - smoothstep(0, 0.028, c.f2 - c.f1)) * (1 - frost * 0.75) * smoothstep(0.35, 0.75, c.id);
    const sparkle = tile(u, v, 224, 131);
    const micro = fbm(u, v, 28, 3, 133);
    o.h = w1 * 0.42 + sastrugi * 0.3 + micro * 0.16 + frost * 0.14 - fracture * 0.16;
    o.shade = 0.44 + sastrugi * 0.09 + frost * 0.12 + (micro - 0.5) * 0.1 - fracture * 0.14 + (sparkle - 0.5) * 0.05;
    o.rough = clamp01(0.24 + frost * 0.62 + (micro - 0.5) * 0.18 - smoothstep(0.84, 0.99, sparkle) * 0.18);
  },
  /** Aerospace hull plating with multi-tier panel seams, chamfered edge wear, fasteners and service streaks. */
  plate(u: number, v: number, o: Texel) {
    const a = seams(u, v, 4, 3, 7);
    const b = seams(v + 0.13, u + 0.37, 6, 4, 19);
    const seam = smoothstep(0.0012, 0.0048, a.edge);
    const bevel = smoothstep(0.004, 0.011, a.edge) * (1 - smoothstep(0.011, 0.022, a.edge));
    const lip = smoothstep(0.004, 0.013, a.edge);
    const sub = a.id > 0.48 ? smoothstep(0.0009, 0.0032, b.edge) : 1;
    const grime = fbm(u, v, 6, 5, 95);
    const streak = fbm(u, v * 0.16, 48, 3, 97);
    const brush = tile(u, v * 0.12, 220, 101);
    const fine = tile(u, v, 256, 99);
    // Countersunk fasteners march cleanly along primary panel margins.
    const bx = (u * 72) % 1 - 0.5;
    const by = (v * 72) % 1 - 0.5;
    const inBolt = Math.hypot(bx, by) < 0.24;
    const bolt = a.edge > 0.013 && a.edge < 0.021 && inBolt && hash2(Math.floor(u * 72), Math.floor(v * 72), 5) > 0.35 ? 1 : 0;
    // Edge wear chips paint along panel borders, revealing brighter, shinier bare alloy.
    const edgeWear = bevel * smoothstep(0.42, 0.72, grime + (brush - 0.5) * 0.22);
    o.h = seam * 0.52 + lip * 0.14 + sub * 0.11 - bolt * 0.055 + (brush - 0.5) * 0.018 + fine * 0.012;
    const scuff = smoothstep(0.56, 0.82, grime + (1 - lip) * 0.14);
    const base = 0.47 + (a.id - 0.5) * 0.11 + (streak - 0.5) * 0.08 + (brush - 0.5) * 0.03 - scuff * 0.1 + edgeWear * 0.12;
    o.shade = base * (0.42 + 0.58 * seam) * (0.72 + 0.28 * sub) * (1 - bolt * 0.16);
    o.rough = clamp01(0.58 + (grime - 0.5) * 0.44 + scuff * 0.22 + (a.id - 0.5) * 0.14 - edgeWear * 0.32 + (1 - seam) * 0.24);
  },
  /** Brushed anodized alloy and micro-textured composite for machinery, weapons, and fixtures. */
  worn(u: number, v: number, o: Texel) {
    const brush = tile(u, v * 0.07, 224, 91);
    const cross = tile(u * 0.14, v, 180, 93);
    const grime = fbm(u, v, 5, 5, 295);
    const micro = fbm(u, v, 32, 3, 297);
    const pit = tile(u, v, 210, 299);
    const wear = smoothstep(0.64, 0.86, grime * 0.7 + micro * 0.3);
    o.h = 0.5 + (brush - 0.5) * 0.028 + (cross - 0.5) * 0.012 + (micro - 0.5) * 0.035 + (pit - 0.5) * 0.025;
    o.shade = 0.49 + (grime - 0.5) * 0.13 + (brush - 0.5) * 0.055 + (micro - 0.5) * 0.05 - wear * 0.05;
    o.rough = clamp01(0.56 + (grime - 0.5) * 0.36 + (micro - 0.5) * 0.16 - wear * 0.14);
  },
  /** Clean spacecraft interior composite: fine woven/milled micro-grain and tight architectural panel joints. */
  bulkhead(u: number, v: number, o: Texel) {
    const p = seams(u, v, 3, 3, 37);
    const seam = smoothstep(0.001, 0.004, p.edge);
    const brush = tile(u, v * 0.08, 220, 41);
    const weave = tile(u, v, 192, 43) * 0.5 + tile(u * 0.5, v * 2, 160, 47) * 0.5;
    const tone = fbm(u, v, 4, 4, 49);
    o.h = 0.5 + seam * 0.18 + (brush - 0.5) * 0.016 + (weave - 0.5) * 0.014;
    o.shade = (0.495 + (p.id - 0.5) * 0.045 + (tone - 0.5) * 0.06 + (brush - 0.5) * 0.025) * (0.76 + 0.24 * seam);
    o.rough = clamp01(0.62 + (tone - 0.5) * 0.22 + (weave - 0.5) * 0.12 + (1 - seam) * 0.18);
  },
} satisfies Record<string, SurfaceFn>;

export type SurfaceName = keyof typeof SURFACES;
const BUMP: Record<SurfaceName, number> = { rock: 9.5, grit: 7.2, ice: 5.8, plate: 6.2, worn: 4.4, bulkhead: 3.6 };

export function finish<T extends THREE.Texture>(t: T, aniso = 8): T {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

export function surfaceTexture(name: SurfaceName, size: number): THREE.DataTexture {
  const fn = SURFACES[name] as SurfaceFn;
  const data = new Uint8Array(size * size * 4);
  const h = new Float32Array(size * size);
  const o: Texel = { h: 0, shade: 0.5, rough: 1 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      fn(x / size, y / size, o);
      const k = y * size + x;
      h[k] = o.h;
      data[k * 4 + 2] = clamp01(o.shade) * 255;
      data[k * 4 + 3] = clamp01(o.rough) * 255;
    }
  }
  // 3x3 Sobel normal operator produces cleaner, staircase-free micro-normals than 2-tap differences.
  const s = BUMP[name] * (size / 512) * 0.25;
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);
      const nx = (tl + 2 * l + bl - (tr + 2 * r + br)) * s;
      const ny = (tl + 2 * t + tr - (bl + 2 * b + br)) * s;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const k = (y * size + x) * 4;
      data[k] = (nx * inv * 0.5 + 0.5) * 255;
      data[k + 1] = (ny * inv * 0.5 + 0.5) * 255;
    }
  }
  return finish(new THREE.DataTexture(data, size, size, THREE.RGBAFormat));
}

/** Four tiling noises in one: broad, medium and fine fields, and cell walls. */
export function noiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const k = (y * size + x) * 4;
      data[k] = fbm(u, v, 4, 6, 201) * 255;
      data[k + 1] = fbm(u, v, 9, 5, 211) * 255;
      data[k + 2] = fbm(u, v, 24, 3, 221) * 255;
      const c = cells(u + (data[k]! / 255) * 0.08, v, 9, 231);
      data[k + 3] = clamp01((c.f2 - c.f1) * 1.4) * 255;
    }
  }
  return finish(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), 4);
}

/** 4x1 particle atlas: soft glow, smoke puff, streak, shard. */
export function particleAtlas(): THREE.DataTexture {
  const s = 96;
  const w = s * 4;
  const data = new Uint8Array(w * s * 4);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < w; x++) {
      const n = Math.floor(x / s);
      const u = ((x % s) + 0.5) / s - 0.5;
      const v = (y + 0.5) / s - 0.5;
      const r = Math.hypot(u, v) * 2;
      let a = 0;
      let l = 1;
      if (n === 0) a = clamp01(1 - r) ** 2.2;
      else if (n === 1) {
        const f = fbm(u + 0.5, v + 0.5, 4, 5, 301);
        a = smoothstep(1, 0.25, r + (f - 0.5) * 0.9) * clamp01(1.1 - r);
        l = 0.6 + 0.4 * clamp01(fbm(u + 0.5, v + 0.5, 6, 4, 311) * 1.4 - 0.15 - v * 0.7);
      } else if (n === 2) a = clamp01(1 - Math.abs(v) * 9) ** 1.5 * clamp01(1 - Math.abs(u) * 2) ** 0.7;
      else {
        const e = Math.abs(u) * 1.7 + Math.abs(v + u * 0.4) * 2.6;
        a = smoothstep(0.86, 0.78, e);
        l = v + u * 0.4 > 0 ? 1 : 0.55;
      }
      const k = (y * w + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = l * 255;
      data[k + 3] = clamp01(a) * 255;
    }
  }
  const t = finish(new THREE.DataTexture(data, w, s, THREE.RGBAFormat), 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
