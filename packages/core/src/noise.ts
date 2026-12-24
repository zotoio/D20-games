import { SeededRng } from "./rng.ts";

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GX = [1, -1, 1, -1, 0.7071, -0.7071, 0.7071, -0.7071, 0, 0, 1.0, -1.0];
const GY = [0.7071, 0.7071, -0.7071, -0.7071, 1, 1, -1, -1, 1, -1, 0, 0];

/** Seeded 2D simplex noise plus the fractal variants terrain needs. Output is roughly -1..1. */
export class Noise2D {
  private readonly perm = new Uint8Array(512);
  private readonly grad = new Uint8Array(512);

  constructor(seed: number) {
    const rng = new SeededRng(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = p[i]!;
      p[i] = p[j]!;
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255]!;
      this.grad[i] = this.perm[i]! % 12;
    }
  }

  get(x: number, y: number): number {
    const s = (x + y) * F2;
    const i = Math.floor(x + s);
    const j = Math.floor(y + s);
    const t = (i + j) * G2;
    const x0 = x - (i - t);
    const y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = 1 - i1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    let n = 0;
    let q = 0.5 - x0 * x0 - y0 * y0;
    if (q > 0) {
      const g = this.grad[ii + this.perm[jj]!]!;
      q *= q;
      n += q * q * (GX[g]! * x0 + GY[g]! * y0);
    }
    q = 0.5 - x1 * x1 - y1 * y1;
    if (q > 0) {
      const g = this.grad[ii + i1 + this.perm[jj + j1]!]!;
      q *= q;
      n += q * q * (GX[g]! * x1 + GY[g]! * y1);
    }
    q = 0.5 - x2 * x2 - y2 * y2;
    if (q > 0) {
      const g = this.grad[ii + 1 + this.perm[jj + 1]!]!;
      q *= q;
      n += q * q * (GX[g]! * x2 + GY[g]! * y2);
    }
    return 70 * n;
  }

  fbm(x: number, y: number, octaves: number, gain = 0.5, lacunarity = 2.03): number {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.get(x, y);
      norm += amp;
      amp *= gain;
      x = x * lacunarity + 17.13;
      y = y * lacunarity - 9.71;
    }
    return sum / norm;
  }

  /** Ridged multifractal, 0..1 with sharp crests. */
  ridged(x: number, y: number, octaves: number): number {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      const v = 1 - Math.abs(this.get(x, y));
      sum += amp * v * v;
      norm += amp;
      amp *= 0.5;
      x = x * 2.07 + 31.7;
      y = y * 2.07 + 11.3;
    }
    return sum / norm;
  }
}
