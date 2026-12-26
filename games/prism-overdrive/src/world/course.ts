import { clamp, hashString, lerp, SeededRng, smoothstep } from "@demos/core";
import { Chunks } from "@demos/fractal";
import { DIMENSION_IDS, DIMENSIONS, type DimensionId, HOME, type LawId, LAWS } from "../content/dimensions.ts";
import { RAMP, RIFT, WELL } from "../content/tuning.ts";
import { type Place, rolled, Surface, type Track } from "./track.ts";
import { cross, distance, dot, scale, sub, unit, type V3 } from "./vec.ts";

export type ThingKind = "gate" | "pad" | "crystal" | "pillar";
/** Something on the road of a rift. */
export interface Thing {
  kind: ThingKind;
  run: number;
  x: number;
  y: number;
  size: number;
  spin: number;
  /** False once it has been broken, picked up or driven through. */
  alive: boolean;
}

type Offset = readonly [across: number, up: number];

/** One stretch of a rift: how far the road strays at both ends, how it rolls between them, and what lies on it. */
export interface Stretch {
  k: number;
  a: number;
  b: number;
  from: Offset;
  to: Offset;
  /** Whole turns it rolls. */
  turns: number;
  dimension: DimensionId;
  /** True where one place ends and the next begins. */
  veil: boolean;
  /** True for the last one, which leads back. */
  home: boolean;
  /** The first `count` are in use. */
  things: Thing[];
  count: number;
}

/** What is different about driving at one point. */
export interface Law {
  /** 0 flat road, 1 a closed tube of `radius` metres. */
  curl: number;
  radius: number;
  /** 0 a floor, 1 none. */
  fly: number;
  pull: number;
  gravity: number;
  grip: number;
  top: number;
}
const plain = (): Law => ({ curl: 0, radius: 10, fly: 0, pull: 0, gravity: 1, grip: 1, top: 1 });

/** A law that holds from `a` to `b`, with its numbers drawn. */
interface Rule {
  id: LawId;
  a: number;
  b: number;
  law: Law;
  /** Where the dark line of a well begins its wandering. */
  phase: number;
}

/** Numbers for one visit to a law. */
export function drawLaw(id: LawId, rng: SeededRng): Law {
  const d = LAWS[id];
  const of = (r: readonly [number, number]) => rng.range(r[0], r[1]);
  return { curl: d.curl, radius: of(d.radius), fly: d.fly, pull: of(d.pull), gravity: of(d.gravity), grip: of(d.grip), top: of(d.top) };
}

const THINGS = 18;
const KEPT = 9;
const LANDING = RIFT.landing;
/** Speeds and bends stay level at both ends. */
const ease = (t: number): number => t * t * t * (10 + t * (6 * t - 15));
const blankThing = (): Thing => ({ kind: "gate", run: 0, x: 0, y: 0, size: 1, spin: 0, alive: false });

/**
 * The road of one race: the circuit's own, and over part of it, now and then, a rift. That is a road made up as the player
 * comes to it, which leaves the circuit in a smooth curve, goes through one dimension after another and comes back to the
 * very place where the old road goes on. The chart runs straight through, so the rules, the laps and the rivals never see a
 * seam. Rows are written over in place and put back afterwards, so a race of any length needs no more memory than a lap.
 */
export class Course extends Surface {
  readonly base: Track;
  readonly stretches: Chunks<Stretch>;
  /** Metres driven at which the rift begins, up to which it is made, and where it ends. `Infinity` while that is open. */
  from = 0;
  made = 0;
  to = 0;
  /** True from the opening until the player is past the end. */
  open = false;
  /** 0 to 1, how far the new road has swung out. */
  grown = 1;
  /** Counts up whenever rows have changed that a picture may already have drawn. */
  epoch = 0;
  private seed = 0;
  private limit = 0;
  private order: readonly DimensionId[] = DIMENSION_IDS;
  private rules: Rule[] = [];
  private derived = 0;
  private salt = 0;
  /** The last point of the safe line. */
  private knot = { run: 0, x: 0 };
  /** Where the stretch that is made next has to end, when that is already settled. */
  private home = 0;
  private readonly law = plain();

  constructor(track: Track) {
    const r = track.rows;
    super(track.def, track.step, {
      points: r.points.slice(),
      rights: r.rights.slice(),
      ups: r.ups.slice(),
      aheads: r.aheads.slice(),
      flats: r.flats.slice(),
      roll: r.roll.slice(),
      bend: r.bend.slice(),
      rise: r.rise.slice(),
      flatBend: r.flatBend.slice(),
      stretch: r.stretch.slice(),
      line: r.line.slice(),
    });
    this.base = track;
    this.split = track.split;
    this.features = track.features;
    this.stretches = new Chunks<Stretch>(
      KEPT,
      () => ({ k: 0, a: 0, b: 0, from: [0, 0], to: [0, 0], turns: 0, dimension: DIMENSION_IDS[0]!, veil: false, home: false, things: Array.from({ length: THINGS }, blankThing), count: 0 }),
      (slot, k, rng) => this.lay(slot, k, rng),
    );
  }

  /** Opens a rift ahead of `run` that must be over by `flag`. False when there is no room, or something in the way that has to be passed first. */
  begin(run: number, flag: number, seed: number, law: LawId = HOME): boolean {
    if (this.open) return false;
    const from = Math.ceil((run + RIFT.lead) / this.step) * this.step;
    const limit = Math.min(flag - RIFT.flag, from + this.length * RIFT.most);
    if (from + RIFT.chunk[1] * 2 + RIFT.home + LANDING > limit) return false;
    if (this.jumps(run - 6, from + 20)) return false;
    this.seed = seed;
    this.limit = limit;
    this.from = this.made = this.derived = from;
    this.to = Number.POSITIVE_INFINITY;
    this.home = 0;
    this.open = true;
    this.grown = 0;
    this.salt = 0;
    this.knot = { run: from, x: this.base.sample(this.base.line, from) };
    const rng = new SeededRng(hashString(`${seed}/order`));
    this.order = shuffled(DIMENSION_IDS, rng);
    this.rules = [];
    this.stretches.restart(seed);
    if (law !== HOME) this.rule(law, from + 20);
    this.stretches.push();
    return true;
  }

  /** Makes road as far ahead as anyone can see. Once it reaches `reach`, or runs out of room, it goes home instead. */
  extend(run: number, reach: number): void {
    if (!this.open) return;
    while (this.to === Number.POSITIVE_INFINITY && this.made < run + RIFT.ahead) {
      if (this.made >= reach || this.made + RIFT.chunk[1] + RIFT.home + LANDING > this.limit) this.home = this.wayHome();
      this.stretches.push();
      if (!this.home) continue;
      const last = this.stretches.at(this.stretches.end - 1)!;
      this.to = last.b + LANDING;
      this.derive(this.to);
      const rule = this.rules.at(-1);
      if (rule) rule.b = Math.min(rule.b, last.b);
    }
  }

  /** Swings the new road out, and puts the old one back once the player is past the end. True while there is a rift. */
  advance(run: number, dt: number): boolean {
    if (!this.open) return false;
    if (this.grown < 1) {
      this.grown = Math.min(1, this.grown + dt / RIFT.grow);
      this.write(this.from, this.made);
      this.derive(this.derived, this.from);
      this.epoch++;
    }
    if (run > this.to) this.close();
    return this.open;
  }

  close(): void {
    if (!this.open) return;
    const b = this.base.rows;
    const n = Math.min(this.count, Math.ceil((this.made + LANDING - this.from) / this.step) + 8);
    for (let j = 0, i = this.index(Math.round(this.from / this.step) - 4); j < n; j++, i = (i + 1) % this.count) {
      const r = this.rows;
      for (const key of ["points", "rights", "ups", "aheads", "flats"] as const) r[key][i] = b[key][i]!;
      for (const key of ["roll", "bend", "rise", "flatBend", "stretch", "line"] as const) r[key][i] = b[key][i]!;
    }
    this.open = false;
    this.rules = [];
    this.epoch++;
  }

  /** Another law, from `run` on. What was laid out there for the old one is laid out again. */
  rule(id: LawId, run: number, until = Number.POSITIVE_INFINITY): void {
    const last = this.rules.at(-1);
    if (last && last.b > run) last.b = Math.max(run, last.a + RIFT.blend * 2);
    const a = last ? Math.max(run, last.b) : run;
    const rng = new SeededRng(hashString(`${this.seed}/law ${++this.salt}`));
    if (this.rules.length > 2) this.rules.shift();
    this.rules.push({ id, a, b: Math.min(until, this.to - LANDING), law: drawLaw(id, rng), phase: rng.range(0, 6.28) });
    let first = true;
    for (const s of this.stretches) {
      if (s.a < a) continue;
      if (first) this.knot = { run: s.a, x: this.sample(this.line, s.a) };
      first = false;
      this.furnish(s, rng.fork(`things ${s.k}`));
    }
  }

  /** The law that is in force at a point, by name. */
  lawId(run: number): LawId {
    return this.ruleAt(run)?.id ?? HOME;
  }

  /** The numbers in force at a place on the lap. The object is the same every time. */
  lawAt(s: number): Readonly<Law> {
    return this.covers(s) ? this.lawOn(this.runOf(s)) : Object.assign(this.law, PLAIN);
  }

  /** Where the dark line of a well is. */
  core(run: number): number {
    const p = this.ruleAt(run)?.phase ?? 0;
    return WELL.wander * (Math.sin(run * 0.014 + p) * 0.7 + Math.sin(run * 0.031 + p * 2) * 0.3);
  }

  /** True where the road is not the circuit's own. */
  covers(s: number): boolean {
    return this.open && this.wrap(s - this.from) < Math.min(this.to, this.derived) - this.from;
  }
  /** The same for metres driven, which tell one lap from the next. */
  within(run: number): boolean {
    return this.open && run >= this.from && run < Math.min(this.to, this.derived);
  }
  runOf(s: number): number {
    return this.from + this.wrap(s - this.from);
  }

  stretchAt(run: number): Stretch | null {
    for (const s of this.stretches) if (run >= s.a && run < s.b) return s;
    return null;
  }

  /** Shortest way across from one x to another, which in a tube may be over the top. */
  across(from: number, to: number, s: number): number {
    const law = this.lawAt(s);
    const d = to - from;
    if (law.curl < 1) return d;
    const round = Math.PI * 2 * law.radius;
    return d - Math.round(d / round) * round;
  }

  /** A new stage has begun, `by` metres after the last one. */
  shift(by: number): void {
    this.from -= by;
    this.made -= by;
    this.to -= by;
    this.derived -= by;
    this.limit -= by;
    this.knot.run -= by;
    for (const r of this.rules) {
      r.a -= by;
      r.b -= by;
    }
    for (const s of this.stretches) {
      s.a -= by;
      s.b -= by;
      for (const t of s.things) t.run -= by;
    }
  }

  override along(s: number): number {
    return this.covers(s) ? -1 : super.along(s);
  }

  override edges(s: number): [left: number, right: number] {
    if (!this.covers(s)) return super.edges(s);
    const { curl, radius } = this.lawAt(s);
    const w = curl > 0 ? lerp(this.half, Math.PI * radius, curl) : this.half;
    return [-w, w];
  }

  override floor(s: number, x: number): number {
    return this.covers(s) ? 0 : super.floor(s, x);
  }

  override place(s: number, x = 0, y = 0, out?: Place): Place {
    const law = this.lawAt(s);
    if (law.curl <= 0) return super.place(s, x, y, out);
    const { curl, radius } = law;
    const o = super.place(s, 0, 0, out);
    const k = curl / radius;
    const [sin, cos] = [Math.sin(x * k), Math.cos(x * k)];
    const [r, u] = [o.r, o.u];
    o.r = [r[0] * cos + u[0] * sin, r[1] * cos + u[1] * sin, r[2] * cos + u[2] * sin];
    o.u = [u[0] * cos - r[0] * sin, u[1] * cos - r[1] * sin, u[2] * cos - r[2] * sin];
    for (let c = 0; c < 3; c++) o.p[c]! += (r[c]! * sin + u[c]! * (1 - cos)) / k + o.u[c]! * y;
    return o;
  }

  override pace(s: number, x: number): number {
    if (!this.covers(s)) return super.pace(s, x);
    const { curl, radius } = this.lawAt(s);
    const k = curl / radius;
    const [ox, oy] = curl > 0 ? [Math.sin(x * k) / k, (1 - Math.cos(x * k)) / k] : [x, 0];
    return clamp(this.sample(this.rows.stretch, s) * (1 - this.sample(this.bend, s) * ox - this.sample(this.rise, s) * oy), 0.45, 1.6);
  }

  override bendAt(s: number, x: number): number {
    const { curl, radius } = this.lawAt(s);
    if (curl <= 0) return this.sample(this.bend, s);
    const a = (x * curl) / radius;
    return this.sample(this.bend, s) * Math.cos(a) + this.sample(this.rise, s) * Math.sin(a);
  }

  override riseAt(s: number, x: number): number {
    const { curl, radius } = this.lawAt(s);
    if (curl <= 0) return this.sample(this.rise, s);
    const a = (x * curl) / radius;
    return this.sample(this.rise, s) * Math.cos(a) - this.sample(this.bend, s) * Math.sin(a);
  }

  private ruleAt(run: number): Rule | null {
    if (this.within(run)) for (const r of this.rules) if (run >= r.a && run < r.b) return r;
    return null;
  }

  private lawOn(run: number): Law {
    const { law } = this;
    const r = this.ruleAt(run);
    if (!r) return Object.assign(law, PLAIN);
    const w = smoothstep(r.a, r.a + RIFT.blend, run) * (r.b === Number.POSITIVE_INFINITY ? 1 : 1 - smoothstep(r.b - RIFT.blend, r.b, run));
    for (const key of ["curl", "fly", "pull", "gravity", "grip", "top"] as const) law[key] = lerp(PLAIN[key], r.law[key], w);
    law.radius = r.law.radius;
    return law;
  }

  private index(j: number): number {
    return ((j % this.count) + this.count) % this.count;
  }

  /** Is there a ramp, or the landing after one, between two points? */
  private jumps(a: number, b: number): boolean {
    return this.features.ramps.some((r) => this.wrap(r.s + RAMP.length - a) < b - a + RAMP.length);
  }

  /**
   * Sharpest the road would bend if it strayed from one offset to another between `a` and `a + long`, and then stayed
   * there up to `until`. Measured on the curve itself: far out on the inside of a bend, even a steady offset is a sharp turn.
   */
  private sharpest(a: number, long: number, from: Offset, to: Offset, until: number): number {
    const { points, flats } = this.base.rows;
    const skip = 4;
    const at = (j: number): V3 => {
      const [p, f] = [points[this.index(j)]!, flats[this.index(j)]!];
      const e = ease(clamp((j * this.step - a) / long, 0, 1));
      const x = lerp(from[0], to[0], e);
      return [p[0] + f[0] * x, p[1] + f[1] * x + lerp(from[1], to[1], e), p[2] + f[2] * x];
    };
    const first = Math.round(a / this.step);
    let most = 0;
    for (let j = first, p = at(j - skip), q = at(j), r = at(j + skip); j * this.step < until; j += skip, p = q, q = r, r = at(j + skip)) {
      const l = (distance(p, q) + distance(q, r)) / 2;
      const [t, u] = [unit(sub(q, p)), unit(sub(r, q))];
      // Road that is much longer than the chart says would feel slow, so that counts as a bend too.
      most = Math.max(most, distance(t, u) / Math.max(l, 1e-6), l / (skip * this.step) > 1.4 ? 0.03 : 0);
    }
    return most;
  }

  /** The shortest way back that bends gently enough and comes home clear of any ramp. */
  private wayHome(): number {
    const last = this.stretches.at(this.stretches.end - 1)!;
    const bend = (long: number) => this.sharpest(last.b, long, last.to, [0, 0], last.b + long);
    const clear = (long: number) => !this.jumps(last.b + long - 30, last.b + long + LANDING + 12);
    let best = { long: RIFT.home as number, cost: Number.POSITIVE_INFINITY };
    for (let long = RIFT.chunk[0]; long <= RIFT.home; long += this.step * 5) {
      const cost = Math.max(RIFT.bend, bend(long)) + (clear(long) ? 0 : 0.004);
      if (cost < best.cost) best = { long, cost };
    }
    return best.long;
  }

  private lay(s: Stretch, k: number, rng: SeededRng): void {
    const last = k > 0 ? this.stretches.at(k - 1) : null;
    const long = this.home || Math.round(rng.range(...RIFT.chunk) / this.step) * this.step;
    s.k = k;
    s.home = this.home > 0;
    s.a = this.made;
    s.b = this.made + long;
    s.from = last?.to ?? [0, 0];
    s.dimension = this.order[Math.floor(k / RIFT.stay) % this.order.length]!;
    s.veil = k > 0 && last?.dimension !== s.dimension;
    const d = DIMENSIONS[s.dimension];
    s.to = [0, 0];
    if (!this.home) {
      // Several ways to go, the wide ones first. The first that bends gently enough wins, or else the gentlest.
      let least = Number.POSITIVE_INFINITY;
      for (let n = 0; n < 12 && least > RIFT.bend; n++) {
        const side = rng.chance(s.from[0] === 0 ? 0.5 : s.from[0] > 0 ? 0.3 : 0.7) ? 1 : -1;
        const wide = 1 - n / 14;
        const to: Offset = [clamp(s.from[0] * (1 - n / 24) + side * d.sway * rng.range(0.7, 1.6) * wide, -RIFT.far, RIFT.far), clamp(s.from[1] + rng.range(-1, 1) * d.climb * 1.4 * wide, -RIFT.high, RIFT.high)];
        const bend = this.sharpest(s.a, long, s.from, to, s.b + 120);
        if (bend < least) [least, s.to] = [bend, to];
      }
    }
    s.turns = !this.home && rng.chance(d.twist) ? rng.pick([-1, 1]) : 0;
    this.made = s.b;
    this.write(s.a, s.b);
    this.derive(s.b - this.step * 3);
    this.furnish(s, rng.fork("things"));
  }

  /** How far the road is from the old one, and what it rolls on top of it. */
  private stray(run: number): [across: number, up: number, roll: number] {
    const s = run >= this.from ? this.stretchAt(run) : null;
    if (!s) return [0, 0, 0];
    const long = s.b - s.a;
    const t = (run - s.a) / long;
    const [e, g] = [ease(t), this.grown];
    const dx = s.to[0] - s.from[0];
    const lean = clamp(((dx * 60 * t * (1 - t) * (1 - 2 * t)) / (long * long)) * g * 100 * this.def.shape.bank, -0.6, 0.6);
    return [(s.from[0] + dx * e) * g, (s.from[1] + (s.to[1] - s.from[1]) * e) * g, lean + s.turns * Math.PI * 2 * e];
  }

  private write(a: number, b: number): void {
    const from = this.base.rows;
    for (let j = Math.round(a / this.step); j < Math.round(b / this.step); j++) {
      const i = this.index(j);
      const [x, y, roll] = this.stray(j * this.step);
      const [p, f] = [from.points[i]!, from.flats[i]!];
      this.rows.points[i] = [p[0] + f[0] * x, p[1] + f[1] * x + y, p[2] + f[2] * x];
      this.rows.roll[i] = from.roll[i]! + roll;
    }
  }

  /** Works out everything that follows from the points, up to `end`. */
  private derive(end: number, start = this.derived): void {
    const { rows } = this;
    const at = (j: number) => rows.points[this.index(j)]!;
    const dir = (j: number): V3 => unit(sub(at(j + 1), at(j - 1)));
    for (let j = Math.round(start / this.step); j < Math.round(end / this.step); j++) {
      const i = this.index(j);
      const t = dir(j);
      const long = distance(at(j + 1), at(j - 1));
      const flat = unit(cross(t, [0, 1, 0]));
      const k = scale(sub(dir(j + 1), dir(j - 1)), 1 / Math.max(long, 1e-6));
      const [right, up] = rolled(flat, t, rows.roll[i]!);
      rows.aheads[i] = t;
      rows.flats[i] = flat;
      rows.rights[i] = right;
      rows.ups[i] = up;
      rows.bend[i] = dot(k, right);
      rows.rise[i] = dot(k, up);
      rows.flatBend[i] = dot(k, flat);
      rows.stretch[i] = long / (this.step * 2);
    }
    this.derived = Math.max(this.derived, end);
  }

  /** Puts things on a stretch, in rows with a way past each. */
  private furnish(s: Stretch, rng: SeededRng): void {
    const d = DIMENSIONS[s.dimension];
    const law = this.ruleAt(Math.min(s.a + (s.b - s.a) / 2, this.derived - 1))?.law ?? PLAIN;
    const wide = law.curl > 0 ? Math.PI * law.radius : this.half;
    const room = this.half - 3.4;
    s.count = 0;
    for (const t of s.things) t.alive = false;
    const put = (kind: ThingKind, run: number, x: number, y: number, size: number) => {
      if (s.count < THINGS && Math.abs(x) <= wide - 1) Object.assign(s.things[s.count++]!, { kind, run, x, y, size, spin: rng.range(0, 6.28), alive: true });
    };
    const height = () => (law.fly > 0 ? rng.range(2.6, 11) : 1);
    const kinds = Object.entries(d.rows) as [keyof typeof d.rows, number][];
    const total = kinds.reduce((n, [, w]) => n + w, 0);
    const end = s.b - (s.home ? 60 : 34);
    let gated = false;
    for (let run = Math.max(s.a + (s.k === 0 ? 70 : 24), this.knot.run + RIFT.row[0]); run < end; run += rng.range(...RIFT.row)) {
      const swing = (run - this.knot.run) * 0.1;
      const x = clamp(this.knot.x + rng.range(-swing, swing), -room, room);
      this.guide({ run, x });
      let dice = rng.range(0, total);
      let kind = kinds.find(([, w]) => (dice -= w) < 0)?.[0] ?? "crystals";
      // A gate gives time in Overdrive, so there is one on every stretch before there are two on any.
      if (kind !== "comb" && !gated && run + RIFT.row[1] >= end) kind = "gates";
      const y = height();
      const free = RIFT.gap / 2;
      if (kind === "gates") {
        gated = true;
        put("gate", run, x, law.fly > 0 ? y : 1.6, 3.6);
      } else if (kind === "pads") put("pad", run, x, 0, 1);
      else if (kind === "crystals") {
        const side = rng.pick([-1, 1]);
        for (let i = 0; i < 4; i++) put("crystal", run + i * 8, clamp(x + side * (1.5 + i * 1.1), -wide + 2, wide - 2), y + (law.fly > 0 ? Math.sin(i) * 1.5 : 0.2), rng.range(0.85, 1.25));
      } else if (kind === "pillars") {
        const n = rng.int(2, 3) + (law.curl > 0 ? 3 : 0);
        for (let i = 0; i < n; i++) {
          const size = rng.range(1, 1.6);
          const at = rng.range(-wide + size, wide - size);
          if (Math.abs(at - x) > free + size) put("pillar", run + rng.range(-5, 5), at, 0, size);
        }
      } else {
        const gap = 4.6;
        for (let at = x + free + 1.2; at < wide - 1; at += gap) put("pillar", run, at, 0, 1.1);
        for (let at = x - free - 1.2; at > -wide + 1; at -= gap) put("pillar", run, at, 0, 1.1);
      }
    }
    if (s.home) this.guide({ run: s.b + LANDING, x: this.base.sample(this.base.line, s.b + LANDING) });
    // Straight on until the next stretch says otherwise.
    for (let j = Math.round(this.knot.run / this.step); j < Math.round(s.b / this.step); j++) this.line[this.index(j)] = this.knot.x;
  }

  /** Draws the safe line on to its next point. */
  private guide(next: { run: number; x: number }): void {
    const { run, x } = this.knot;
    for (let j = Math.round(run / this.step); j < Math.round(next.run / this.step); j++) this.line[this.index(j)] = lerp(x, next.x, smoothstep(run, next.run, j * this.step));
    this.knot = next;
  }
}

const PLAIN: Readonly<Law> = plain();

function shuffled<T>(list: readonly T[], rng: SeededRng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
