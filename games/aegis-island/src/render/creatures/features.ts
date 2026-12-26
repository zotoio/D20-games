import { lerp } from "@demos/core";
import type { Genome } from "../../world/breeding.ts";
import { type V3, type Ring, HORN, EYE, type Rigging, add, ring, type Flesh } from "./flesh.ts";

export const SIDES = [-1, 1] as const;

/** Eyes with subtle brow/socket rims, in pairs. */
export function face(f: Flesh, c: V3, h: number, g: Genome, rig: Rigging, spread = 0.72, forward = 0.55, count = 1): void {
  const e = g.body.eye;
  if (e < 0.003) return;
  for (const s of SIDES) for (let i = 0; i < count; i++) {
    const k = 1 - i * 0.22;
    const ex = c[0] + s * h * spread * (1 - i * 0.28);
    const ey = c[1] + h * (0.32 + i * 0.26);
    const ez = c[2] - h * (forward + i * 0.16);
    f.blob([ex - s * e * 0.15, ey + e * 0.22, ez + e * 0.12], [e * k * 1.15, e * k * 0.72, e * k * 1.12], { ...rig, role: 0.25 }, 8, 5);
    f.blob([ex, ey, ez], [e * k, e * k, e * k], { ...rig, role: EYE }, 10, 6);
  }
}

/** Curling horns, one pair or more. */
export function horns(f: Flesh, root: V3, h: number, g: Genome, rig: Rigging): void {
  const len = g.body.horn;
  if (len < 0.02) return;
  const turn = 0.9 + Math.abs(g.hornCurl) * 3.4;
  for (let pair = 0; pair < g.hornPairs; pair++) for (const s of SIDES) {
    const pts: Ring[] = [];
    const size = len * (pair ? 0.62 : 1);
    let p: V3 = [root[0] + s * h * (0.42 + pair * 0.2), root[1] + h * (0.72 - pair * 0.1), root[2] + h * (0.1 + pair * 0.32)];
    for (let i = 0; i <= 9; i++) {
      const t = i / 9;
      pts.push(ring(p, lerp(h * 0.24, h * 0.03, t)));
      const a = 0.35 + t * turn;
      const dir = g.hornCurl > 0.35 ? -1 : 1;
      p = add(p, [s * (size / 9) * (0.55 + 0.3 * Math.sin(t * 3)), (size / 9) * Math.cos(a), dir * (size / 9) * Math.sin(a)]);
    }
    f.tube(pts, 7, { ...rig, role: HORN }, 14);
  }
}

/** A row of spikes along the back. */
export function spine(f: Flesh, n: number, h: number, on: (t: number) => { p: V3; rig: Rigging }, role: number, lean = 0.5): void {
  if (h < 0.015) return;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const { p, rig } = on(t);
    const k = h * (0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
    f.thorn([p[0], p[1] - k * 0.15, p[2]], [p[0], p[1] + k, p[2] + k * lean], k * 0.28, { ...rig, role });
  }
}
