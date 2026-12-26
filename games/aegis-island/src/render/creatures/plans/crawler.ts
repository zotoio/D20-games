import { lerp, smoothstep } from "@demos/core";
import type { Genome } from "../../../world/breeding.ts";
import { SIDES, face } from "../features.ts";
import { type V3, MARK, HORN, EYE, GLOW, SHELL, CRAWL, type Rigging, add, ring, type Flesh } from "../flesh.ts";
import type { Shape } from "./plan.ts";

/** Crabs, beetles, spiders and mantises. */
export function crawler(f: Flesh, g: Genome): Shape {
  const b = g.body;
  const { form } = g.species;
  const wide = form.wide ?? 1;
  const [L, G] = [b.len, b.girth];
  const spider = form.legs === 4 && !form.crystals;
  const upright = !!form.scythes;
  const y = b.leg * (upright ? 0.72 : 0.5) + G * 0.3;
  const head = b.head > 0.02 ? b.head * (upright ? 1 : 0.9) : G * 0.6;
  const neckRoot: V3 = [0, y + G * 0.1, -L * 0.2];
  const top: V3 = upright ? [0, y + b.neck, -L * 0.34] : [0, y - G * 0.02, -L * (wide > 1 ? 0.34 : 0.46)];
  if (upright) {
    f.tube([ring([0, y + G * 0.5, L * 0.62], 0.01), ring([0, y + G * 0.42, L * 0.36], G * 0.72, G * 0.6), ring([0, y + G * 0.1, 0], G * 0.86, G * 0.74), ring(neckRoot, G * 0.4)], 11, {}, 18);
    f.tube([ring(neckRoot, G * 0.42), ring([0, lerp(neckRoot[1], top[1], 0.5), lerp(neckRoot[2], top[2], 0.6)], G * 0.3), ring(top, G * 0.24)], 9, { head: (t) => t * 0.6 }, 9);
    f.tube([ring([-head * 1.02, top[1] + head * 0.34, top[2] - head * 0.3], head * 0.16), ring([0, top[1] + head * 0.26, top[2] - head * 0.3], head * 0.5, head * 0.42), ring([head * 1.02, top[1] + head * 0.34, top[2] - head * 0.3], head * 0.16)], 8, { head: 0.8 }, 9);
    f.thorn([0, top[1] + head * 0.1, top[2] - head * 0.3], [0, top[1] - head * 0.8, top[2] - head * 0.55], head * 0.36, { head: 0.8 }, 7);
  } else if (spider) {
    f.blob([0, y + G * 0.55, L * 0.32], [G * 1.15, G * 1.02, L * 0.38], {}, 13, 8);
    f.blob([0, y, -L * 0.18], [G * 0.8, G * 0.52, L * 0.26], {}, 11, 6);
  } else {
    f.blob([0, y, 0], [G * wide, G * 0.72, L * 0.5], {}, 18, 12);
    f.blob([0, y - G * 0.04, top[2]], [head * (wide > 1 ? 1.1 : 0.9), head * 0.62, head * 0.75], { head: 0.35 }, 14, 8);
  }
  if (form.shell && !form.crystals) {
    for (const s of SIDES) f.blob([s * G * 0.36, y + G * 0.26, L * 0.12], [G * 0.76, G * 0.74, L * 0.5], { role: SHELL }, 12, 8);
    f.blob([0, y + G * 0.22, -L * 0.3], [G * 0.88, G * 0.58, L * 0.17], { role: SHELL }, 12, 6);
  }
  if (form.crystals) {
    f.blob([0, y + G * 0.22, L * 0.04], [G * 1.18, G * 0.8, L * 0.52], { role: SHELL }, 12, 8);
    for (let i = 0; i < g.spikes; i++) {
      const a = (i / g.spikes) * 6.2832 + g.fur * 6;
      const r = i % 3 === 0 ? 0.2 : 0.72;
      const c: V3 = [Math.cos(a) * G * r, y + G * (0.9 - r * 0.45), L * 0.04 + Math.sin(a) * L * 0.42 * r];
      const len = b.spike * (0.65 + ((i * 37) % 10) / 12) * (i % 3 === 0 ? 1.35 : 1);
      f.crystal(c, [Math.cos(a) * r * 0.9, 1, Math.sin(a) * r * 0.7], len, len * 0.2 + 0.01, { role: GLOW });
    }
  } else if (b.spike > 0.02) for (let i = 0; i < g.spikes; i++) {
    const t = i / Math.max(1, g.spikes - 1);
    const a = Math.PI * (0.12 + t * 0.76);
    if (wide > 1) f.thorn([Math.cos(a) * G * wide * 0.92, y + G * 0.12, -Math.sin(a) * L * 0.42], [Math.cos(a) * (G * wide + b.spike), y + G * 0.2, -Math.sin(a) * (L * 0.44 + b.spike)], b.spike * 0.34, { role: MARK });
  }
  const eyes: Rigging = { head: upright ? 0.8 : 0.35 };
  if (upright) for (const s of SIDES) f.blob([s * head * 0.98, top[1] + head * 0.38, top[2] - head * 0.36], [b.eye * 0.8, b.eye * 1.25, b.eye], { ...eyes, role: EYE }, 9, 6);
  else if (wide > 1) for (const s of SIDES) {
    f.tube([ring([s * G * 0.4, y + G * 0.4, -L * 0.38], b.eye * 0.45), ring([s * G * 0.5, y + G * 0.95, -L * 0.46], b.eye * 0.4)], 6, eyes, 3);
    f.blob([s * G * 0.5, y + G * 1.02, -L * 0.46], [b.eye, b.eye, b.eye], { ...eyes, role: EYE }, 8, 5);
  } else face(f, [0, y - G * 0.08, spider ? -L * 0.26 : top[2]], spider ? G * 0.62 : head * 0.8, g, eyes, 0.62, spider ? 0.66 : 0.62, spider ? 3 : 1);
  if (b.horn > 0.03) {
    f.tube([ring([0, y + G * 0.1, -L * 0.5], G * 0.24), ring([0, y + G * 0.3, -L * 0.5 - b.horn * 0.5], G * 0.15), ring([0, y + G * 0.3 + b.horn * 0.6, -L * 0.5 - b.horn * 0.8], 0.004)], 7, { head: 0.35, role: HORN }, 9);
    if (g.hornPairs > 1) for (const s of SIDES) f.thorn([s * G * 0.4, y, -L * 0.46], [s * G * 0.5, y + G * 0.2, -L * 0.5 - b.horn * 0.6], G * 0.13, { head: 0.35, role: HORN });
  }
  if (form.antennae) for (const s of SIDES) {
    const r: V3 = upright ? [s * head * 0.3, top[1] + head * 0.6, top[2] - head * 0.3] : [s * head * 0.4, y + head * 0.3, top[2] - head * 0.5];
    f.tube([ring(r, 0.008), ring(add(r, [s * L * 0.18, L * 0.22, -L * 0.24]), 0.005), ring(add(r, [s * L * 0.4, L * 0.2, -L * 0.5]), 0.002)], 4, { ...eyes, tail: (t) => t * 0.6, role: HORN }, 8);
  }
  if (form.claws) for (const s of SIDES) {
    const big = s > 0 ? 1.25 : 0.85;
    const e: V3 = [s * G * wide * 1.15, y * 0.9, -L * 0.6];
    f.tube([ring([s * G * wide * 0.72, y * 0.9, -L * 0.28], G * 0.16), ring(e, G * 0.2), ring([s * G * wide * 0.7, y * 1.15, -L * 0.98], G * 0.17)], 8, { head: 0.5 }, 9);
    const c: V3 = [s * G * wide * 0.62, y * 1.25, -L * 1.12];
    f.blob(c, [G * 0.3 * big, G * 0.26 * big, G * 0.42 * big], { head: 0.8, role: 0.55 }, 10, 6);
    f.thorn(add(c, [s * G * 0.14, G * 0.06, -G * 0.24]), add(c, [s * G * 0.04, G * 0.04, -G * 0.92 * big]), G * 0.15 * big, { head: 0.8, role: 0.85 }, 6);
    f.thorn(add(c, [-s * G * 0.16, G * 0.02, -G * 0.22]), add(c, [-s * G * 0.02, G * 0.02, -G * 0.84 * big]), G * 0.12 * big, { head: 0.8, role: 0.85 }, 6);
  }
  if (form.scythes) for (const s of SIDES) {
    const a: V3 = [s * G * 0.3, top[1] - b.neck * 0.24, top[2]];
    const e: V3 = [s * G * 0.7, top[1] - b.neck * 0.72, top[2] - L * 0.22];
    const w: V3 = [s * G * 0.5, top[1] + head * 0.05, top[2] - L * 0.4];
    f.tube([ring(a, G * 0.13), ring(e, G * 0.2), ring(w, G * 0.13)], 8, { head: 0.6 }, 9);
    f.tube([ring(w, G * 0.12, G * 0.07), ring([s * G * 0.4, e[1] + b.neck * 0.2, w[2] - L * 0.06], G * 0.1, G * 0.05), ring([s * G * 0.45, e[1] - b.neck * 0.02, w[2] + L * 0.06], 0.004)], 6, { head: 0.6, role: MARK }, 8);
  }
  const n = form.scythes ? 2 : (form.legs ?? 3);
  for (let i = 0; i < n; i++) for (const s of SIDES) {
    const t = i / (n - 1);
    const fan = lerp(-0.75, 0.85, t);
    const hip: V3 = [s * G * wide * (spider ? 0.6 : 0.72), y - G * 0.12, spider ? lerp(-L * 0.32, -L * 0.04, t) : lerp(-L * 0.24, L * 0.26, t)];
    const reach = b.leg * (spider ? 1.25 : 1.05);
    const foot: V3 = [hip[0] + s * Math.cos(fan) * reach, 0, hip[2] + Math.sin(fan) * reach];
    const knee: V3 = [lerp(hip[0], foot[0], 0.46), y + b.leg * (spider ? 0.62 : 0.3), lerp(hip[2], foot[2], 0.46)];
    const r = Math.max(0.007, b.leg * 0.05 + G * 0.045);
    f.tube([ring(hip, r * 1.5), ring([lerp(hip[0], knee[0], 0.6), lerp(hip[1], knee[1], 0.72), lerp(hip[2], knee[2], 0.6)], r * 1.3), ring(knee, r), ring([lerp(knee[0], foot[0], 0.6), knee[1] * 0.42, lerp(knee[2], foot[2], 0.6)], r * 0.7), ring(foot, r * 0.22)], 6, { mode: CRAWL, hip, swing: 0.42, phase: ((i + (s > 0 ? 1 : 0)) % 2) * 0.5, role: (q) => smoothstep(0.55, 0.8, q) * 0.8 }, 11);
  }
  return { neck: neckRoot, wave: [L * 0.12, 3, 0, 5], height: upright ? top[1] + head : y + G * (form.crystals ? 1.2 : 1), radius: Math.max(G * wide, L * 0.4), length: L * 1.5 };
}
