import { clamp01, lerp, smoothstep } from "@demos/core";
import type { Genome } from "../../../world/breeding.ts";
import { SIDES, face } from "../features.ts";
import { type V3, MARK, HORN, GLOW, SKIN, LEG, WING, type Rigging, add, ring, type Flesh } from "../flesh.ts";
import type { Shape } from "./plan.ts";

/** Birds, bats and moths. */
export function flyer(f: Flesh, g: Genome): Shape {
  const b = g.body;
  const { form } = g.species;
  const [G, L, h] = [b.girth, b.len, b.head];
  const y = b.leg + G * 0.8;
  const sh: V3 = [0, y + G * 0.3, -L * 0.34];
  const hd: V3 = [0, sh[1] + b.neck * 0.62 + h * 0.2, sh[2] - b.neck * 0.7 - h * 0.35];
  f.tube([ring([0, y + G * 0.1, L * 0.5], G * 0.14), ring([0, y, L * 0.24], G * 0.66, G * 0.6), ring([0, y - G * 0.04, -L * 0.08], G, G), ring(sh, G * 0.72, G * 0.76), ring([0, lerp(sh[1], hd[1], 0.6), lerp(sh[2], hd[2], 0.6)], lerp(G * 0.5, h * 0.8, 0.6)), ring(hd, h * 0.95, h * 0.95), ring([0, hd[1] - h * 0.05, hd[2] - h * 0.75], h * 0.66, h * 0.6), ring([0, hd[1] - h * 0.12, hd[2] - h * 1.12], h * 0.16)], 15, { head: (t) => smoothstep(0.42, 0.66, t), role: (t) => (g.species.id === "ash-vulture" ? smoothstep(0.52, 0.62, t) : 0) }, 34);
  const hr: Rigging = { head: 1 };
  if (form.beak) {
    const r: V3 = [0, hd[1] - h * 0.12, hd[2] - h * 0.8];
    f.tube([ring(r, h * 0.44, h * 0.4), ring(add(r, [0, h * 0.05, -b.snout * 0.55]), h * 0.25, h * 0.28), ring(add(r, [0, -h * 0.36, -b.snout]), 0.003)], 10, { ...hr, role: HORN }, 10);
  } else f.blob([0, hd[1] - h * 0.18, hd[2] - h * 0.98], [h * 0.34, h * 0.28, b.snout * 0.7], { ...hr, role: 0.6 }, 9, 5);
  face(f, [0, hd[1] - h * 0.1, hd[2] - h * 0.05], h, g, hr, form.moth ? 0.9 : 0.78, 0.5);
  if (b.ear > 0.01) for (const s of SIDES) {
    if (form.bat) f.tube([ring([s * h * 0.42, hd[1] + h * 0.6, hd[2] - h * 0.1], h * 0.2, h * 0.12), ring([s * (h * 0.6 + b.ear * 0.2), hd[1] + h * 0.6 + b.ear * 0.5, hd[2]], b.ear * 0.26, 0.012), ring([s * (h * 0.7 + b.ear * 0.3), hd[1] + h * 0.6 + b.ear, hd[2] + b.ear * 0.1], 0.003)], 7, { ...hr, role: 0.5 }, 6);
    else if (s > 0) for (let i = 0; i < 4; i++) f.sheet(1, 3, (u, v) => [(u - 0.5) * 0.02, hd[1] + h * 0.8 + v * b.ear * Math.cos(i * 0.34), hd[2] + (v * Math.sin(i * 0.34) + i * 0.06) * b.ear], { ...hr, role: () => MARK });
  }
  if (form.antennae) for (const s of SIDES) f.sheet(1, 5, (u, v) => [s * (h * 0.4 + v * 0.09) + (u - 0.5) * 0.02 * Math.sin(v * 3), hd[1] + h * 0.7 + v * 0.07, hd[2] - h * 0.4 - v * 0.1], { ...hr, role: () => MARK });

  const W = b.wing;
  const chord = form.moth ? W * 0.95 : form.bat ? W * 0.62 : Math.min(L * 0.72, W * 0.46);
  for (const s of SIDES) {
    const hip: V3 = [s * G * 0.6, y + G * 0.52, -L * 0.18];
    const knee: V3 = [hip[0] + s * W * 0.44, hip[1], hip[2]];
    if (form.moth) {
      for (const [hind, span, len, z0] of [[false, 1, 0.62, -0.32], [true, 0.72, 0.7, 0.1]] as const) {
        f.sheet(7, 7, (u, v) => {
          const e = Math.sin(Math.min(1, u * 1.02) * Math.PI * 0.62 + 0.35);
          return [hip[0] + s * u * W * span, hip[1] + (hind ? -0.004 : 0.004), hip[2] + (z0 + (v - 0.35) * len * e * (0.35 + u * 0.95) - (hind ? -0.12 : 0.26) * u) * W * 0.9];
        }, { mode: WING, hip, knee, bend: 0, phase: hind ? 0.94 : 0, role: (u, v) => {
          const eye = Math.hypot(u - 0.62, v - 0.5);
          return eye < 0.17 && g.shine > 0 ? GLOW : smoothstep(0.78, 0.98, Math.max(u, v));
        } });
      }
      continue;
    }
    const fingers = form.bat ? 4 : 8;
    f.sheet(form.bat ? 16 : 18, 4, (u, v) => {
      const lead = -Math.sin(Math.min(1, u * 1.6) * 1.5) * chord * 0.22 + Math.max(0, u - 0.44) * chord * (form.bat ? 0.5 : 0.75);
      const taper = form.bat ? 1 - u * 0.55 : 1 - 0.62 * u ** 2.2;
      const saw = Math.abs(((u * fingers) % 1) - 0.5) * 2;
      const notch = form.bat ? 1 - (1 - saw) * 0.3 : 1 - (u > 0.55 ? (1 - saw) * 0.34 * (u - 0.45) : (1 - saw) * 0.05);
      return [hip[0] + s * u * W, hip[1] + Math.sin(v * 2.4) * chord * 0.07 * (1 - u * 0.7), hip[2] + lead + v * chord * taper * notch - chord * 0.16];
    }, { mode: WING, hip, knee, bend: 1, below: (u: number) => smoothstep(0.38, 0.5, u), role: (u, v) => (form.bat ? SKIN : clamp01(smoothstep(0.66, 0.85, u) + smoothstep(0.7, 0.95, v) * 0.6)) });
    f.tube([ring(add(hip, [-s * G * 0.2, -0.01, -chord * 0.1]), G * 0.26), ring([knee[0], knee[1], knee[2] - chord * 0.34], G * 0.13), ring([hip[0] + s * W * 0.98, hip[1], hip[2] + chord * (form.bat ? 0.1 : 0.22)], 0.004)], 6, { mode: WING, hip, knee, bend: 1, below: (t) => smoothstep(0.4, 0.55, t) }, 10);
  }
  if (form.fan && b.tail > 0.04) for (let i = -2; i <= 2; i++) {
    const a = i * 0.16;
    f.sheet(1, 5, (u, v) => [Math.sin(a) * b.tail * v + (u - 0.5) * G * 0.44 * (0.5 + v * 0.6) * (v > 0.95 ? 0.4 : 1), y + G * 0.12 - v * v * b.tail * 0.1, L * 0.4 + Math.cos(a) * b.tail * v * (1 - Math.abs(i) * 0.06)], { tail: (v) => v * 0.3, role: (_u, v) => v });
  }
  for (const s of SIDES) {
    const hip: V3 = [s * G * 0.38, y - G * 0.5, L * 0.04];
    f.tube([ring(hip, G * 0.24), ring([s * G * 0.38, b.leg * 0.55, L * 0.07], 0.006 + G * 0.06), ring([s * G * 0.38, 0.006, L * 0.02], 0.005 + G * 0.04)], 5, { mode: LEG, hip, swing: 0.6, knee: [s * G * 0.38, b.leg * 0.5, L * 0.07], bend: 0.4, below: (t) => smoothstep(0.5, 0.7, t), phase: s > 0 ? 0 : 0.5, role: HORN }, 6);
    f.thorn([s * G * 0.38, 0.008, L * 0.02], [s * G * 0.42, 0.004, L * 0.02 - G * 0.5], 0.006 + G * 0.04, { mode: LEG, hip, swing: 0.6, knee: hip, bend: 0, phase: s > 0 ? 0 : 0.5, role: HORN }, 4);
  }
  return { neck: sh, wave: [0.03, 1, 0, 1.2], height: hd[1] + h, radius: Math.max(G * 2.4, 0.16), length: L + b.tail };
}
