import { Noise2D, SeededRng, clamp01, smoothstep } from "@demos/core";
import type { CircuitDef } from "../content/circuits.ts";
import type { Track } from "./track.ts";

/** Metres past the rail before the ground may rise over the road, a little more than one grid cell. */
const APRON = 11;
const SPLAT = 120;
const climb = (d: number): number => (d < APRON ? 0 : (d - APRON) * 0.9 + (d - APRON) ** 2 * 0.014);

/** Height maps. Each says how high wild land is at a point, before the road is cut through it. `far` is 0 near the road and 1 at the edge of the map. */
const LAND: Record<CircuitDef["ground"], ((seed: number) => (x: number, z: number, far: number, beside: number) => number) | null> = {
  void: null,
  canyon: (seed) => {
    const n = new Noise2D(seed);
    const m = new Noise2D(seed + 1);
    return (x, z, far) => {
      const warp = m.fbm(x * 0.0021, z * 0.0021, 3) * 90;
      const plateau = n.fbm((x + warp) * 0.0031, (z - warp) * 0.0031, 4);
      const mesa = 62 * smoothstep(-0.02, 0.1, plateau) + 46 * smoothstep(0.24, 0.33, plateau) + 34 * smoothstep(0.44, 0.5, plateau);
      const folds = n.ridged(x * 0.009, z * 0.009, 4) * 15 + m.fbm(x * 0.03, z * 0.03, 3) * 4;
      return -6 + mesa + folds + far * far * 150;
    };
  },
  atoll: (seed) => {
    const n = new Noise2D(seed);
    const m = new Noise2D(seed + 1);
    return (x, z, far, beside) => {
      const isle = n.fbm(x * 0.0036, z * 0.0036, 4);
      const bar = 1.7 - beside * 0.055 + m.fbm(x * 0.017, z * 0.017, 3) * 5;
      const land = -13 + 40 * smoothstep(0.12, 0.62, isle) + m.ridged(x * 0.012, z * 0.012, 3) * 5;
      return Math.max(land - far * 20, beside < 90 ? bar : -20);
    };
  },
};

/** The ground as a square of heights, with the distance to the road kept beside it. */
export class Ground {
  /** Cells along one side, and metres across all of them. */
  readonly cells: number;
  readonly size: number;
  readonly cx: number;
  readonly cz: number;
  readonly heights: Float32Array;
  readonly beside: Float32Array;

  constructor(track: Track, cells = 236) {
    const make = LAND[track.def.ground];
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of track.points) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[2]);
      z1 = Math.max(z1, p[2]);
    }
    this.cells = cells;
    this.size = Math.max(x1 - x0, z1 - z0) + 620;
    this.cx = (x0 + x1) / 2;
    this.cz = (z0 + z1) / 2;
    const side = cells + 1;
    this.heights = new Float32Array(side * side).fill(-200);
    this.beside = new Float32Array(side * side).fill(SPLAT);
    if (!make) return;

    const step = this.size / cells;
    const cap = new Float32Array(side * side).fill(Infinity);
    const [ox, oz] = [this.cx - this.size / 2, this.cz - this.size / 2];
    for (const { place, half } of track.lanes(3)) {
      const under = place.p[1] - half * Math.abs(place.r[1]) - 2.8;
      const span = Math.ceil((SPLAT + half) / step);
      const [ci, cj] = [Math.round((place.p[0] - ox) / step), Math.round((place.p[2] - oz) / step)];
      for (let j = Math.max(0, cj - span); j <= Math.min(cells, cj + span); j++)
        for (let i = Math.max(0, ci - span); i <= Math.min(cells, ci + span); i++) {
          const d = Math.max(0, Math.hypot(ox + i * step - place.p[0], oz + j * step - place.p[2]) - half);
          if (d >= SPLAT) continue;
          const k = j * side + i;
          cap[k] = Math.min(cap[k]!, under + climb(d));
          this.beside[k] = Math.min(this.beside[k]!, d);
        }
    }
    const land = make(new SeededRng(track.seed).fork(track.def.name).int(1, 1e9));
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) {
        const [x, z] = [ox + i * step, oz + j * step];
        const k = j * side + i;
        const edge = clamp01((Math.max(Math.abs(x - this.cx), Math.abs(z - this.cz)) / (this.size / 2) - 0.62) / 0.38);
        this.heights[k] = Math.min(land(x, z, edge, this.beside[k]!), cap[k]!);
      }
  }

  get empty(): boolean {
    return this.heights[0]! <= -200;
  }

  private read(row: Float32Array, x: number, z: number): number {
    const f = (v: number, c: number) => Math.min(this.cells - 1e-4, Math.max(0, ((v - c) / this.size + 0.5) * this.cells));
    const [u, v] = [f(x, this.cx), f(z, this.cz)];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    const k = j * (this.cells + 1) + i;
    const top = row[k]! + (row[k + 1]! - row[k]!) * a;
    const low = row[k + this.cells + 1]! + (row[k + this.cells + 2]! - row[k + this.cells + 1]!) * a;
    return top + (low - top) * b;
  }

  height(x: number, z: number): number {
    return this.read(this.heights, x, z);
  }

  /** Rise over run. */
  slope(x: number, z: number, d = 5): number {
    return Math.hypot(this.height(x + d, z) - this.height(x - d, z), this.height(x, z + d) - this.height(x, z - d)) / (2 * d);
  }
}
