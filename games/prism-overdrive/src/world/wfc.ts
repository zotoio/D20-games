import type { SeededRng } from "@demos/core";

/** Faces of a cell, in the order sockets are written: across (+x, -x), up and down, along (+z, -z). */
const STEPS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

export interface Tile {
  id: string;
  /** How often it is picked compared with the others. */
  weight: number;
  /** What each face looks like. Two tiles may touch when the faces between them match. */
  sockets: readonly [xp: string, xn: string, yp: string, yn: string, zp: string, zn: string];
}
export interface Grid {
  size: readonly [x: number, y: number, z: number];
  /** The last slice along z touches the first. */
  ring: boolean;
}

/**
 * Wave Function Collapse on a box of up to 31 kinds of tile. Every cell starts as every tile that
 * `allow` lets it be, the least certain cell is settled first, and each choice is pushed out until
 * all neighbours agree. A dead end starts again with new draws. Throws when nothing fits.
 */
export function collapse(tiles: readonly Tile[], grid: Grid, allow: (tile: Tile, x: number, y: number, z: number) => boolean, rng: SeededRng, tries = 24): Int8Array {
  if (tiles.length > 31) throw new Error("At most 31 tiles");
  const [w, h, d] = grid.size;
  const n = w * h * d;
  const at = (x: number, y: number, z: number) => x + w * (y + h * z);
  // For each face and tile, the tiles that may sit on the other side of it.
  const fits = STEPS.map((_, face) => tiles.map((t) => tiles.reduce((bits, o, i) => (o.sockets[face ^ 1] === t.sockets[face] ? bits | (1 << i) : bits), 0)));
  const next = new Int32Array(n * 6).fill(-1);
  const start = new Int32Array(n);
  for (let z = 0; z < d; z++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = at(x, y, z);
        start[c] = tiles.reduce((bits, t, i) => (allow(t, x, y, z) ? bits | (1 << i) : bits), 0);
        STEPS.forEach(([dx, dy, dz], face) => {
          const [ax, ay] = [x + dx, y + dy];
          const az = grid.ring ? (z + dz + d) % d : z + dz;
          if (ax >= 0 && ax < w && ay >= 0 && ay < h && az >= 0 && az < d) next[c * 6 + face] = at(ax, ay, az);
        });
      }

  const wave = new Int32Array(n);
  const spread = (queue: number[]): boolean => {
    while (queue.length) {
      const c = queue.pop()!;
      for (let face = 0; face < 6; face++) {
        const to = next[c * 6 + face]!;
        if (to < 0) continue;
        let may = 0;
        for (let bits = wave[c]!; bits; bits &= bits - 1) may |= fits[face]![31 - Math.clz32(bits & -bits)]!;
        const left = wave[to]! & may;
        if (left === wave[to]) continue;
        if (!left) return false;
        wave[to] = left;
        queue.push(to);
      }
    }
    return true;
  };

  for (let attempt = 0; attempt < tries; attempt++) {
    const draw = rng.fork(`attempt ${attempt}`);
    wave.set(start);
    if (wave.some((bits) => bits === 0)) throw new Error("A cell allows no tile at all");
    let fine = spread(Array.from({ length: n }, (_, i) => i));
    while (fine) {
      let pick = -1;
      let least = Infinity;
      for (let c = 0; c < n; c++) {
        const bits = wave[c]!;
        if ((bits & (bits - 1)) === 0) continue;
        let sum = 0;
        let log = 0;
        for (let b = bits; b; b &= b - 1) {
          const p = tiles[31 - Math.clz32(b & -b)]!.weight;
          sum += p;
          log += p * Math.log(p);
        }
        const doubt = Math.log(sum) - log / sum + draw.next() * 1e-3;
        if (doubt < least) [least, pick] = [doubt, c];
      }
      if (pick < 0) return Int8Array.from(wave, (bits) => 31 - Math.clz32(bits));
      let total = 0;
      for (let b = wave[pick]!; b; b &= b - 1) total += tiles[31 - Math.clz32(b & -b)]!.weight;
      let roll = draw.next() * total;
      let chosen = 0;
      for (let b = wave[pick]!; b; b &= b - 1) {
        chosen = b & -b;
        roll -= tiles[31 - Math.clz32(chosen)]!.weight;
        if (roll <= 0) break;
      }
      wave[pick] = chosen;
      fine = spread([pick]);
    }
  }
  throw new Error("No arrangement of the tiles fits");
}

/** Every pair of touching cells whose faces disagree. Empty for a good result. */
export function clashes(tiles: readonly Tile[], grid: Grid, cells: Int8Array): number {
  const [w, h, d] = grid.size;
  let bad = 0;
  for (let z = 0; z < d; z++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (const face of [0, 2, 4]) {
          const [dx, dy, dz] = STEPS[face]!;
          const az = grid.ring ? (z + dz) % d : z + dz;
          if (x + dx >= w || y + dy >= h || az >= d) continue;
          const [a, b] = [tiles[cells[x + w * (y + h * z)]!]!, tiles[cells[x + dx + w * (y + dy + h * az)]!]!];
          if (a.sockets[face] !== b.sockets[face + 1]) bad++;
        }
  return bad;
}
