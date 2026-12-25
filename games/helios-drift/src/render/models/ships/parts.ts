import { SeededRng } from "@demos/core";
import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { ShipDef } from "../../../content/ships/index.ts";
import type { Kit, P2, P3 } from "../../kit.ts";

/** Glass seen from outside: dark, with a little of the cabin's light behind it. */
export const PANE = 0x2b1d10;
export const pane = (k: Kit): Kit => k.of("crystal", 0.55);

/** Builds a ship's outside into `hull`, and what folds away when flying into `legs`. */
export type ShipShell = (hull: Kit, legs: Kit, def: ShipDef) => void;

/** A drive bell with its throat, glowing injector ring, coils, actuators and a shroud, opening aft. */
export function bell(k: Kit, x: number, y: number, z: number, r: number, shroud: number): void {
  const turn: P3 = [Math.PI / 2, 0, 0];
  k.of("metal").lathe([[r * 0.52, -r * 0.9], [r * 0.62, -r * 0.5], [r * 0.86, 0], [r, r * 0.42], [r * 0.95, r * 0.42], [r * 0.8, 0], [r * 0.55, -r * 0.5]], 0x5a5652, [x, y, z - r * 0.4], turn, 28);
  k.of("dark").cyl(r * 0.55, r * 0.55, 0.05, 0x17120e, [x, y, z - r * 0.85], turn, 24);
  k.of("lit", 1.8).torus(r * 0.42, r * 0.045, 0x8cc8ff, [x, y, z - r * 0.78], undefined, 20);
  k.of("metal");
  for (let i = 0; i < 3; i++) k.torus(r * (0.7 + i * 0.1), r * 0.045, PAINT.brass, [x, y, z - r * (0.75 - i * 0.24)], undefined, 28);
  k.of("paint").lathe([[r * 1.16, -r * 1.3], [r * 1.2, -r * 0.4], [r * 1.12, -r * 0.1], [r * 1.04, -r * 0.1], [r * 1.04, -r * 1.3]], shroud, [x, y, z - r * 0.4], turn, 28);
  // Petals & hydraulic gimbal actuators round the rim.
  k.of("dark");
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.at([x, y, z - r * 0.35], [0, 0, a], () => {
      k.of("dark").box(r * 0.3, r * 0.07, r * 0.66, PAINT.graphite, [0, r * 1.06, 0], [0.1, 0, 0]);
      if (i % 3 === 0) k.of("metal").rod([0, r * 1.16, -r * 0.55], [0, r * 1.02, r * 0.18], r * 0.032, PAINT.steel, 6);
    });
  }
}

/** Small machinery scattered over a flat patch. Local frame: x and z along it, y away from it. */
export function clutter(k: Kit, pos: P3, rot: P3, w: number, l: number, n: number, seed: number, paint: number): void {
  const rng = new SeededRng(seed);
  k.at(pos, rot, () => {
    for (let i = 0; i < n; i++) {
      const x = rng.range(-w / 2, w / 2);
      const z = rng.range(-l / 2, l / 2);
      const t = rng.next();
      if (t < 0.45) k.of("paint").box(rng.range(0.15, 0.6), rng.range(0.05, 0.2), rng.range(0.2, 0.9), t < 0.2 ? PAINT.slate : paint, [x, 0.05, z], undefined, 0.02);
      else if (t < 0.65) k.of("metal").rod([x, 0.06, z - rng.range(0.3, 1.1)], [x, 0.06, z + rng.range(0.3, 1.1)], rng.range(0.025, 0.06), t < 0.55 ? PAINT.steel : PAINT.brass, 6);
      else if (t < 0.85) {
        k.of("dark").box(0.42, 0.06, 0.62, PAINT.graphite, [x, 0.02, z], undefined, 0.015);
        for (let j = 0; j < 4; j++) k.box(0.36, 0.02, 0.05, PAINT.ink, [x, 0.06, z - 0.2 + j * 0.13], [0.5, 0, 0], 0);
      } else k.of("metal").cyl(0.1, 0.13, 0.16, PAINT.steel, [x, 0.08, z], undefined, 12);
    }
  });
}

/** A thruster block with four little nozzles. */
export function jets(k: Kit, pos: P3, rot: P3, s = 1): void {
  k.at(pos, rot, () => {
    k.of("dark").box(0.34 * s, 0.14 * s, 0.34 * s, PAINT.graphite, [0, 0.05 * s, 0], undefined, 0.04 * s);
    k.of("metal");
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) k.cyl(0.06 * s, 0.035 * s, 0.1 * s, PAINT.steel, [x * 0.19 * s, 0.07 * s, z * 0.19 * s], [z * 1.57, 0, -x * 1.57], 10);
  });
}

/** A leg with an oleo and a wide foot. `top` is where it leaves the hull. */
export function leg(k: Kit, top: P3, foot: P3, r = 0.11): void {
  k.of("metal").rod(top, [foot[0], foot[1] + r * 1.4, foot[2]], r, PAINT.steel, 12).rod([top[0], top[1] * 0.4 + foot[1] * 0.6, top[2] - r * 6], [foot[0], foot[1] + r * 3, foot[2]], r * 0.5, 0x5c6266, 8);
  k.of("dark").rod(top, [(top[0] + foot[0]) / 2, (top[1] + foot[1]) / 2, (top[2] + foot[2]) / 2], r * 1.55, PAINT.slate, 12);
  k.cyl(r * 3.2, r * 4.4, r * 1.2, PAINT.graphite, [foot[0], foot[1] + r * 0.6, foot[2]], undefined, 14).cyl(r * 1.4, r * 2.4, r * 1.2, PAINT.slate, [foot[0], foot[1] + r * 1.7, foot[2]], undefined, 14);
}

/** Lights every ship carries: port, starboard and a white one aft. */
export function runningLights(k: Kit, port: P3, tail: P3): void {
  k.of("lit", 9).ball(0.06, 0xff3a2c, port, undefined, 8).ball(0.06, 0x49e06a, [-port[0], port[1], port[2]], undefined, 8).ball(0.05, 0xfff2dc, tail, undefined, 8);
}

/** Closes the aft end round the opening the ramp leaves. */
export function sternFrame(k: Kit, z: number, out: { x: number; y0: number; y1: number }, hole: { w: number; h: number }, color: number): void {
  const t = 0.18;
  const x = hole.w / 2;
  k.of("paint").box(out.x - x, out.y1 - out.y0, t, color, [(out.x + x) / 2, (out.y0 + out.y1) / 2, z], undefined, 0.05).box(out.x - x, out.y1 - out.y0, t, color, [-(out.x + x) / 2, (out.y0 + out.y1) / 2, z], undefined, 0.05);
  k.box(hole.w, out.y1 - hole.h, t, color, [0, (hole.h + out.y1) / 2, z], undefined, 0.03).box(hole.w, -out.y0 - 0.06, t, color, [0, (out.y0 - 0.06) / 2, z], undefined, 0.02);
  k.of("dark");
  for (const s of [-1, 1]) k.box(0.1, hole.h + 0.1, t + 0.1, PAINT.slate, [s * (x + 0.05), hole.h / 2, z], undefined, 0.02);
  k.box(hole.w + 0.2, 0.1, t + 0.1, PAINT.slate, [0, hole.h + 0.05, z], undefined, 0.02);
  k.of("lit", 5).box(hole.w * 0.6, 0.05, 0.03, 0xfff0d4, [0, hole.h + 0.05, z + t / 2 + 0.06], undefined, 0);
}

/** A glazing bar that shows only from outside, so it never crosses the view from the cabin. `out` points away from the hull. */
export function bar(k: Kit, a: P3, b: P3, w: number, out: P3, color: number): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const s = [d[1] * out[2] - d[2] * out[1], d[2] * out[0] - d[0] * out[2], d[0] * out[1] - d[1] * out[0]] as const;
  const l = Math.hypot(...s) / w;
  const at = (p: P3, side: number): P3 => [p[0] + (s[0] / l) * side + out[0] * 0.03, p[1] + (s[1] / l) * side + out[1] * 0.03, p[2] + (s[2] / l) * side + out[2] * 0.03];
  k.face([at(a, 1), at(b, 1), at(b, -1), at(a, -1)], color);
}

/** A stripe of colour laid along a side. */
export const stripe = (k: Kit, pts: readonly P2[], x: number, color: number): void => {
  k.of("paint");
  k.both((s) => k.face((s > 0 ? pts : [...pts].reverse()).map(([z, y]) => [s * x, y, z] as P3), color));
};

export const AMBER = SIGNAL.instrument;
