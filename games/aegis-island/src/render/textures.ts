import * as THREE from "three";
import { clamp01, hash2, lerp, smoothstep } from "@demos/core";

/**
 * Procedural PBR surfaces. Each one packs into two textures so a triplanar material needs only
 * two samplers: `albedo` (sRGB with baked cavity AO, alpha = height) and `detail` (Sobel normal.xy,
 * roughness, metalness).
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
    const fine = fbm(u, v, 28, 3, 19);
    const c = cells(u + 0.025 * base, v + 0.015 * fine, 26, 21);
    const leaf = smoothstep(0.56, 0.09, c.f1) * (c.id > 0.32 ? 1 : 0);
    const id = c.id;
    const moss = smoothstep(0.38, 0.62, fbm(u, v, 9, 4, 31));
    const root = smoothstep(0.06, 0.0, Math.abs(fbm(u, v, 5, 3, 37) - 0.5)) * (1 - moss * 0.6);
    mix3(o, [0.145, 0.105, 0.065], [0.13, 0.225, 0.068], moss);
    if (leaf > 0.04) {
      const dry = id > 0.68;
      const k = leaf * 0.78;
      o.r = lerp(o.r, dry ? 0.37 : 0.15, k);
      o.g = lerp(o.g, dry ? 0.24 : 0.28, k);
      o.b = lerp(o.b, dry ? 0.11 : 0.075, k);
    }
    if (root > 0.05) {
      o.r = lerp(o.r, 0.22, root * 0.5);
      o.g = lerp(o.g, 0.16, root * 0.5);
      o.b = lerp(o.b, 0.09, root * 0.5);
    }
    o.h = base * 0.46 + leaf * 0.3 + moss * 0.14 + fine * 0.1 + root * 0.12;
    shade(o, 0.72 + 0.48 * o.h);
    o.rough = clamp01(lerp(0.95, 0.56, leaf * 0.75) - moss * 0.08);
    o.metal = 0;
  },
  sand(u: number, v: number, o: Texel) {
    const warp = fbm(u, v, 5, 3, 41);
    const fine = fbm(u, v, 24, 3, 47);
    const ripple = 0.5 + 0.5 * Math.sin((v * 22 + warp * 3.4) * Math.PI * 2);
    const ripple2 = 0.5 + 0.5 * Math.sin((v * 44 - u * 6 + fine * 2.2) * Math.PI * 2);
    const grain = tile(u, v, 256, 43);
    const glint = grain > 0.94 ? 1 : 0;
    o.h = ripple * 0.38 + ripple2 * 0.1 + warp * 0.36 + grain * 0.14;
    mix3(o, [0.49, 0.405, 0.285], [0.7, 0.6, 0.45], clamp01(o.h * 0.92 + (grain - 0.5) * 0.38));
    if (glint) shade(o, 1.16);
    o.rough = clamp01(0.9 - grain * 0.1 - glint * 0.32);
    o.metal = 0;
  },
  basalt(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 5, 5, 51);
    const c = cells(u + w * 0.055, v + w * 0.055, 7, 53);
    const crack = smoothstep(0.0, 0.11, c.f2 - c.f1);
    const facet = c.id;
    const fine = fbm(u, v, 28, 4, 57);
    const strata = 0.5 + 0.5 * Math.sin((v * 14 + w * 2.6) * Math.PI * 2);
    o.h = crack * (0.42 + facet * 0.32) + fine * 0.22 + strata * 0.08;
    mix3(o, [0.075, 0.074, 0.08], [0.24, 0.228, 0.222], clamp01(facet * 0.35 + fine * 0.52 + strata * 0.15));
    shade(o, 0.42 + 0.62 * crack);
    o.rough = clamp01(0.91 - facet * 0.26 - (1 - fine) * 0.12);
    o.metal = facet > 0.85 ? 0.08 : 0;
  },
  concrete(u: number, v: number, o: Texel) {
    const stain = fbm(u, v, 4, 5, 61);
    const fine = fbm(u, v, 44, 3, 63);
    const streak = fbm(u * 3, v * 0.45, 6, 4, 69);
    const board = v * 8;
    const seam = smoothstep(0.0, 0.032, Math.abs(board - Math.round(board)));
    const joint = smoothstep(0.0, 0.006, Math.abs(u - Math.round(u))) * smoothstep(0.0, 0.006, Math.abs(v * 2 - Math.round(v * 2)) / 2);
    const plank = hash2(Math.floor(board) % 8, 0, 65);
    // Formwork tie-rod holes in regular architectural rhythm.
    const tx = Math.abs(((u * 4 + 0.5) % 1) - 0.5);
    const ty = Math.abs(((v * 4 + 0.5) % 1) - 0.5);
    const tie = smoothstep(0.032, 0.06, Math.hypot(tx, ty));
    const c = cells(u, v, 38, 67);
    const pore = c.id > 0.78 ? smoothstep(0.05, 0.19, c.f1) : 1;
    o.h = 0.62 + plank * 0.07 + fine * 0.13 - (1 - seam) * 0.11 - (1 - joint) * 0.42 - (1 - pore) * 0.28 - (1 - tie) * 0.34;
    mix3(o, [0.38, 0.38, 0.368], [0.6, 0.592, 0.57], clamp01(stain * 1.28 - 0.14 + plank * 0.1));
    shade(o, (0.86 + fine * 0.22) * (0.7 + 0.3 * joint) * (0.72 + 0.28 * pore) * (0.64 + 0.36 * tie) * (0.9 + 0.14 * streak));
    o.rough = clamp01(0.76 + stain * 0.18 + (1 - streak) * 0.06);
    o.metal = 0;
  },
  asphalt(u: number, v: number, o: Texel) {
    const c = cells(u, v, 96, 71);
    const w = fbm(u, v, 6, 4, 73);
    const k = cells(u + w * 0.08, v, 4, 75);
    const crack = smoothstep(0, 0.028, k.f2 - k.f1);
    cells(u, v, 96, 71);
    const agg = smoothstep(0.56, 0.14, c.f1);
    o.h = agg * 0.38 + w * 0.32 + crack * 0.3;
    mix3(o, [0.068, 0.07, 0.074], [0.21, 0.21, 0.206], agg * 0.58 * c.id + w * 0.3);
    shade(o, 0.52 + 0.48 * crack);
    o.rough = clamp01(0.84 - w * 0.22 - agg * 0.06);
    o.metal = 0;
  },
  ash(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 6, 5, 81);
    const c = cells(u, v, 36, 83);
    const peb = smoothstep(0.5, 0.11, c.f1) * (c.id > 0.42 ? 1 : 0.22);
    const drift = 0.5 + 0.5 * Math.sin((u * 10 + w * 3) * Math.PI * 2);
    o.h = w * 0.48 + peb * 0.42 + drift * 0.1;
    mix3(o, [0.085, 0.079, 0.078], [0.22, 0.204, 0.195], clamp01(w * 0.78 + peb * 0.32 * c.id));
    if (c.id > 0.92) {
      o.r += peb * 0.1;
      o.g += peb * 0.028;
    }
    o.rough = clamp01(0.94 - peb * 0.18);
    o.metal = 0;
  },
  metal(u: number, v: number, o: Texel) {
    const brush = tile(u, v * 0.05, 256, 91) * 0.62 + tile(u, v * 0.11, 128, 93) * 0.38;
    const w = fbm(u, v, 5, 5, 95);
    const s = cells(u, v * 0.3, 14, 97);
    const scratch = smoothstep(0.032, 0.0, Math.abs(s.f2 - s.f1)) * (s.id > 0.6 ? 1 : 0);
    const grime = fbm(u, v, 24, 3, 99);
    const worn = smoothstep(0.45, 0.82, w) * (0.4 + grime);
    // Machined panel seams & recessed corner rivets.
    const px = Math.min(Math.abs(u * 2 - Math.round(u * 2)), Math.abs(v * 2 - Math.round(v * 2)));
    const seam = smoothstep(0.005, 0.018, px);
    const rx = Math.abs(((u * 2 + 0.07) % 1) - 0.14);
    const ry = Math.abs(((v * 2 + 0.07) % 1) - 0.14);
    const rivet = smoothstep(0.012, 0.026, Math.hypot(Math.min(rx, Math.abs(((u * 2 - 0.07 + 1) % 1) - 0.86)), Math.min(ry, Math.abs(((v * 2 - 0.07 + 1) % 1) - 0.86))));
    o.h = 0.62 + brush * 0.08 - scratch * 0.16 - worn * 0.1 - (1 - seam) * 0.24 - (1 - rivet) * 0.14;
    mix3(o, [0.64, 0.655, 0.67], [0.46, 0.43, 0.4], clamp01(worn * 0.52));
    shade(o, (0.82 + brush * 0.22 + grime * 0.1) * (0.76 + 0.24 * seam) * (0.86 + 0.14 * rivet));
    o.rough = clamp01(0.3 + brush * 0.15 + worn * 0.18 - scratch * 0.12 + (1 - seam) * 0.22);
    o.metal = clamp01(0.94 - worn * 0.14 - (1 - seam) * 0.25);
  },
  stone(u: number, v: number, o: Texel) {
    const row = Math.floor(v * 4);
    const uu = u * 3 + (row % 2) * 0.5;
    const joint = smoothstep(0, 0.036, Math.min(Math.abs(v * 4 - Math.round(v * 4)), Math.abs(uu - Math.round(uu)) * 1.3));
    const w = fbm(u, v, 7, 5, 101);
    const fine = fbm(u, v, 32, 3, 109);
    const moss = smoothstep(0.45, 0.65, fbm(u, v, 5, 5, 103) + (1 - joint) * 0.22);
    const id = hash2(Math.floor(uu) % 3, row % 4, 107);
    o.h = joint * (0.5 + id * 0.13) + w * 0.28 + fine * 0.1 + moss * 0.1;
    mix3(o, [0.31, 0.305, 0.275], [0.56, 0.545, 0.495], clamp01(w * 0.78 + id * 0.3 - 0.1));
    o.r = lerp(o.r, 0.12, moss * 0.85);
    o.g = lerp(o.g, 0.21, moss * 0.85);
    o.b = lerp(o.b, 0.06, moss * 0.85);
    shade(o, 0.46 + 0.54 * joint);
    o.rough = clamp01(0.88 - moss * 0.12 + (1 - joint) * 0.1);
    o.metal = 0;
  },
  gunmetal(u: number, v: number, o: Texel) {
    // Precision CNC-machined anodized weapon steel: fine directional lathe brush, micro-milled flutes, hex bolts, oil-sheen wear.
    const mill = tile(u, v * 0.04, 256, 111) * 0.65 + tile(u, v * 0.1, 128, 113) * 0.35;
    const fine = tile(u * 2, v * 2, 128, 115);
    const oil = fbm(u, v, 5, 4, 117);
    const s = cells(u * 1.4, v * 0.28, 18, 119);
    const scratch = smoothstep(0.024, 0.0, Math.abs(s.f2 - s.f1)) * (s.id > 0.68 ? 1 : 0);
    // Subtle machined panel line + recessed pin/fastener detail.
    const seamU = smoothstep(0.004, 0.015, Math.abs(u * 2 - Math.round(u * 2)));
    const seamV = smoothstep(0.004, 0.015, Math.abs(v * 2 - Math.round(v * 2)));
    const seam = Math.min(seamU, seamV);
    const fx = Math.abs(((u * 4 + 0.5) % 1) - 0.5);
    const fy = Math.abs(((v * 4 + 0.5) % 1) - 0.5);
    const pin = smoothstep(0.02, 0.036, Math.hypot(fx, fy));
    o.h = 0.64 + mill * 0.08 + fine * 0.03 - scratch * 0.14 - (1 - seam) * 0.22 - (1 - pin) * 0.16;
    mix3(o, [0.58, 0.6, 0.63], [0.78, 0.81, 0.85], clamp01(mill * 0.55 + scratch * 0.45 + oil * 0.22));
    shade(o, (0.86 + mill * 0.16 + fine * 0.06) * (0.78 + 0.22 * seam) * (0.84 + 0.16 * pin));
    o.rough = clamp01(0.22 + (1 - mill) * 0.16 + oil * 0.15 - scratch * 0.14 + (1 - seam) * 0.25);
    o.metal = clamp01(0.95 - (1 - seam) * 0.22 - oil * 0.06);
  },
  titanium(u: number, v: number, o: Texel) {
    // Aerospace brushed titanium / industrial armor alloy with satin grain, beveled panel seams, rivets, and bright chipped wear.
    const brush = tile(u * 0.06, v, 256, 121) * 0.6 + tile(u * 0.14, v, 128, 123) * 0.4;
    const wearMap = fbm(u, v, 6, 5, 125);
    const s = cells(u * 0.35, v * 1.2, 14, 127);
    const scratch = smoothstep(0.026, 0.0, Math.abs(s.f2 - s.f1)) * (s.id > 0.62 ? 1 : 0);
    const grime = fbm(u, v, 22, 3, 129);
    const px = Math.min(Math.abs(u * 2 - Math.round(u * 2)), Math.abs(v * 2 - Math.round(v * 2)));
    const seam = smoothstep(0.005, 0.02, px);
    const rx = Math.min(Math.abs(((u * 2 + 0.06) % 1) - 0.12), Math.abs(((u * 2 - 0.06 + 1) % 1) - 0.88));
    const ry = Math.min(Math.abs(((v * 2 + 0.06) % 1) - 0.12), Math.abs(((v * 2 - 0.06 + 1) % 1) - 0.88));
    const rivet = smoothstep(0.012, 0.025, Math.hypot(rx, ry));
    const edgeWear = smoothstep(0.02, 0.055, px) * (1 - smoothstep(0.055, 0.12, px)) * smoothstep(0.35, 0.72, wearMap);
    o.h = 0.62 + brush * 0.08 - scratch * 0.15 - (1 - seam) * 0.28 - (1 - rivet) * 0.16 + edgeWear * 0.04;
    mix3(o, [0.68, 0.7, 0.72], [0.88, 0.9, 0.92], clamp01(brush * 0.45 + scratch * 0.4 + edgeWear * 0.5));
    shade(o, (0.86 + brush * 0.16 - grime * 0.12) * (0.72 + 0.28 * seam) * (0.84 + 0.16 * rivet));
    o.rough = clamp01(0.24 + (1 - brush) * 0.14 + grime * 0.18 - scratch * 0.14 - edgeWear * 0.12 + (1 - seam) * 0.28);
    o.metal = clamp01(0.92 - grime * 0.14 - (1 - seam) * 0.28 + edgeWear * 0.08);
  },
  carbon(u: number, v: number, o: Texel) {
    // 2x2 diagonal twill woven carbon-fiber composite under clear resin coat.
    const cellsPerTile = 28;
    const gx = u * cellsPerTile;
    const gy = v * cellsPerTile;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const diag = ((ix + iy) % 4 + 4) % 4;
    const warpOver = diag < 2;
    const fiberAxis = warpOver ? fx : fy;
    const crossAxis = warpOver ? fy : fx;
    const strand = Math.sin(crossAxis * Math.PI);
    const crown = Math.sin(fiberAxis * Math.PI);
    const microStrand = 0.5 + 0.5 * Math.sin(crossAxis * Math.PI * 10);
    const hVal = 0.28 + strand * (0.52 + 0.14 * crown) + microStrand * 0.06;
    const sheenShift = warpOver ? 0.24 : 0.08;
    o.h = hVal;
    mix3(o, [0.16, 0.17, 0.19], [0.46, 0.49, 0.53], clamp01(sheenShift + strand * 0.48 + microStrand * 0.12));
    o.rough = clamp01(0.22 + (1 - strand) * 0.24 + (warpOver ? 0.0 : 0.08));
    o.metal = clamp01(0.18 + strand * 0.16);
  },
  fabric(u: number, v: number, o: Texel) {
    // Ballistic Cordura / ripstop kevlar weave with tactical grid reinforcement & fine yarn texture.
    const yarnX = 0.5 + 0.5 * Math.sin(u * 96 * Math.PI * 2);
    const yarnY = 0.5 + 0.5 * Math.sin(v * 96 * Math.PI * 2);
    const weave = (yarnX * 0.5 + yarnY * 0.5) * 0.6 + Math.abs(yarnX - yarnY) * 0.4;
    const ripX = smoothstep(0.08, 0.0, Math.abs(((u * 12) % 1) - 0.5));
    const ripY = smoothstep(0.08, 0.0, Math.abs(((v * 12) % 1) - 0.5));
    const rip = Math.max(ripX, ripY);
    const fold = fbm(u, v, 5, 4, 131);
    const wear = fbm(u, v, 14, 3, 133);
    o.h = 0.42 + weave * 0.24 + rip * 0.18 + fold * 0.16;
    mix3(o, [0.58, 0.59, 0.58], [0.84, 0.84, 0.82], clamp01(weave * 0.42 + rip * 0.35 + fold * 0.28));
    shade(o, 0.84 + wear * 0.22);
    o.rough = clamp01(0.8 + (1 - rip) * 0.12 - wear * 0.06);
    o.metal = 0.02;
  },
  rubber(u: number, v: number, o: Texel) {
    // Stippled vulcanized tire / weapon grip rubber polymer with micro-pebble grain & molding ribs.
    const c = cells(u, v, 42, 141);
    const pebble = smoothstep(0.55, 0.1, c.f1);
    const rib = 0.5 + 0.5 * Math.sin(v * 16 * Math.PI * 2);
    const dust = fbm(u, v, 8, 4, 143);
    o.h = 0.34 + pebble * 0.44 + rib * 0.12 + dust * 0.1;
    mix3(o, [0.22, 0.23, 0.24], [0.42, 0.42, 0.41], clamp01(pebble * 0.4 + dust * 0.45));
    o.rough = clamp01(0.76 + (1 - pebble) * 0.14 + dust * 0.08);
    o.metal = 0.02;
  },
  leather(u: number, v: number, o: Texel) {
    // Pebbled cockpit & bolster leather with organic Voronoi hide cells & subtle saddle-stitch crease.
    const w = fbm(u, v, 6, 3, 151);
    const c = cells(u + w * 0.03, v + w * 0.03, 28, 153);
    const crease = smoothstep(0.0, 0.14, c.f2 - c.f1);
    const grain = 0.5 + 0.5 * Math.sin(c.id * 22);
    const seam = smoothstep(0.008, 0.022, Math.abs(v * 2 - Math.round(v * 2)));
    const stitch = seam < 0.7 ? (Math.sin(u * 48 * Math.PI * 2) > 0.3 ? 1 : 0) : 0;
    o.h = 0.32 + crease * (0.48 + grain * 0.14) - (1 - seam) * 0.24 + stitch * 0.16;
    mix3(o, [0.46, 0.44, 0.42], [0.74, 0.71, 0.68], clamp01(crease * 0.55 + w * 0.3 + stitch * 0.25));
    o.rough = clamp01(0.4 + (1 - crease) * 0.26 + w * 0.1);
    o.metal = 0.02;
  },
  cave_rock(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 5, 5, 161);
    const strata = fbm(u * 0.6, v * 3.2, 6, 4, 163);
    const fine = fbm(u, v, 32, 3, 167);
    o.h = strata * 0.52 + w * 0.28 + fine * 0.2;
    mix3(o, [0.06, 0.075, 0.095], [0.22, 0.25, 0.29], clamp01(o.h));
    o.rough = clamp01(0.68 - strata * 0.32);
    o.metal = 0.02;
  },
  palm_bark(u: number, v: number, o: Texel) {
    const ring = 0.5 + 0.5 * Math.sin((v * 14 + fbm(u, v, 4, 2, 171) * 0.4) * Math.PI * 2);
    const fiber = fbm(u * 6, v * 0.8, 12, 4, 173);
    o.h = ring * 0.45 + fiber * 0.55;
    mix3(o, [0.24, 0.21, 0.17], [0.46, 0.41, 0.34], o.h);
    o.rough = 0.9;
    o.metal = 0;
  },
  lava_crust(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 5, 5, 181);
    const fine = fbm(u, v, 28, 3, 183);
    o.h = w * 0.65 + fine * 0.35;
    mix3(o, [0.05, 0.05, 0.055], [0.18, 0.175, 0.17], o.h);
    o.rough = clamp01(0.64 - w * 0.28);
    o.metal = 0.04;
  },
  plaster(u: number, v: number, o: Texel) {
    const w = fbm(u, v, 5, 5, 191);
    const damp = smoothstep(0.45, 0.85, fbm(u, v * 0.5, 4, 4, 193));
    const fine = fbm(u, v, 24, 3, 197);
    o.h = 0.45 + w * 0.35 + fine * 0.2 - damp * 0.18;
    mix3(o, [0.58, 0.52, 0.43], [0.78, 0.72, 0.61], clamp01(o.h));
    shade(o, 1 - damp * 0.22);
    o.rough = clamp01(0.84 - damp * 0.16);
    o.metal = 0;
  },
  brick(u: number, v: number, o: Texel) {
    const rows = 10;
    const cols = 5;
    const row = Math.floor(v * rows);
    const fu = (u * cols + (row % 2) * 0.5) % 1;
    const fv = (v * rows) % 1;
    const mortar = fu < 0.07 || fu > 0.93 || fv < 0.12 || fv > 0.88;
    const n = fbm(u, v, 16, 3, 211);
    o.h = mortar ? 0.15 + n * 0.15 : 0.62 + n * 0.35;
    if (mortar) mix3(o, [0.46, 0.44, 0.4], [0.58, 0.55, 0.5], n);
    else mix3(o, [0.38, 0.18, 0.13], [0.56, 0.27, 0.18], hash2(Math.floor(u * cols + (row % 2) * 0.5), row, 223));
    o.rough = mortar ? 0.92 : 0.82;
    o.metal = 0;
  },
  corrugated(u: number, v: number, o: Texel) {
    const rib = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 14);
    const rust = smoothstep(0.56, 0.86, fbm(u, v, 7, 4, 229));
    o.h = rib * 0.8 + fbm(u, v, 24, 2, 233) * 0.2;
    mix3(o, [0.36, 0.39, 0.42], [0.58, 0.6, 0.61], rib * 0.6);
    if (rust > 0.05) {
      o.r = lerp(o.r, 0.44, rust * 0.72);
      o.g = lerp(o.g, 0.21, rust * 0.72);
      o.b = lerp(o.b, 0.1, rust * 0.72);
    }
    o.rough = clamp01(0.46 + rust * 0.42);
    o.metal = clamp01(0.76 - rust * 0.68);
  },
  painted_wood(u: number, v: number, o: Texel) {
    const plank = Math.floor(v * 6);
    const gap = Math.abs(((v * 6) % 1) - 0.5) > 0.46;
    const grain = fbm(u * 2, v * 12, 8, 4, 239);
    const peel = smoothstep(0.62, 0.82, fbm(u, v, 9, 4, 241));
    o.h = gap ? 0.12 : 0.55 + grain * 0.28 - peel * 0.18;
    const raw = [0.32, 0.24, 0.16] as const;
    mix3(o, [0.22, 0.39, 0.38], [0.34, 0.52, 0.5], hash2(0, plank, 251) * 0.7 + grain * 0.3);
    if (peel > 0.05) {
      o.r = lerp(o.r, raw[0], peel * 0.8);
      o.g = lerp(o.g, raw[1], peel * 0.8);
      o.b = lerp(o.b, raw[2], peel * 0.8);
    }
    o.rough = clamp01(0.66 + peel * 0.24);
    o.metal = 0;
  },
  cobble(u: number, v: number, o: Texel) {
    const c = cells(u, v, 9, 257);
    const gap = smoothstep(0.08, 0.22, c.f2 - c.f1);
    const n = fbm(u, v, 20, 3, 263);
    o.h = gap * (0.62 + n * 0.32) + (1 - gap) * 0.18;
    mix3(o, [0.22, 0.21, 0.19], [0.46, 0.43, 0.39], c.id * 0.65 + n * 0.35);
    shade(o, 0.68 + gap * 0.36);
    o.rough = clamp01(0.76 - gap * 0.14);
    o.metal = 0;
  },
} satisfies Record<string, SurfaceFn>;

export type SurfaceName = keyof typeof SURFACES;

const NORMAL_STRENGTH: Record<SurfaceName, number> = {
  jungle: 5.5,
  sand: 3.6,
  basalt: 8.0,
  concrete: 4.0,
  asphalt: 3.5,
  ash: 5.5,
  metal: 1.7,
  stone: 6.8,
  gunmetal: 1.85,
  titanium: 2.1,
  carbon: 3.4,
  fabric: 3.8,
  rubber: 4.2,
  leather: 3.2,
  cave_rock: 7.4,
  palm_bark: 5.2,
  lava_crust: 7.0,
  plaster: 3.8,
  brick: 5.6,
  corrugated: 6.2,
  painted_wood: 4.2,
  cobble: 6.4,
};

const CAVITY_STRENGTH: Record<SurfaceName, number> = {
  jungle: 1.1,
  sand: 0.5,
  basalt: 1.5,
  concrete: 1.15,
  asphalt: 0.9,
  ash: 1.0,
  metal: 0.95,
  stone: 1.45,
  gunmetal: 1.0,
  titanium: 1.05,
  carbon: 1.25,
  fabric: 1.35,
  rubber: 1.3,
  leather: 1.15,
  cave_rock: 1.45,
  palm_bark: 1.2,
  lava_crust: 1.4,
  plaster: 1.05,
  brick: 1.35,
  corrugated: 1.15,
  painted_wood: 1.1,
  cobble: 1.45,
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
  const s = (NORMAL_STRENGTH[name] * (size / 512)) / 4;
  const cavK = CAVITY_STRENGTH[name];
  for (let y = 0; y < size; y++) {
    const ym = ((y + size - 1) % size) * size;
    const y0 = y * size;
    const yp = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const xm = (x + size - 1) % size;
      const xp = (x + 1) % size;
      const tl = h[ym + xm]!;
      const t = h[ym + x]!;
      const tr = h[ym + xp]!;
      const l = h[y0 + xm]!;
      const c = h[y0 + x]!;
      const r = h[y0 + xp]!;
      const bl = h[yp + xm]!;
      const b = h[yp + x]!;
      const br = h[yp + xp]!;
      // 3x3 Sobel normal derivation for smoother, sharper relief.
      const nx = (tl + 2 * l + bl - (tr + 2 * r + br)) * s;
      const ny = (tl + 2 * t + tr - (bl + 2 * b + br)) * s;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const k = (y0 + x) * 4;
      detail[k] = (nx * inv * 0.5 + 0.5) * 255;
      detail[k + 1] = (ny * inv * 0.5 + 0.5) * 255;
      // Local cavity ambient occlusion baked softly into albedo crevices.
      const avg = (tl + t + tr + l + r + bl + b + br) * 0.125;
      const ao = clamp01(1 - Math.max(0, avg - c) * cavK * 2.4);
      albedo[k] = albedo[k]! * ao;
      albedo[k + 1] = albedo[k + 1]! * ao;
      albedo[k + 2] = albedo[k + 2]! * ao;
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
  /** High-frequency tiling micro-detail (normal.xy, roughness perturbation, cavity AO). */
  micro: THREE.DataTexture;
}

export function surfaceTextures(s: Surface, aniso: number, micro: THREE.DataTexture): SurfacePair {
  return {
    albedo: finish(new THREE.DataTexture(s.albedo, s.size, s.size, THREE.RGBAFormat), true, aniso),
    detail: finish(new THREE.DataTexture(s.detail, s.size, s.size, THREE.RGBAFormat), false, aniso),
    micro,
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

/** High-frequency micro-detail map: R/G = micro-normal, B = roughness variance, A = micro-AO. */
export function microDetailTexture(size = 256, aniso = 8): THREE.DataTexture {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const fine = fbm(u, v, 16, 4, 401);
      const grain = tile(u, v, 64, 409);
      const pore = cells(u, v, 18, 419);
      const pit = smoothstep(0.12, 0.34, pore.f1);
      h[y * size + x] = fine * 0.55 + grain * 0.25 + pit * 0.2;
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = ((y + size - 1) % size) * size;
    const y0 = y * size;
    const yp = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const xm = (x + size - 1) % size;
      const xp = (x + 1) % size;
      const nx = (h[ym + xm]! + 2 * h[y0 + xm]! + h[yp + xm]! - (h[ym + xp]! + 2 * h[y0 + xp]! + h[yp + xp]!)) * 1.4;
      const ny = (h[ym + xm]! + 2 * h[ym + x]! + h[ym + xp]! - (h[yp + xm]! + 2 * h[yp + x]! + h[yp + xp]!)) * 1.4;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const k = (y0 + x) * 4;
      const c = h[y0 + x]!;
      const avg = (h[ym + x]! + h[yp + x]! + h[y0 + xm]! + h[y0 + xp]!) * 0.25;
      data[k] = (nx * inv * 0.5 + 0.5) * 255;
      data[k + 1] = (ny * inv * 0.5 + 0.5) * 255;
      data[k + 2] = clamp01(0.5 + (c - 0.5) * 0.9) * 255;
      data[k + 3] = clamp01(1 - Math.max(0, avg - c) * 3.2) * 255;
    }
  }
  return finish(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), false, aniso);
}

/** Tiling water normals from multi-band directional swell + capillary waves. */
export function waterNormals(size = 512): THREE.DataTexture {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = fbm(u, v, 4, 2, 7) * 2.1;
      let s = 0;
      for (const [kx, ky, a, p] of [
        [3, 1, 0.48, 0],
        [-2, 4, 0.34, 1.7],
        [6, -3, 0.23, 4],
        [5, 7, 0.17, 2.2],
        [-9, 4, 0.11, 0.6],
        [12, 9, 0.075, 3],
        [-15, -11, 0.05, 1.1],
      ] as const) {
        s += a * (1 - Math.abs(Math.sin((kx * u + ky * v) * Math.PI + p + warp)));
      }
      h[y * size + x] = s + fbm(u, v, 20, 3, 9) * 0.32;
    }
  }
  const data = new Uint8Array(size * size * 4);
  const s = 1.65 * (size / 256);
  for (let y = 0; y < size; y++) {
    const ym = ((y + size - 1) % size) * size;
    const y0 = y * size;
    const yp = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const xm = (x + size - 1) % size;
      const xp = (x + 1) % size;
      const nx = (h[ym + xm]! + 2 * h[y0 + xm]! + h[yp + xm]! - (h[ym + xp]! + 2 * h[y0 + xp]! + h[yp + xp]!)) * s;
      const ny = (h[ym + xm]! + 2 * h[ym + x]! + h[ym + xp]! - (h[yp + xm]! + 2 * h[yp + x]! + h[yp + xp]!)) * s;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const k = (y0 + x) * 4;
      data[k] = (nx * inv * 0.5 + 0.5) * 255;
      data[k + 1] = (ny * inv * 0.5 + 0.5) * 255;
      data[k + 2] = clamp01(h[y0 + x]! / 1.65) * 255;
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
  const n = palm ? 48 : 38;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = 500 - t * 482;
    const len = palm ? 120 * Math.sin(Math.PI * (0.12 + 0.84 * (1 - t * 0.86))) : 118 * Math.pow(1 - t, 0.78) * smoothstep(0, 0.12, t + 0.05) + 4;
    for (const s of [-1, 1]) {
      const shadeK = 0.74 + 0.52 * hash2(i, s + 2, 5);
      const tipX = 128 + s * len;
      const tipY = y - len * (palm ? 0.52 : 0.28);
      const g = ctx.createLinearGradient(128, y, tipX, tipY);
      const a = palm ? [64, 102, 34] : [48, 96, 32];
      g.addColorStop(0, `rgb(${a[0]! * 0.55 * shadeK},${a[1]! * 0.65 * shadeK},${a[2]! * 0.55 * shadeK})`);
      g.addColorStop(0.55, `rgb(${a[0]! * 1.05 * shadeK},${a[1]! * 1.12 * shadeK},${a[2]! * 0.95 * shadeK})`);
      g.addColorStop(1, `rgb(${a[0]! * 1.42 * shadeK},${a[1]! * 1.32 * shadeK},${a[2]! * 1.08 * shadeK})`);
      ctx.fillStyle = g;
      const w = palm ? 5.2 : 8.6;
      ctx.beginPath();
      ctx.moveTo(128, y + w);
      ctx.quadraticCurveTo(128 + s * len * 0.5, y - len * 0.12 + w * 0.62, tipX, tipY);
      ctx.quadraticCurveTo(128 + s * len * 0.45, y - len * 0.24 - w * 0.62, 128, y - w);
      ctx.fill();
      ctx.strokeStyle = `rgba(${a[0]! * 1.5},${a[1]! * 1.55},${a[2]! * 1.1},0.35)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(128 + s * len * 0.48, y - len * 0.18, tipX, tipY);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = palm ? "#7b7b3a" : "#4b5d26";
  ctx.lineWidth = palm ? 5 : 4;
  ctx.beginPath();
  ctx.moveTo(128, 511);
  ctx.lineTo(128, 16);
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
