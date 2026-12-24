import { clamp } from "@demos/core";
import { faceDir } from "./cube.ts";
import type { Paint, Planet } from "./planet.ts";
import { v3 } from "./vec.ts";

/** Squares along one side of a chunk of ground. */
export const GRID = 24;
const N = GRID + 1;
/** The surface, then a strip hanging from each edge to hide the step to a coarser neighbour. */
export const VERTS = N * N + N * 4;
/** Texture coordinates repeat after this many metres, which keeps them small enough for a float. */
export const WRAP = 512;

export interface ChunkRef {
  face: number;
  level: number;
  i: number;
  j: number;
}
export interface ChunkData {
  /** Middle of the chunk, in metres from the planet's centre. Positions are relative to it. */
  origin: [number, number, number];
  radius: number;
  position: Float32Array;
  normal: Float32Array;
  color: Float32Array;
  /** Glow, liquid and roughness. */
  aux: Float32Array;
  /** Where the ground textures are sampled. */
  tex: Float32Array;
}

export const chunkKey = (c: ChunkRef): string => `${c.face}/${c.level}/${c.i}/${c.j}`;
export const chunkSpan = (radius: number, level: number): number => (radius * Math.PI) / 2 / 2 ** level;

/** Meshes one square of a planet. Pure, so it can run in a worker. */
export function buildChunk(p: Planet, c: ChunkRef): ChunkData {
  const M = N + 2;
  const n = 2 ** c.level;
  const dirs = new Float64Array(M * M * 3);
  const hs = new Float64Array(M * M);
  const marks = new Float32Array(M * M * 2);
  const d = v3();
  for (let b = 0; b < M; b++) {
    for (let a = 0; a < M; a++) {
      const u = ((c.i + clamp((a - 1) / GRID, -1, 2)) / n) * 2 - 1;
      const v = ((c.j + clamp((b - 1) / GRID, -1, 2)) / n) * 2 - 1;
      faceDir(c.face, u, v, d);
      const k = b * M + a;
      dirs[k * 3] = d.x;
      dirs[k * 3 + 1] = d.y;
      dirs[k * 3 + 2] = d.z;
      hs[k] = p.ground(d);
      marks[k * 2] = p.marks.glow;
      marks[k * 2 + 1] = p.marks.accent;
    }
  }
  const sea = p.biome.sea?.level ?? -Infinity;
  const mid = (1 + (GRID >> 1)) * M + 1 + (GRID >> 1);
  const rm = p.radius + Math.max(hs[mid]!, sea);
  const origin: [number, number, number] = [dirs[mid * 3]! * rm, dirs[mid * 3 + 1]! * rm, dirs[mid * 3 + 2]! * rm];
  const wrap = origin.map((o) => ((o % WRAP) + WRAP) % WRAP);
  const position = new Float32Array(VERTS * 3);
  const normal = new Float32Array(VERTS * 3);
  const color = new Float32Array(VERTS * 3);
  const aux = new Float32Array(VERTS * 3);
  const tex = new Float32Array(VERTS * 3);
  const o: Paint = { r: 0, g: 0, b: 0, glow: 0, liquid: 0, rough: 1 };
  const at = (k: number, axis: number): number => dirs[k * 3 + axis]! * (p.radius + Math.max(hs[k]!, sea));
  let radius = 0;
  for (let b = 0; b < N; b++) {
    for (let a = 0; a < N; a++) {
      const k = (b + 1) * M + a + 1;
      const v = b * N + a;
      const e0 = k - 1;
      const e1 = k + 1;
      const n0 = k - M;
      const n1 = k + M;
      const ex = at(e1, 0) - at(e0, 0);
      const ey = at(e1, 1) - at(e0, 1);
      const ez = at(e1, 2) - at(e0, 2);
      const fx = at(n1, 0) - at(n0, 0);
      const fy = at(n1, 1) - at(n0, 1);
      const fz = at(n1, 2) - at(n0, 2);
      let nx = ey * fz - ez * fy;
      let ny = ez * fx - ex * fz;
      let nz = ex * fy - ey * fx;
      const l = Math.hypot(nx, ny, nz) || 1;
      d.x = dirs[k * 3]!;
      d.y = dirs[k * 3 + 1]!;
      d.z = dirs[k * 3 + 2]!;
      const s = nx * d.x + ny * d.y + nz * d.z < 0 ? -1 / l : 1 / l;
      nx *= s;
      ny *= s;
      nz *= s;
      p.paint(d, hs[k]!, 1 - (nx * d.x + ny * d.y + nz * d.z), marks[k * 2]!, marks[k * 2 + 1]!, o);
      const q = v * 3;
      for (let x = 0; x < 3; x++) {
        const w = at(k, x) - origin[x]!;
        position[q + x] = w;
        tex[q + x] = w + wrap[x]!;
      }
      radius = Math.max(radius, Math.hypot(position[q]!, position[q + 1]!, position[q + 2]!));
      normal[q] = nx;
      normal[q + 1] = ny;
      normal[q + 2] = nz;
      color[q] = o.r;
      color[q + 1] = o.g;
      color[q + 2] = o.b;
      aux[q] = o.glow;
      aux[q + 1] = o.liquid;
      aux[q + 2] = o.rough;
    }
  }
  const drop = (chunkSpan(p.radius, c.level) / GRID) * 1.6;
  for (let e = 0; e < 4; e++) {
    for (let a = 0; a < N; a++) {
      const from = (e === 0 ? a : e === 1 ? (N - 1) * N + a : e === 2 ? a * N : a * N + N - 1) * 3;
      const to = (N * N + e * N + a) * 3;
      const k = 1 / Math.hypot(origin[0] + position[from]!, origin[1] + position[from + 1]!, origin[2] + position[from + 2]!);
      for (let x = 0; x < 3; x++) {
        const down = (origin[x]! + position[from + x]!) * k * drop;
        position[to + x] = position[from + x]! - down;
        tex[to + x] = tex[from + x]! - down;
        normal[to + x] = normal[from + x]!;
        color[to + x] = color[from + x]!;
        aux[to + x] = aux[from + x]!;
      }
    }
  }
  return { origin, radius: radius + drop, position, normal, color, aux, tex };
}

/** Triangles for every chunk. Faces wind outwards. */
export function chunkIndex(): Uint16Array {
  const out: number[] = [];
  for (let b = 0; b < GRID; b++) {
    for (let a = 0; a < GRID; a++) {
      const k = b * N + a;
      out.push(k, k + 1, k + N, k + 1, k + N + 1, k + N);
    }
  }
  const edge = (e: number, a: number): number => (e === 0 ? a : e === 1 ? (N - 1) * N + a : e === 2 ? a * N : a * N + N - 1);
  for (let e = 0; e < 4; e++) {
    for (let a = 0; a < GRID; a++) {
      const [p, q] = [edge(e, a), edge(e, a + 1)];
      const [r, s] = [N * N + e * N + a, N * N + e * N + a + 1];
      if (e === 0 || e === 3) out.push(p, r, q, q, r, s);
      else out.push(p, q, r, q, s, r);
    }
  }
  return new Uint16Array(out);
}

/** A flat picture of a whole world for when it is far away. sRGB, longitude along x. The alpha channel holds the glow. */
export function paintMap(p: Planet, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const hs = new Float32Array(w * h);
  const o: Paint = { r: 0, g: 0, b: 0, glow: 0, liquid: 0, rough: 1 };
  const d = v3();
  const s = (c: number): number => clamp(Math.round(c ** (1 / 2.2) * 255), 0, 255);
  for (let j = 0; j < h; j++) {
    const lat = ((j + 0.5) / h - 0.5) * Math.PI;
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w - 0.5) * Math.PI * 2;
      d.x = Math.cos(lat) * Math.cos(lon);
      d.y = Math.sin(lat);
      d.z = Math.cos(lat) * Math.sin(lon);
      const k = j * w + i;
      const g = (hs[k] = p.ground(d));
      const { glow, accent } = p.marks;
      const left = i > 0 ? hs[k - 1]! : g;
      const up = j > 0 ? hs[k - w]! : g;
      p.paint(d, g, clamp(Math.hypot(g - left, g - up) / 2600, 0, 0.3), glow, accent, o);
      const relief = clamp(1 + (g - left) / 520, 0.6, 1.4);
      out[k * 4] = s(o.r * relief);
      out[k * 4 + 1] = s(o.g * relief);
      out[k * 4 + 2] = s(o.b * relief);
      out[k * 4 + 3] = clamp(o.glow + (o.liquid && p.biome.sea?.kind === "lava" ? 1 : 0), 0, 1) * 255;
    }
  }
  return out;
}
