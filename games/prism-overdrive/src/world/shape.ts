import { type SeededRng, clamp } from "@demos/core";
import type { CircuitDef } from "../content/circuits.ts";
import { distance, type V3 } from "./vec.ts";

export interface Shape {
  points: V3[];
  /** Metres between neighbours. */
  step: number;
}

const STEP = 2;
const MIN_RADIUS = 78;
/** Height between two decks that cross, m. */
const OVER = 38;
/** Room between two stretches at the same height, m. A knot has no ground or buildings to fit in between. */
const ROOM = { loop: 150, knot: 85 } as const;

/** Catmull-Rom through a ring of points. */
export function catmullRom(ring: readonly V3[], per: number): V3[] {
  const n = ring.length;
  const out: V3[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [ring[(i + n - 1) % n]!, ring[i]!, ring[(i + 1) % n]!, ring[(i + 2) % n]!];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const at = (j: 0 | 1 | 2) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([at(0), at(1), at(2)]);
    }
  }
  return out;
}

/** The same ring with points an equal distance apart. */
export function evenly(ring: readonly V3[], want: number): Shape {
  const n = ring.length;
  const far = [0];
  for (let i = 0; i < n; i++) far.push(far[i]! + distance(ring[i]!, ring[(i + 1) % n]!));
  const total = far[n]!;
  const count = Math.round(total / want);
  const step = total / count;
  const points: V3[] = [];
  for (let i = 0, j = 0; i < count; i++) {
    while (far[j + 1]! < i * step) j++;
    const k = (i * step - far[j]!) / Math.max(1e-6, far[j + 1]! - far[j]!);
    const [a, b] = [ring[j]!, ring[(j + 1) % n]!];
    points.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
  }
  return { points, step };
}

function smooth(ring: readonly V3[], r: number): V3[] {
  const n = ring.length;
  const sum: V3 = [0, 0, 0];
  for (let i = -r; i <= r; i++) for (let c = 0; c < 3; c++) sum[c]! += ring[(i + n) % n]![c]!;
  return ring.map((_, i) => {
    const p: V3 = [sum[0] / (2 * r + 1), sum[1] / (2 * r + 1), sum[2] / (2 * r + 1)];
    for (let c = 0; c < 3; c++) sum[c]! += ring[(i + r + 1) % n]![c]! - ring[(i - r + n) % n]![c]!;
    return p;
  });
}

function tightest(ring: readonly V3[], step: number): number {
  const n = ring.length;
  let most = 0;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [ring[(i + n - 4) % n]!, ring[i]!, ring[(i + 4) % n]!];
    const k = Math.hypot(a[0] + c[0] - 2 * b[0], a[1] + c[1] - 2 * b[1], a[2] + c[2] - 2 * b[2]) / (4 * step) ** 2;
    if (k > most) most = k;
  }
  return 1 / Math.max(most, 1e-9);
}

/** Closest the road comes to itself from above, leaving out places where one part is `over` metres above the other. */
export function closestPass(ring: readonly V3[], step: number, over: number, apart = 260): number {
  const n = ring.length;
  const skip = Math.round(apart / step);
  let best = Infinity;
  for (let i = 0; i < n; i += 4)
    for (let j = i + skip; j < Math.min(n, i + n - skip); j += 4) {
      const [a, b] = [ring[i]!, ring[j]!];
      if (Math.abs(a[1] - b[1]) > over) continue;
      const d = Math.hypot(a[0] - b[0], a[2] - b[2]);
      if (d < best) best = d;
    }
  return best;
}

/** The middle of the road: a closed curve with no tight bends that keeps well away from itself. */
export function centreLine(def: CircuitDef, rng: SeededRng): Shape {
  const { shape } = def;
  for (let attempt = 0; attempt < 60; attempt++) {
    const r = rng.fork(`try ${attempt}`);
    const wander = shape.wander * (1 - attempt / 80);
    const ring: V3[] = [];
    const waves = Array.from({ length: shape.hills + 1 }, (_, k) => ({ k: k + 1, size: r.range(0.5, 1) / (k + 1) ** 0.55, at: r.range(0, Math.PI * 2) }));
    const top = waves.reduce((s, w) => s + w.size, 0) * 0.62;
    const lean = r.range(0, Math.PI * 2);
    for (let i = 0; i < shape.points; i++) {
      const t = ((i + r.range(-0.18, 0.18)) / shape.points) * Math.PI * 2;
      const wave = clamp(waves.reduce((s, w) => s + w.size * Math.sin(w.k * t + w.at), 0) / top, -1, 1);
      if (shape.kind === "loop") {
        // Neighbours pull opposite ways, which is what makes chicanes.
        const far = shape.radius * (1 + wander * ((i % 2 ? 0.55 : -0.55) * r.range(0.3, 1) + r.range(-0.5, 0.5)) + 0.14 * Math.cos(2 * t + lean));
        ring.push([Math.cos(t) * far, shape.low + ((shape.high - shape.low) * (wave + 1)) / 2, Math.sin(t) * far]);
      } else {
        const k = (shape.radius / 2.6) * (1 + wander * r.range(-1, 1));
        const over = -Math.sin(3 * t) * 0.84 + wave * 0.16;
        ring.push([(Math.sin(t) + 2 * Math.sin(2 * t)) * k, shape.low + ((shape.high - shape.low) * (over + 1)) / 2, (Math.cos(t) - 2 * Math.cos(2 * t)) * k]);
      }
    }
    let line = evenly(catmullRom(ring, 48), STEP);
    for (let i = 0; i < 9 && (i < 2 || tightest(line.points, line.step) < MIN_RADIUS); i++) line = evenly(smooth(line.points, 14), STEP);
    if (tightest(line.points, line.step) < MIN_RADIUS || closestPass(line.points, line.step, OVER) < ROOM[shape.kind]) continue;
    const points = r.chance(0.5) ? line.points.map((p): V3 => [-p[0], p[1], p[2]]) : line.points;
    return { points: startOnStraight(points), step: line.step };
  }
  throw new Error(`No road fits ${def.name}`);
}

/** Turns the ring so that it starts 100 m into its straightest 260 m. */
function startOnStraight(ring: V3[]): V3[] {
  const n = ring.length;
  const span = 130;
  let best = { i: 0, bow: Infinity };
  for (let i = 0; i < n; i += 5) {
    const [a, b, c] = [ring[i]!, ring[(i + span / 2) % n]!, ring[(i + span) % n]!];
    const bow = Math.hypot((a[0] + c[0]) / 2 - b[0], ((a[1] + c[1]) / 2 - b[1]) * 0.5, (a[2] + c[2]) / 2 - b[2]);
    if (bow < best.bow) best = { i, bow };
  }
  const from = (best.i + 50) % n;
  return [...ring.slice(from), ...ring.slice(0, from)];
}
