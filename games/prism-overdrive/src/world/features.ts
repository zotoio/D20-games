import { type SeededRng, clamp } from "@demos/core";
import { RAMP } from "../content/tuning.ts";
import type { Track } from "./track.ts";

export interface Spot {
  s: number;
  x: number;
}
export interface Features {
  ramps: Spot[];
  pads: Spot[];
  rings: (Spot & { y: number })[];
  crystals: (Spot & { size: number; spin: number })[];
  /** Panes across a lane, which only break for something fast. */
  barriers: (Spot & { half: number })[];
}

/** Puts things on the road to jump from, aim for and break. Reads the shape of the road, so each has a reason to be where it is. */
export function layFeatures(track: Track, rng: SeededRng): Features {
  const { def, length, half, split } = track;
  const out: Features = { ramps: [], pads: [], rings: [], crystals: [], barriers: [] };
  const near = (list: readonly Spot[], s: number, before: number, after: number) => list.some((o) => track.gap(s, o.s) < after && track.gap(s, o.s) > -before);
  const inSplit = (s: number, pad: number) => !!split && track.wrap(s) > split.a - pad && track.wrap(s) < split.b + pad;
  const inTwist = (s: number, pad: number) => track.corkscrews.some((c) => s > c.a - pad && s < c.b + pad);

  // Ramps where the next 130 m are straightest.
  const cost = (s: number) => {
    let sum = 0;
    for (let d = 0; d < 130; d += 10) sum += Math.abs(track.sample(track.flatBend, s + d));
    return sum;
  };
  const straights: { s: number; c: number }[] = [];
  for (let s = 170; s < length - 190; s += 12) if (!inSplit(s, 150) && !inTwist(s, 140)) straights.push({ s, c: cost(s) });
  straights.sort((a, b) => a.c - b.c);
  for (const { s } of straights) {
    if (out.ramps.length >= def.features.ramps) break;
    if (near(out.ramps, s, 300, 300)) continue;
    out.ramps.push({ s, x: rng.pick([-1, 0, 1]) * (half - RAMP.halfWidth - 1.6) * 0.9 });
  }
  out.ramps.sort((a, b) => a.s - b.s);
  for (const r of out.ramps) out.rings.push({ s: r.s + RAMP.length + 40, x: clamp(r.x, -half + 6, half - 6), y: 6 });

  const clearOfJumps = (s: number) => !near(out.ramps, s, 130, 30);
  if (split) {
    const long = split.b - split.a;
    const x = track.branchX;
    out.barriers.push({ s: split.a + long * 0.2, x, half: split.half });
    out.pads.push({ s: split.a + long * 0.34, x }, { s: split.a + long * 0.62, x });
    for (let i = 0; i < 6; i++) out.crystals.push({ s: split.a + long * (0.42 + i * 0.03), x: x + Math.sin(i * 1.2) * 2.6, size: rng.range(0.9, 1.3), spin: rng.range(0, 6) });
  }

  // Pads spread over the lap, on the quick line or a step off it.
  const every = length / def.features.pads;
  for (let i = 0; i < def.features.pads; i++) {
    const s = track.wrap((i + 0.5 + rng.range(-0.28, 0.28)) * every);
    if (s < 90 || !clearOfJumps(s) || inSplit(s, 10) || near(out.pads, s, 70, 70)) continue;
    out.pads.push({ s, x: clamp(track.sample(track.line, s) + rng.range(-4, 4), -half + 3.4, half - 3.4) });
  }

  // Crystals in strings, out by the edge: worth having, and off the safe way through.
  for (let tries = 0; out.crystals.length < def.features.crystals && tries < 400; tries++) {
    const start = rng.range(80, length - 60);
    const run = rng.int(3, 5);
    if (!clearOfJumps(start) || !clearOfJumps(start + run * 10) || inSplit(start, 60) || near(out.crystals, start, 60, 90)) continue;
    const line = track.sample(track.line, start);
    const side = line > 0.5 ? -1 : line < -0.5 ? 1 : rng.pick([-1, 1]);
    for (let i = 0; i < run; i++) out.crystals.push({ s: track.wrap(start + i * 10), x: side * (half - 2 - rng.range(0, 1.6) - i * 0.5), size: rng.range(0.8, 1.4), spin: rng.range(0, 6) });
  }
  return out;
}
