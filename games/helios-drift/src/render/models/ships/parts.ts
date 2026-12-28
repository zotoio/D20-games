import { SeededRng } from "@demos/core";
import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { ShipDef } from "../../../content/ships/index.ts";
import type { Kit, P2, P3 } from "../../kit.ts";

/** Glass tint seen from outside: deep smoked aerospace glazing with clearcoat Fresnel reflections. */
export const PANE = 0x101c28;
export const pane = (k: Kit, glass?: Kit): Kit => (glass ? glass.of("crystal") : k.of("crystal", 0.35));

/** Builds a ship's outside into `hull`, landing gear into `legs`, exterior canopy glazing into `glass`, and exterior-only window mullions into `extFrame`. */
export type ShipShell = (hull: Kit, legs: Kit, def: ShipDef, glass?: Kit, extFrame?: Kit) => void;

/** A high-detail drive bell with concentric cooling ribs, chrome hydraulic gimbal actuators, brass coils & shroud, opening aft. */
export function bell(k: Kit, x: number, y: number, z: number, r: number, shroud: number): void {
  const turn: P3 = [Math.PI / 2, 0, 0];
  k.of("metal").lathe(
    [
      [r * 0.50, -r * 0.92],
      [r * 0.62, -r * 0.5],
      [r * 0.87, 0],
      [r, r * 0.44],
      [r * 0.95, r * 0.44],
      [r * 0.80, 0],
      [r * 0.54, -r * 0.5],
    ],
    0x5d6166,
    [x, y, z - r * 0.4],
    turn,
    32,
  );
  // Inner combustion throat + flame-holder injector ring.
  k.of("dark").cyl(r * 0.55, r * 0.55, 0.06, 0x161412, [x, y, z - r * 0.86], turn, 24);
  k.of("chrome").torus(r * 0.52, r * 0.032, PAINT.steel, [x, y, z - r * 0.80], undefined, 24, 6);
  k.of("lit", 2.1).torus(r * 0.41, r * 0.044, 0x8ccdff, [x, y, z - r * 0.78], undefined, 24, 6);
  // Brass regenerative cooling manifold rings around the bell exterior.
  k.of("brass");
  for (let i = 0; i < 4; i++) k.torus(r * (0.68 + i * 0.092), r * 0.038, PAINT.brass, [x, y, z - r * (0.78 - i * 0.21)], undefined, 32, 6);
  // Outer ceramic-painted nacelle shroud with metallic inner lip.
  k.of("gloss").lathe(
    [
      [r * 1.18, -r * 1.32],
      [r * 1.22, -r * 0.4],
      [r * 1.13, -r * 0.08],
      [r * 1.04, -r * 0.08],
      [r * 1.04, -r * 1.32],
    ],
    shroud,
    [x, y, z - r * 0.4],
    turn,
    32,
  );
  k.of("chrome").torus(r * 1.09, r * 0.025, PAINT.steel, [x, y, z - r * 0.48], undefined, 32, 6);
  // 16 overlapping thrust-vectoring petals + 4 exposed chrome hydraulic gimbal pistons & brackets.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    k.at([x, y, z - r * 0.35], [0, 0, a], () => {
      k.of("dark").box(r * 0.26, r * 0.068, r * 0.7, PAINT.graphite, [0, r * 1.06, 0], [0.1, 0, 0], r * 0.014);
      if (i % 4 === 0) {
        k.of("dark").cyl(r * 0.055, r * 0.055, r * 0.34, PAINT.slate, [0, r * 1.17, -r * 0.4], [Math.PI / 2 - 0.16, 0, 0], 10);
        k.of("chrome").rod([0, r * 1.18, -r * 0.56], [0, r * 1.03, r * 0.22], r * 0.032, PAINT.steel, 8);
        k.of("brass").torus(r * 0.052, r * 0.014, PAINT.brass, [0, r * 1.14, -r * 0.24], undefined, 10, 5);
      }
    });
  }
}

/** High-detail aerospace hull greebles: armored hatches, ribbed heat-sinks, chrome/brass conduits & sensor blisters. */
export function clutter(k: Kit, pos: P3, rot: P3, w: number, l: number, n: number, seed: number, paint: number): void {
  const rng = new SeededRng(seed);
  k.at(pos, rot, () => {
    for (let i = 0; i < n; i++) {
      const x = rng.range(-w / 2, w / 2);
      const z = rng.range(-l / 2, l / 2);
      const t = rng.next();
      if (t < 0.38) {
        const bw = rng.range(0.18, 0.62);
        const bh = rng.range(0.06, 0.18);
        const bd = rng.range(0.24, 0.92);
        k.of("paint").box(bw, bh, bd, t < 0.18 ? PAINT.slate : paint, [x, bh / 2, z], undefined, 0.02);
        if (bw > 0.32) k.of("chrome").box(bw * 0.65, 0.018, 0.035, PAINT.steel, [x, bh + 0.006, z + bd * 0.32], undefined, 0.004);
      } else if (t < 0.60) {
        const len = rng.range(0.35, 1.15);
        k.of(t < 0.5 ? "chrome" : "brass").rod([x, 0.065, z - len], [x, 0.065, z + len], rng.range(0.024, 0.055), t < 0.5 ? PAINT.steel : PAINT.brass, 8);
        k.of("dark").box(0.12, 0.08, 0.09, PAINT.graphite, [x, 0.05, z], undefined, 0.01);
      } else if (t < 0.84) {
        k.of("dark").box(0.46, 0.06, 0.68, PAINT.graphite, [x, 0.025, z], undefined, 0.015);
        for (let j = 0; j < 5; j++) k.of("metal").box(0.38, 0.022, 0.048, PAINT.steel, [x, 0.062, z - 0.24 + j * 0.12], [0.48, 0, 0], 0.004);
      } else {
        k.of("dark").cyl(0.12, 0.16, 0.14, PAINT.slate, [x, 0.07, z], undefined, 14);
        k.of("chrome").torus(0.12, 0.018, PAINT.steel, [x, 0.14, z], [Math.PI / 2, 0, 0], 14, 6);
        k.of("gloss").ball(0.09, PAINT.bone, [x, 0.15, z], [1, 0.65, 1], 12);
      }
    }
  });
}

/** Machined RCS attitude-thruster quad pod with recessed chrome cones and armored shroud. */
export function jets(k: Kit, pos: P3, rot: P3, s = 1): void {
  k.at(pos, rot, () => {
    k.of("dark").box(0.38 * s, 0.16 * s, 0.38 * s, PAINT.graphite, [0, 0.06 * s, 0], undefined, 0.045 * s);
    k.of("metal").box(0.24 * s, 0.05 * s, 0.24 * s, PAINT.steel, [0, 0.14 * s, 0], undefined, 0.015 * s);
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      k.of("chrome").cyl(0.068 * s, 0.036 * s, 0.12 * s, PAINT.steel, [x * 0.21 * s, 0.08 * s, z * 0.21 * s], [z * 1.57, 0, -x * 1.57], 12);
      k.of("brass").torus(0.058 * s, 0.01 * s, PAINT.brass, [x * 0.17 * s, 0.08 * s, z * 0.17 * s], [z * 1.57, 0, -x * 1.57], 12, 5);
    }
  });
}

/** Heavy aerospace landing-gear strut with chrome oleo shock-absorber piston, scissor torque links, drag brace & armored footpad. */
export function leg(k: Kit, top: P3, foot: P3, r = 0.11): void {
  const mid: P3 = [(top[0] + foot[0]) * 0.5, (top[1] + foot[1]) * 0.5, (top[2] + foot[2]) * 0.5];
  const knee: P3 = [top[0] * 0.35 + foot[0] * 0.65, top[1] * 0.35 + foot[1] * 0.65, top[2] * 0.35 + foot[2] * 0.65];
  // Gleaming chrome inner oleo shock piston & upper anodized hydraulic housing cylinder.
  k.of("chrome").rod(top, [foot[0], foot[1] + r * 1.5, foot[2]], r * 0.88, PAINT.steel, 14);
  k.of("dark").rod(top, mid, r * 1.6, PAINT.slate, 14);
  k.of("brass").torus(r * 1.48, r * 0.22, PAINT.brass, mid, [Math.PI / 2, 0, 0], 16, 6);
  // Secondary hydraulic drag-brace cylinder + scissor torque links.
  k.of("dark").rod([top[0], top[1] * 0.4 + foot[1] * 0.6, top[2] - r * 5.8], [knee[0], knee[1] + r * 1.5, knee[2] - r * 2.2], r * 0.62, PAINT.graphite, 10);
  k.of("chrome").rod([knee[0], knee[1] + r * 1.5, knee[2] - r * 2.2], [foot[0], foot[1] + r * 2.8, foot[2]], r * 0.42, PAINT.steel, 10);
  k.of("metal")
    .rod(mid, [mid[0], (mid[1] + knee[1]) * 0.5, mid[2] + r * 2.1], r * 0.28, PAINT.steel, 8)
    .rod([mid[0], (mid[1] + knee[1]) * 0.5, mid[2] + r * 2.1], knee, r * 0.28, PAINT.steel, 8);
  // Articulated hydraulic footpad with beveled skirt & rubber traction sole.
  k.of("dark")
    .cyl(r * 3.1, r * 4.4, r * 1.15, PAINT.graphite, [foot[0], foot[1] + r * 0.75, foot[2]], undefined, 16)
    .cyl(r * 1.5, r * 2.5, r * 1.2, PAINT.slate, [foot[0], foot[1] + r * 1.85, foot[2]], undefined, 16);
  k.of("rubber").cyl(r * 4.4, r * 4.5, r * 0.35, PAINT.ink, [foot[0], foot[1] + r * 0.18, foot[2]], undefined, 16);
}

/** Lights every ship carries: port, starboard and a white one aft. */
export function runningLights(k: Kit, port: P3, tail: P3): void {
  k.of("lit", 9).ball(0.065, 0xff3a2c, port, undefined, 10).ball(0.065, 0x49e06a, [-port[0], port[1], port[2]], undefined, 10).ball(0.055, 0xfff2dc, tail, undefined, 10);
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

/** A glazing bar that shows only from outside, offset cleanly to prevent z-fighting with canopy panes. */
export function bar(k: Kit, a: P3, b: P3, w: number, out: P3, color: number): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const s = [d[1] * out[2] - d[2] * out[1], d[2] * out[0] - d[0] * out[2], d[0] * out[1] - d[1] * out[0]] as const;
  const l = Math.hypot(...s) / w;
  const ol = Math.hypot(...out) || 1;
  const ox = (out[0] / ol) * 0.038;
  const oy = (out[1] / ol) * 0.038;
  const oz = (out[2] / ol) * 0.038;
  const at = (p: P3, side: number): P3 => [p[0] + (s[0] / l) * side + ox, p[1] + (s[1] / l) * side + oy, p[2] + (s[2] / l) * side + oz];
  k.face([at(a, 1), at(b, 1), at(b, -1), at(a, -1)], color);
}

/** A stripe of colour laid cleanly along a hull side with slight outward clearance. */
export const stripe = (k: Kit, pts: readonly P2[], x: number, color: number): void => {
  k.of("gloss");
  k.both((s) => k.face((s > 0 ? pts : [...pts].reverse()).map(([z, y]) => [s * (x + 0.025), y, z] as P3), color));
};

export const AMBER = SIGNAL.instrument;
