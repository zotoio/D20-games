import { SeededRng } from "@demos/core";

/** Seeded gradient noise over 3D space, so a planet has no seams or poles. Output is roughly -1 to 1. */
export class Noise3 {
  private readonly perm = new Uint8Array(512);

  constructor(seed: number) {
    const rng = new SeededRng(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [p[i], p[j]] = [p[j]!, p[i]!];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]!;
  }

  get(x: number, y: number, z: number): number {
    const P = this.perm;
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const fz = Math.floor(z);
    const X = fx & 255;
    const Y = fy & 255;
    const Z = fz & 255;
    x -= fx;
    y -= fy;
    z -= fz;
    const u = x * x * x * (x * (x * 6 - 15) + 10);
    const v = y * y * y * (y * (y * 6 - 15) + 10);
    const w = z * z * z * (z * (z * 6 - 15) + 10);
    const A = P[X]! + Y;
    const AA = P[A]! + Z;
    const AB = P[A + 1]! + Z;
    const B = P[X + 1]! + Y;
    const BA = P[B]! + Z;
    const BB = P[B + 1]! + Z;
    const x1 = x - 1;
    const y1 = y - 1;
    const z1 = z - 1;
    const a0 = grad(P[AA]!, x, y, z);
    const a = a0 + u * (grad(P[BA]!, x1, y, z) - a0);
    const b0 = grad(P[AB]!, x, y1, z);
    const b = b0 + u * (grad(P[BB]!, x1, y1, z) - b0);
    const c0 = grad(P[AA + 1]!, x, y, z1);
    const c = c0 + u * (grad(P[BA + 1]!, x1, y, z1) - c0);
    const d0 = grad(P[AB + 1]!, x, y1, z1);
    const d = d0 + u * (grad(P[BB + 1]!, x1, y1, z1) - d0);
    const lo = a + v * (b - a);
    return lo + w * (c + v * (d - c) - lo);
  }

  /** Summed octaves of a point given in metres, the first one `size` metres across. */
  fbm(x: number, y: number, z: number, size: number, octaves: number, gain = 0.5): number {
    let k = 1 / size;
    let amp = 1;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.get(x * k + o * 17.3, y * k - o * 9.1, z * k + o * 5.7);
      norm += amp;
      amp *= gain;
      k *= 2.03;
    }
    return (sum / norm) * 1.5;
  }

  /** Sharp crests, 0 to 1. */
  ridged(x: number, y: number, z: number, size: number, octaves: number): number {
    let k = 1 / size;
    let amp = 1;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      const v = 1 - Math.abs(this.get(x * k + o * 31.7, y * k + o * 11.3, z * k - o * 7.9)) * 1.6;
      sum += amp * (v > 0 ? v * v : 0);
      norm += amp;
      amp *= 0.5;
      k *= 2.07;
    }
    return sum / norm;
  }

  /** Scattered points: distance to the nearest in cell units, and a random number that belongs to it. */
  cell(x: number, y: number, z: number, size: number): { d: number; id: number } {
    const P = this.perm;
    const px = x / size;
    const py = y / size;
    const pz = z / size;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const iz = Math.floor(pz);
    let best = 9;
    let id = 0;
    for (let k = -1; k <= 1; k++) {
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const h = P[(P[(P[(ix + i) & 255]! + iy + j) & 255]! + iz + k) & 255]!;
          const dx = ix + i + 0.15 + 0.7 * (h / 255) - px;
          const dy = iy + j + 0.15 + 0.7 * (P[h + 1]! / 255) - py;
          const dz = iz + k + 0.15 + 0.7 * (P[h + 2]! / 255) - pz;
          const d = dx * dx + dy * dy + dz * dz;
          if (d < best) {
            best = d;
            id = P[h + 3]! / 255;
          }
        }
      }
    }
    CELL.d = Math.sqrt(best);
    CELL.id = id;
    return CELL;
  }
}

const CELL = { d: 0, id: 0 };

function grad(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}
