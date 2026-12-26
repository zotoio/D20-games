import { lerp, smoothstep } from "@demos/core";
import type { Genome } from "../../../world/breeding.ts";
import { SIDES, face } from "../features.ts";
import { type V3, MARK, HORN, LEG, type Rigging, add, ring, type Flesh } from "../flesh.ts";
import type { Shape } from "./plan.ts";

/** Two-legged runners and waders. */
export function strider(f: Flesh, g: Genome): Shape {
  const b = g.body;
  const [G, L, h] = [b.girth, b.len, b.head];
  const y = b.leg + G * 0.7;
  const sh: V3 = [0, y + G * 0.35, -L * 0.38];
  const top: V3 = [0, sh[1] + b.neck, sh[2] - b.neck * 0.34];
  f.tube(
    [
      ring([0, y + G * 0.35, L * 0.56], G * 0.12),
      ring([0, y + G * 0.18, L * 0.36], G * 0.6, G * 0.56),
      ring([0, y, L * 0.05], G * 0.98, G),
      ring([0, y + G * 0.02, -L * 0.22], G * 0.9, G * 0.96),
      ring(sh, G * 0.52, G * 0.58),
      ring([0, sh[1] + b.neck * 0.3, sh[2] - b.neck * 0.36], h * 0.62),
      ring([0, sh[1] + b.neck * 0.68, sh[2] - b.neck * 0.24], h * 0.5),
      ring(top, h * 0.78, h * 0.8),
      ring([0, top[1] + h * 0.2, top[2] - h * 0.7], h * 0.82, h * 0.78),
      ring([0, top[1] + h * 0.06, top[2] - h * 1.5], h * 0.36, h * 0.3),
    ],
    17,
    { head: (t) => smoothstep(0.42, 0.66, t), role: (t) => smoothstep(0.6, 0.74, t) * 0.8 },
    44,
  );
  const hr: Rigging = { head: 1 };
  const beak: V3 = [0, top[1] + h * 0.08, top[2] - h * 1.3];
  f.tube([ring(beak, h * 0.32, h * 0.3), ring(add(beak, [0, -h * 0.05, -b.snout * 0.55]), h * 0.16, h * 0.17), ring(add(beak, [0, -h * 0.22, -b.snout]), 0.003)], 7, { ...hr, role: HORN }, 7);
  face(f, [0, top[1], top[2] - h * 0.2], h, g, hr, 0.74, 0.5);
  if (b.horn > 0.02) for (let i = 0; i < 5; i++) {
    const a = i * 0.3;
    f.sheet(1, 3, (u, v) => [(u - 0.5) * 0.03, top[1] + h * 0.7 + Math.cos(a) * b.horn * v, top[2] - h * 0.3 + (Math.sin(a) * v + i * 0.05 * (1 - v)) * b.horn * 1.3], { ...hr, role: () => MARK });
  }
  for (const s of SIDES) f.tube([ring([s * G * 0.72, y + G * 0.36, -L * 0.24], G * 0.12, G * 0.3), ring([s * G * 0.98, y + G * 0.14, L * 0.08], G * 0.16, G * 0.55), ring([s * G * 0.62, y + G * 0.12, L * 0.52], 0.01, G * 0.12)], 8, { role: 0.75 }, 9);
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.13;
    f.sheet(1, 4, (u, v) => [Math.sin(a) * b.tail * v + (u - 0.5) * G * 0.3 * (0.4 + Math.sin(v * 2.6)), y + G * 0.36 + v * b.tail * (0.24 - Math.abs(i) * 0.05), L * 0.46 + Math.cos(a) * b.tail * v], { tail: 0.4, role: (_u, v) => v });
  }
  for (const [s, ph] of [[-1, 0], [1, 0.5]] as const) {
    const hip: V3 = [s * G * 0.5, y - G * 0.3, L * 0.02];
    const knee: V3 = [s * G * 0.48, b.leg * 0.52, b.leg * 0.16];
    const thin = 0.012 + b.leg * 0.018;
    f.tube([ring([hip[0], hip[1] + G * 0.2, hip[2]], G * 0.3, G * 0.42), ring([s * G * 0.5, lerp(hip[1], knee[1], 0.55), L * 0.02 - b.leg * 0.03], G * 0.18), ring(knee, thin * 1.4), ring([s * G * 0.47, b.leg * 0.25, b.leg * 0.05], thin), ring([s * G * 0.46, thin, 0], thin * 1.1)], 7, { mode: LEG, hip, swing: 0.62, knee, bend: 1.05, below: (t) => smoothstep(0.38, 0.55, t), phase: ph, role: (t) => (t > 0.5 ? HORN : 0) }, 12);
    for (const toe of [-0.5, 0, 0.5]) f.thorn([s * G * 0.46, thin * 0.8, 0], [s * G * 0.46 + Math.sin(toe) * b.leg * 0.2, 0.004, -Math.cos(toe) * b.leg * 0.2], thin, { mode: LEG, hip, swing: 0.62, knee, bend: 1.05, below: 1, phase: ph, role: HORN }, 5);
  }
  return { neck: sh, wave: [0.05, 1, 0, 1.4], height: top[1] + h * 0.8, radius: Math.max(G * 1.2, L * 0.34), length: L + b.tail + b.neck * 0.5 };
}
