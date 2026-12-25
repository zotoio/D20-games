import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { Kit, P3 } from "../../kit.ts";
import { clutter } from "../ships/parts.ts";

/** Builds a station round the origin. Ships come in from +z. `rim` turns slowly about z, if there is one. */
export type StationModel = (k: Kit, rim: Kit, lights: Kit) => void;

export const WARM = 0xffcf8f;

/** Rows of lit windows on a flat face. Local x across, y up, z out. */
export function windowRow(k: Kit, pos: P3, rot: P3, w: number, h: number, cols: number, rows: number, seed: number): void {
  k.at(pos, rot, () => {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const v = Math.abs(Math.sin(seed * 12.9 + r * 78.2 + c * 37.7) * 43758.5) % 1;
      k.of(v > 0.45 ? "lit" : "crystal", v > 0.45 ? 0.6 + v * 1.8 : 0).box((w / cols) * 0.62, (h / rows) * 0.42, 0.12, v > 0.45 ? (v > 0.9 ? 0xbfe0f0 : WARM) : 0x14181a, [-w / 2 + ((c + 0.5) * w) / cols, -h / 2 + ((r + 0.5) * h) / rows, 0], undefined, 0);
    }
  });
}

/** A drum lying along z, plated, with bands. */
export function drum(k: Kit, pos: P3, r: number, l: number, color: number, bands = 4): void {
  const turn: P3 = [Math.PI / 2, 0, 0];
  k.of("paint").cyl(r, r, l, color, pos, turn, 32).cyl(r * 0.8, r, r * 0.25, color, [pos[0], pos[1], pos[2] - l / 2 - r * 0.125], [-Math.PI / 2, 0, 0], 32).cyl(r * 0.8, r, r * 0.25, color, [pos[0], pos[1], pos[2] + l / 2 + r * 0.125], turn, 32);
  k.of("dark");
  for (let i = 0; i < bands; i++) k.torus(r * 1.01, r * 0.045, PAINT.slate, [pos[0], pos[1], pos[2] - l / 2 + (i * l) / (bands - 1)], undefined, 32, 6);
}

/** An open lattice beam between two points. */
export function truss(k: Kit, a: P3, b: P3, w: number, color: number = PAINT.slate): void {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(...d);
  const flat = Math.abs(d[1]!) > 0.9 * l;
  const side: P3 = flat ? [1, 0, 0] : [-d[2]! / Math.hypot(d[0]!, d[2]!), 0, d[0]! / Math.hypot(d[0]!, d[2]!)];
  const n: P3 = [(d[1]! * side[2] - d[2]! * side[1]) / l, (d[2]! * side[0] - d[0]! * side[2]) / l, (d[0]! * side[1] - d[1]! * side[0]) / l];
  const at = (t: number, i: number): P3 => {
    const s = i === 0 || i === 3 ? -w / 2 : w / 2;
    const u = i < 2 ? -w / 2 : w / 2;
    return [a[0] + d[0]! * t + side[0] * s + n[0] * u, a[1] + d[1]! * t + side[1] * s + n[1] * u, a[2] + d[2]! * t + side[2] * s + n[2] * u];
  };
  k.of("dark");
  for (let i = 0; i < 4; i++) k.rod(at(0, i), at(1, i), w * 0.06, color, 6);
  const steps = Math.max(1, Math.round(l / (w * 1.3)));
  for (let s = 0; s < steps; s++) for (let i = 0; i < 4; i++) k.rod(at(s / steps, i), at((s + 1) / steps, (i + 1) % 4), w * 0.035, color, 4).rod(at(s / steps, i), at(s / steps, (i + 1) % 4), w * 0.035, color, 4);
}

/** The arm ships tie up to: from the hull at z0 to the clamps near z = 184. */
export function dockArm(k: Kit, lights: Kit, z0: number, color: number): void {
  truss(k, [0, -8, z0], [0, -8, 184], 7);
  k.of("paint").box(4.4, 4, 184 - z0, color, [0, -8, (184 + z0) / 2], undefined, 0.6);
  k.of("metal");
  for (const s of [-1, 1]) k.rod([s * 2.5, -5.6, z0 + 4], [s * 2.5, -5.6, 182], 0.34, s > 0 ? PAINT.brass : PAINT.steel, 8);
  // Illuminated approach portal frames guide incoming hulls along the arm.
  for (let i = 0; i < 3; i++) {
    const pz = z0 + 34 + ((132 - z0) * i) / 2;
    k.of("dark");
    for (const s of [-1, 1]) k.box(1.4, 12, 1.8, PAINT.slate, [s * 10.5, -1.5, pz], [0, 0, s * 0.18], 0.2);
    k.of("paint").box(20, 1.6, 2.2, PAINT.ochre, [0, 4.8, pz], undefined, 0.25);
    lights.of("lit", 5).box(1.2, 0.5, 0.5, SIGNAL.instrument, [-10.2, 4.8, pz + 1.2], undefined, 0).box(1.2, 0.5, 0.5, SIGNAL.instrument, [10.2, 4.8, pz + 1.2], undefined, 0);
  }
  k.of("dark").box(17, 2.4, 10, PAINT.slate, [0, -8.6, 186], undefined, 0.6);
  for (const s of [-1, 1]) {
    k.of("paint").box(2.4, 5, 8, PAINT.ochre, [s * 9, -6.6, 186], undefined, 0.5);
    k.of("metal").box(1.2, 1.4, 5, PAINT.steel, [s * 7.6, -4.6, 186], [0, 0, s * 0.4], 0.2);
    for (let i = 0; i < 8; i++) lights.of("lit", 7).box(0.7, 0.3, 0.7, i % 2 ? SIGNAL.instrument : 0xfff0d0, [s * 4, -4.8, z0 + 8 + ((176 - z0) * i) / 8], undefined, 0);
    lights.of("lit", 12).ball(0.7, s < 0 ? 0xff3a2c : 0x49e06a, [s * 10.4, -4, 190], undefined, 8);
  }
  clutter(k, [0, -5.9, (184 + z0) / 2], [0, 0, 0], 3.4, 160 - z0, 26, 5, color);
}

/** Boxes and pods clinging to a surface, `r` out from the z axis. */
export function clinging(k: Kit, r: number, z0: number, z1: number, n: number, seed: number, colors: readonly number[]): void {
  for (let i = 0; i < n; i++) {
    const h = (o: number) => Math.abs(Math.sin(seed * 3.1 + i * 12.7 + o * 45.3) * 9631.7) % 1;
    const a = h(1) * Math.PI * 2;
    const z = z0 + (z1 - z0) * h(2);
    k.at([Math.cos(a) * r, Math.sin(a) * r, z], [0, 0, a - Math.PI / 2], () => {
      const [w, d, t] = [3 + h(3) * 9, 4 + h(4) * 11, 1.4 + h(5) * 5];
      k.of("paint").box(w, t, d, colors[Math.floor(h(6) * colors.length)]!, [0, t / 2 - 0.4, 0], undefined, 0.4);
      if (h(7) > 0.5) k.of("dark").box(w * 0.7, 0.5, d * 0.7, PAINT.graphite, [0, t - 0.2, 0], undefined, 0.1);
      if (h(8) > 0.6) k.of("metal").rod([0, t, 0], [h(9) * 4, t + 6 + h(9) * 10, 0], 0.18, PAINT.steel, 5);
    });
  }
}

/** A landing pad on short legs, with lamps round its edge. Its deck is at y = 0. */
export function pad(k: Kit, lights: Kit): void {
  k.of("dark").cyl(27, 28.5, 1.6, PAINT.graphite, [0, -0.8, 0], undefined, 8).of("paint").cyl(26.4, 26.4, 0.1, PAINT.ash, [0, 0.0, 0], undefined, 8);
  k.of("paint").torus(17, 0.5, PAINT.warn, [0, 0.02, 0], [Math.PI / 2, 0, 0], 40, 4).box(1, 0.08, 12, PAINT.warn, [0, 0.06, 21]).box(6, 0.08, 1, PAINT.warn, [0, 0.06, -9]);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    k.of("dark").cyl(1.2, 1.6, 14, PAINT.slate, [Math.cos(a) * 22, -7, Math.sin(a) * 22], undefined, 10);
    lights.of("lit", 8).cyl(0.35, 0.45, 0.5, SIGNAL.instrument, [Math.cos(a) * 25.4, 0.3, Math.sin(a) * 25.4], undefined, 8);
  }
  k.of("dark").box(8, 1, 50, PAINT.graphite, [0, -0.6, -48], undefined, 0.2);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) lights.of("lit", 5).box(0.3, 0.3, 0.3, 0xfff0d0, [s * 3.8, 0.1, -28 - i * 8], undefined, 0);
}
