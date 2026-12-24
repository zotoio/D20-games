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
  /** Broken stone. */
  rock(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 5, 5, 51);
    const c = cells(u + w * 0.06, v + w * 0.06, 6, 53);
    const crack = smoothstep(0, 0.12, c.f2 - c.f1);
    const id = c.id;
    const fine = fbm(u, v, 22, 4, 57);
    o.h = crack * (0.45 + id * 0.3) + fine * 0.34 + w * 0.3;
    o.shade = (0.3 + 0.34 * fine + 0.16 * id) * (0.5 + 0.5 * crack);
    o.rough = 0.95 - id * 0.18;
  },
  /** Ash, sand and gravel. */
  grit(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 5, 5, 81);
    const c = cells(u, v, 30, 83);
    const stone = smoothstep(0.52, 0.14, c.f1) * (c.id > 0.55 ? 1 : 0.15);
    const id = c.id;
    const grain = tile(u, v, 230, 87);
    const ripple = 0.5 + 0.5 * Math.sin((v * 9 + w * 2.6) * Math.PI * 2);
    o.h = w * 0.55 + stone * 0.42 + ripple * 0.16 + grain * 0.07;
    o.shade = 0.34 + w * 0.22 + stone * 0.16 * id + (grain - 0.5) * 0.16 + ripple * 0.05;
    o.rough = 0.98 - stone * 0.2;
  },
  /** Old glacier: broad scallops, fractures, a skin of frost. */
  ice(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 4, 5, 121);
    const c = cells(u + w * 0.1, v + w * 0.1, 5, 123);
    const crack = smoothstep(0, 0.045, c.f2 - c.f1);
    const id = c.id;
    const frost = smoothstep(0.42, 0.66, fbm(u, v, 9, 5, 127));
    o.h = w * 0.5 + (1 - c.f1) * 0.3 + crack * 0.1 + frost * 0.12;
    o.shade = 0.36 + frost * 0.2 + id * 0.06 + (1 - crack) * 0.22;
    o.rough = 0.42 + frost * 0.55;
  },
  /** Ship plating with seams, fasteners and wear. */
  plate(u: number, v: number, o: Texel) {
    const a = seams(u, v, 4, 3, 7);
    const b = seams(v + 0.13, u + 0.37, 3, 2, 19);
    const seam = smoothstep(0.0015, 0.0055, a.edge);
    const lip = smoothstep(0.004, 0.012, a.edge);
    const sub = a.id > 0.6 ? smoothstep(0.001, 0.0035, b.edge) : 1;
    const grime = fbm(u, v, 6, 5, 95);
    const streak = fbm(u, v * 0.2, 40, 3, 97);
    const fine = tile(u, v, 256, 99);
    // Fasteners march along the seams.
    const bolt = a.edge > 0.012 && a.edge < 0.02 && hash2(Math.floor(u * 90), Math.floor(v * 90), 5) > 0.72 ? 1 : 0;
    o.h = seam * 0.5 + lip * 0.12 + sub * 0.1 + bolt * 0.08 + fine * 0.012;
    const scuff = smoothstep(0.58, 0.8, grime + (1 - lip) * 0.12);
    o.shade = (0.46 + (a.id - 0.5) * 0.09 + (streak - 0.5) * 0.07 - scuff * 0.1) * (0.45 + 0.55 * seam) * (0.75 + 0.25 * sub);
    o.rough = 0.62 + (grime - 0.5) * 0.5 + scuff * 0.2 + (a.id - 0.5) * 0.12;
  },
  /** Bare worn metal and moulded plastic: no seams, for small things. */
  worn(u: number, v: number, o: Texel) {
    const brush = tile(u, v * 0.08, 200, 91);
    const grime = fbm(u, v, 5, 5, 295);
    const c = cells(u, v * 0.35, 11, 297);
    const scratch = smoothstep(0.03, 0, Math.abs(c.f2 - c.f1)) * (c.id > 0.66 ? 1 : 0);
    const pit = tile(u, v, 170, 299);
    o.h = 0.5 + brush * 0.02 - scratch * 0.05 + pit * 0.05;
    o.shade = 0.46 + (grime - 0.5) * 0.18 + (brush - 0.5) * 0.05 + scratch * 0.1;
    o.rough = 0.66 + (grime - 0.5) * 0.45 - scratch * 0.15;
  },
} satisfies Record<string, SurfaceFn>;

export type SurfaceName = keyof typeof SURFACES;
const BUMP: Record<SurfaceName, number> = { rock: 8, grit: 6, ice: 5, plate: 5, worn: 5 };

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
  const s = BUMP[name] * (size / 512);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (h[y * size + ((x + size - 1) % size)]! - h[y * size + ((x + 1) % size)]!) * s;
      const ny = (h[((y + size - 1) % size) * size + x]! - h[((y + 1) % size) * size + x]!) * s;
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
