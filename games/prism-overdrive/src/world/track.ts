import { SeededRng, clamp, clamp01, hashString, smoothstep } from "@demos/core";
import type { CircuitDef } from "../content/circuits.ts";
import { RAMP } from "../content/tuning.ts";
import { layFeatures, type Features } from "./features.ts";
import { centreLine } from "./shape.ts";
import { add, cross, dot, scale, sub, unit, type V3 } from "./vec.ts";

/** A second lane that leaves the road, cuts the inside of a bend and comes back. */
export interface Split {
  a: number;
  b: number;
  /** 1 leaves to the right, -1 to the left. */
  side: 1 | -1;
  /** Half width of the lane, and the space between it and the road where they part. */
  half: number;
  gap: number;
  /** How far it swings out, and how high it climbs over the ground between. */
  reach: number;
  lift: number;
}

/** A place on the road: where it is, and which way right, up and ahead are there. */
export interface Place {
  p: V3;
  r: V3;
  u: V3;
  t: V3;
}

/** Share of a split, at each end, where the road is one wide sheet. */
export const MOUTH = 0.14;

/** What a stretch of road is made of, one entry per sample. */
export interface Rows {
  points: V3[];
  rights: V3[];
  ups: V3[];
  aheads: V3[];
  /** Right with the bank left out. */
  flats: V3[];
  /** Bank and corkscrews, in radians. */
  roll: Float32Array;
  /** How sharply the road bends to the right and upwards, 1/m. */
  bend: Float32Array;
  rise: Float32Array;
  flatBend: Float32Array;
  /** Metres of road for each metre along the chart. */
  stretch: Float32Array;
  /** The quick way round, metres right of the middle. */
  line: Float32Array;
}

/**
 * The road as a chart. A point is (s, x, y): metres along the middle, metres to the right of it and
 * metres above its surface. The rules live in the chart, where the road is flat, and `place` bends it
 * back into the world. `pace` says how much shorter the inside of a bend is.
 */
export class Surface {
  readonly def: CircuitDef;
  readonly length: number;
  readonly step: number;
  readonly count: number;
  readonly half: number;
  readonly rows: Rows;
  split: Split | null = null;
  features: Features = { ramps: [], pads: [], rings: [], crystals: [], barriers: [] };

  constructor(def: CircuitDef, step: number, rows: Rows) {
    this.def = def;
    this.step = step;
    this.count = rows.points.length;
    this.length = this.count * step;
    this.half = def.shape.halfWidth;
    this.rows = rows;
  }

  get points(): readonly V3[] {
    return this.rows.points;
  }
  get rights(): readonly V3[] {
    return this.rows.rights;
  }
  get ups(): readonly V3[] {
    return this.rows.ups;
  }
  get aheads(): readonly V3[] {
    return this.rows.aheads;
  }
  get flats(): readonly V3[] {
    return this.rows.flats;
  }
  get bend(): Float32Array {
    return this.rows.bend;
  }
  get rise(): Float32Array {
    return this.rows.rise;
  }
  get flatBend(): Float32Array {
    return this.rows.flatBend;
  }
  get line(): Float32Array {
    return this.rows.line;
  }

  wrap(s: number): number {
    const w = s % this.length;
    return w < 0 ? w + this.length : w;
  }

  /** Shortest way along the road from one place to another, negative when it is behind. */
  gap(from: number, to: number): number {
    const d = this.wrap(to - from);
    return d > this.length / 2 ? d - this.length : d;
  }

  sample(row: Float32Array, s: number): number {
    const f = this.wrap(s) / this.step;
    const i = Math.floor(f) % this.count;
    return row[i]! + (row[(i + 1) % this.count]! - row[i]!) * (f - Math.floor(f));
  }

  /** How far through the split a point is, 0 to 1, or -1 outside it. */
  along(s: number): number {
    const { split } = this;
    if (!split) return -1;
    const w = this.wrap(s);
    return w >= split.a && w <= split.b ? (w - split.a) / (split.b - split.a) : -1;
  }

  /** The outer edges of the driveable sheet. */
  edges(s: number): [left: number, right: number] {
    const u = this.along(s);
    if (u < 0) return [-this.half, this.half];
    const { side, gap, half } = this.split!;
    const out = this.half + (gap + half * 2) * smoothstep(0, MOUTH, u) * (1 - smoothstep(1 - MOUTH, 1, u));
    return side > 0 ? [-this.half, out] : [-out, this.half];
  }

  /** True where the two lanes are apart, so that there is no floor between them. */
  parted(s: number): boolean {
    const u = this.along(s);
    return u > MOUTH && u < 1 - MOUTH;
  }

  /** Middle of the second lane in the chart. */
  get branchX(): number {
    return this.split ? this.split.side * (this.half + this.split.gap + this.split.half) : 0;
  }

  /** How far the second lane is out and up at this point, for something at `x`. */
  protected swing(s: number, x: number): { out: number; up: number } {
    const u = this.along(s);
    const { split } = this;
    if (u < 0 || !split || x * split.side <= this.half) return { out: 0, up: 0 };
    const w = clamp01((x * split.side - this.half) / split.gap);
    const k = smoothstep(0.1, 0.42, u) * (1 - smoothstep(0.58, 0.9, u)) * w;
    return { out: split.side * split.reach * k, up: split.lift * k };
  }

  /** From the chart to the world. */
  place(s: number, x = 0, y = 0, out: Place = { p: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0], t: [0, 0, 0] }): Place {
    const f = this.wrap(s) / this.step;
    const i = Math.floor(f) % this.count;
    const j = (i + 1) % this.count;
    const k = f - Math.floor(f);
    const mix = (rows: readonly V3[], to: V3) => {
      const [a, b] = [rows[i]!, rows[j]!];
      for (let c = 0; c < 3; c++) to[c] = a[c]! + (b[c]! - a[c]!) * k;
    };
    mix(this.points, out.p);
    mix(this.rights, out.r);
    mix(this.ups, out.u);
    mix(this.aheads, out.t);
    out.t = unit(out.t);
    out.r = unit(sub(out.r, scale(out.t, dot(out.r, out.t))));
    out.u = cross(out.r, out.t);
    const sw = this.swing(s, x);
    const flat = this.flats[i]!;
    for (let c = 0; c < 3; c++) out.p[c]! += out.r[c]! * x + out.u[c]! * y + flat[c]! * sw.out + (c === 1 ? sw.up : 0);
    if (sw.out !== 0) {
      // The lane swings out, so ahead is no longer along the road.
      const next = this.swing(s + 1, x);
      out.t = unit(add(scale(out.t, this.pace(s, x)), add(scale(flat, next.out - sw.out), [0, next.up - sw.up, 0])));
      out.r = unit(sub(out.r, scale(out.t, dot(out.r, out.t))));
      out.u = cross(out.r, out.t);
    }
    return out;
  }

  /** Metres of real road for each metre along the middle. Under 1 on the inside of a bend. */
  pace(s: number, x: number): number {
    const sw = this.swing(s, x);
    return clamp(1 - this.sample(this.bend, s) * x - this.sample(this.flatBend, s) * sw.out, 0.45, 1.6);
  }

  /** How sharply the surface bends to the right, and away from itself, for something at `x`. */
  bendAt(s: number, _x: number): number {
    return this.sample(this.bend, s);
  }
  riseAt(s: number, _x: number): number {
    return this.sample(this.rise, s);
  }

  /** Height of the surface above the road, for ramps. */
  floor(s: number, x: number): number {
    for (const r of this.features.ramps) {
      const d = this.gap(r.s, s);
      if (d >= 0 && d < RAMP.length && Math.abs(x - r.x) < RAMP.halfWidth) return RAMP.height * (d / RAMP.length) ** 1.6;
    }
    return 0;
  }

  /** Walls as line segments in the chart, `long` metres each. */
  walls(long = 8): { s0: number; x0: number; s1: number; x1: number }[] {
    const out: { s0: number; x0: number; s1: number; x1: number }[] = [];
    const n = Math.ceil(this.length / long);
    for (let i = -8; i < n + 8; i++) {
      const [s0, s1] = [i * long, (i + 1) * long];
      const [a, b] = [this.edges(s0), this.edges(s1)];
      out.push({ s0, x0: a[0], s1, x1: b[0] }, { s0, x0: a[1], s1, x1: b[1] });
    }
    if (this.split) {
      const { a, b, side, gap } = this.split;
      const [from, to] = [a + (b - a) * MOUTH, b - (b - a) * MOUTH];
      const [near, far] = [side * this.half, side * (this.half + gap)];
      const nose = (near + far) / 2;
      out.push({ s0: from - 12, x0: nose, s1: from, x1: near }, { s0: from - 12, x0: nose, s1: from, x1: far });
      out.push({ s0: to, x0: near, s1: to + 12, x1: nose }, { s0: to, x0: far, s1: to + 12, x1: nose });
      const parts = Math.ceil((to - from) / long);
      for (let i = 0; i < parts; i++) {
        const [s0, s1] = [from + ((to - from) * i) / parts, from + ((to - from) * (i + 1)) / parts];
        out.push({ s0, x0: near, s1, x1: near }, { s0, x0: far, s1, x1: far });
      }
    }
    return out;
  }

  /** Middle points of every lane, for carving ground and keeping things clear. */
  lanes(every = 1): { place: Place; half: number; s: number }[] {
    const out: { place: Place; half: number; s: number }[] = [];
    for (let i = 0; i < this.count; i += every) {
      const s = i * this.step;
      const e = this.edges(s);
      if (this.parted(s)) {
        out.push({ place: this.place(s), half: this.half, s }, { place: this.place(s, this.branchX), half: this.split!.half, s });
      } else {
        const mid = (e[0] + e[1]) / 2;
        out.push({ place: this.place(s, mid), half: (e[1] - e[0]) / 2, s });
      }
    }
    return out;
  }
}

/** A circuit's own road, made from a seed. */
export class Track extends Surface {
  readonly seed: number;
  readonly corkscrews: readonly { a: number; b: number }[];

  constructor(def: CircuitDef, seed: number) {
    const rng = new SeededRng(hashString(`${def.name}/${seed}`));
    const { points, step } = centreLine(def, rng.fork("shape"));
    const n = points.length;
    const at = (i: number) => ((i % n) + n) % n;

    const aheads = points.map((_, i) => unit(sub(points[at(i + 1)]!, points[at(i - 1)]!)));
    const flats = aheads.map((t) => unit(cross(t, [0, 1, 0])));
    const bends = aheads.map((_, i) => scale(sub(aheads[at(i + 1)]!, aheads[at(i - 1)]!), 1 / (2 * step)));
    const flatBend = blur(Float32Array.from(bends, (k, i) => dot(k, flats[i]!)), 5);

    const calm = blur(flatBend.map(Math.abs), 40);
    const corkscrews = pickQuiet(calm, def.shape.corkscrews, Math.round(300 / step), n).map((i) => ({ a: i * step, b: i * step + 300 }));
    const roll = blur(flatBend.map((k) => clamp(k * 100 * def.shape.bank, -0.95, 0.95)), 14);
    for (let i = 0; i < n; i++) for (const c of corkscrews) roll[i]! += Math.PI * 2 * smoothstep(c.a, c.b, i * step);
    const ups: V3[] = [];
    const rights: V3[] = [];
    for (let i = 0; i < n; i++) {
      const [right, up] = rolled(flats[i]!, aheads[i]!, roll[i]!);
      rights.push(right);
      ups.push(up);
    }
    super(def, step, {
      points, rights, ups, aheads, flats, roll, flatBend,
      bend: Float32Array.from(bends, (k, i) => dot(k, rights[i]!)),
      rise: Float32Array.from(bends, (k, i) => dot(k, ups[i]!)),
      stretch: new Float32Array(n).fill(1),
      line: new Float32Array(n),
    });
    this.seed = seed;
    this.corkscrews = corkscrews;
    this.split = this.findSplit();
    this.rows.line = this.findLine();
    this.features = layFeatures(this, rng.fork("features"));
  }

  private findSplit(): Split | null {
    const n = this.count;
    const span = Math.round(330 / this.step);
    let best = { i: -1, turn: 0 };
    let sum = 0;
    for (let i = 0; i < span; i++) sum += this.flatBend[i]!;
    for (let i = 0; i + span < n; i++) {
      const [a, b] = [i * this.step, (i + span) * this.step];
      const free = a > 200 && b < this.length - 220 && !this.corkscrews.some((c) => c.b > a - 40 && c.a < b + 40);
      if (free && Math.abs(sum) > Math.abs(best.turn)) best = { i, turn: sum };
      sum += this.flatBend[i + span]! - this.flatBend[i]!;
    }
    const angle = Math.abs(best.turn * this.step);
    if (best.i < 0 || angle < 0.5) return null;
    // Out as far as the bend allows: the chord of the arc, held well short of its centre.
    const sagitta = (330 * angle) / 8;
    const tight = this.flatBend.slice(best.i, best.i + span).reduce((m, k) => Math.max(m, Math.abs(k)), 0);
    return { a: best.i * this.step, b: (best.i + span) * this.step, side: best.turn > 0 ? 1 : -1, half: 5.4, gap: 3, reach: clamp(Math.min(sagitta * 1.2, 0.66 / tight - this.half - 14), 16, 58), lift: 5 };
  }

  private findLine(): Float32Array {
    // Inside at the apex, and drifting out before and after it.
    const near = blur(this.flatBend, 14);
    const far = blur(this.flatBend, 70);
    return blur(Float32Array.from(near, (k, i) => clamp((k * 1.6 - far[i]! * 0.6) * 900, -1, 1) * (this.half - 4)), 16);
  }
}

/** Right and up for a road that runs `ahead`, leaning by `roll`. */
export function rolled(flat: V3, ahead: V3, roll: number): [right: V3, up: V3] {
  const up0 = cross(flat, ahead);
  const [cos, sin] = [Math.cos(roll), Math.sin(roll)];
  return [add(scale(flat, cos), scale(up0, -sin)), add(scale(up0, cos), scale(flat, sin))];
}

/** Running mean on a ring, `r` samples each way, twice over. */
export function blur(row: Float32Array, r: number): Float32Array {
  const n = row.length;
  let from = row;
  for (let pass = 0; pass < 2; pass++) {
    const to = new Float32Array(n);
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += from[((i % n) + n) % n]!;
    for (let i = 0; i < n; i++) {
      to[i] = sum / (r * 2 + 1);
      sum += from[(i + r + 1) % n]! - from[(((i - r) % n) + n) % n]!;
    }
    from = to;
  }
  return from;
}

/** Starts of the `want` calmest stretches of `span` samples, apart from each other and from the start line. */
function pickQuiet(calm: Float32Array, want: number, span: number, n: number): number[] {
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => i > span && i + span < n - 90);
  const cost = (i: number) => calm[i]! + calm[Math.min(n - 1, i + (span >> 1))]! + calm[Math.min(n - 1, i + span)]!;
  free.sort((a, b) => cost(a) - cost(b));
  const out: number[] = [];
  for (const i of free) if (out.length < want && out.every((o) => Math.abs(o - i) > span * 2)) out.push(i);
  return out.sort((a, b) => a - b);
}
