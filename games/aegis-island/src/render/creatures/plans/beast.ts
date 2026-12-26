import { lerp, smoothstep } from "@demos/core";
import type { Genome } from "../../../world/breeding.ts";
import { SIDES, face, horns, spine } from "../features.ts";
import { type V3, type Ring, MARK, HORN, EYE, GLOW, SHELL, LEG, type Rigging, add, ring, type Flesh } from "../flesh.ts";
import type { Shape } from "./plan.ts";

/** Four-legged animals, and hoppers with oversized hind legs. */
export function beast(f: Flesh, g: Genome): Shape {
  const b = g.body;
  const { form, plan } = g.species;
  const low = !!form.low;
  const hop = plan === "hopper";
  const G = b.girth;
  const L = b.len;
  const y = b.leg + G * (low ? 0.62 : 0.8);
  const rise = hop ? (low ? 0.3 : 0.42) : 0;
  const lift = (z: number) => y + (-z / L) * rise * L * 0.9;
  const lean = low ? 0.12 : hop ? 0.7 : 0.72 + Math.min(0.35, b.neck * 0.5);
  const sh: V3 = [0, lift(-L * 0.46) + G * 0.12, -L * 0.46];
  const nk: V3 = [0, sh[1] + Math.sin(lean) * b.neck, sh[2] - Math.cos(lean) * b.neck];
  const h = b.head;
  const drop = low ? 0 : 0.28;
  const hp = (d: number, up = 0): V3 => [0, nk[1] + h * 0.2 - d * drop + up, nk[2] - d];
  const rings: Ring[] = [
    ring([0, lift(L * 0.52) + G * 0.05, L * 0.52], G * 0.16),
    ring([0, lift(L * 0.42), L * 0.42], G * 0.74, G * 0.72),
    ring([0, lift(L * 0.22), L * 0.22], G * (hop ? 1.16 : 0.98), G * (hop ? 1.1 : 1)),
    ring([0, lift(0) - G * 0.05, 0], G * (low ? 1.05 : 0.92), G * (low ? 0.82 : 1)),
    ring([0, lift(-L * 0.26), -L * 0.26], G * 0.96, G * 1.02),
    ring(sh, G * 0.7, G * 0.8),
    ring([0, lerp(sh[1], nk[1], 0.55), lerp(sh[2], nk[2], 0.55)], lerp(G * 0.62, h * 0.8, 0.55), lerp(G * 0.7, h * 0.86, 0.55)),
    ring(hp(-h * 0.1), h * 0.84, h * 0.88),
    ring(hp(h * 0.55), h * 0.98, h * 0.92),
    ring(hp(h * 1.15), h * 0.72, h * 0.66),
    ring(hp(h * 1.05 + b.snout * 0.6), h * 0.5, h * 0.44),
    ring(hp(h * 1.1 + b.snout), h * 0.42, h * 0.36),
    ring(hp(h * 1.2 + b.snout), h * 0.12, h * 0.1),
  ];
  const headAt = (t: number) => smoothstep(0.4, 0.58, t);
  f.tube(rings, low ? 16 : 18, { head: headAt }, 48);
  const headRig: Rigging = { head: 1 };
  // Sculpted wet snout pad & paired nostrils + cheek brow ridges.
  f.blob(hp(h * 1.16 + b.snout, h * 0.05), [h * 0.22, h * 0.15, h * 0.12], { ...headRig, role: HORN }, 9, 5);
  for (const s of SIDES) {
    f.blob(add(hp(h * 1.2 + b.snout, h * 0.07), [s * h * 0.11, 0, 0]), [h * 0.055, h * 0.05, h * 0.06], { ...headRig, role: EYE }, 6, 4);
  }
  face(f, hp(h * 0.45), h, g, headRig, 0.86, hop && low ? 0.2 : 0.42);

  if (b.ear > 0.01) for (const s of SIDES) {
    const gill = !!form.gills;
    for (let i = 0; i < (gill ? 3 : 1); i++) {
      const root = hp(-h * 0.05 + (gill ? i * h * 0.22 - h * 0.1 : 0), h * (gill ? 0.2 : 0.66));
      const up = gill ? 0.3 - i * 0.22 : hop ? 1 : 0.8;
      const tip = add(root, [s * (h * 0.5 + b.ear * (gill ? 0.8 : 0.42)), b.ear * up, b.ear * (gill ? 0.5 : 0.3)]);
      root[0] = s * h * 0.55;
      f.tube([ring(root, b.ear * 0.1 + h * 0.08, h * 0.08), ring([lerp(root[0], tip[0], 0.45), lerp(root[1], tip[1], 0.5), lerp(root[2], tip[2], 0.5)], b.ear * (gill ? 0.1 : 0.25), b.ear * 0.07), ring(tip, 0.003)], 7, { ...headRig, role: gill ? GLOW : (t) => t * 0.7 }, 6);
    }
  }
  horns(f, hp(h * 0.1), h, g, headRig);
  if (form.tusks) for (const s of SIDES) {
    const r = hp(h * 0.9 + b.snout * 0.6, -h * 0.25);
    f.tube([ring([s * h * 0.4, r[1], r[2]], h * 0.12), ring([s * h * 0.78, r[1] + h * 0.12, r[2] - h * 0.35], h * 0.09), ring([s * h * 0.74, r[1] + h * 0.68, r[2] - h * 0.42], 0.003)], 6, { ...headRig, role: HORN }, 7);
  }

  if (b.tail > 0.03) {
    const r0: V3 = [0, lift(L * 0.5) + G * 0.1, L * 0.48];
    const down = low ? 0.3 : 0.8;
    const thick = low ? G * 0.6 : G * (form.brush ? 0.5 : 0.2);
    const bush = !!form.brush;
    const end = (t: number): V3 => [0, r0[1] - Math.sin(down) * b.tail * t * (low ? t : 1) * (low ? 1.1 : 1), r0[2] + Math.cos(down) * b.tail * t];
    const tr = [0, 0.25, 0.5, 0.75, 1].map((t) => ring(end(t), Math.max(0.003, bush ? thick * (0.4 + Math.sin(t * 2.7) * 0.85) * (1 - t * 0.3) : thick * (1 - t) ** 0.8 + 0.004)));
    f.tube(tr, 8, { tail: (t) => t * t, role: (t) => (bush ? smoothstep(0.7, 0.85, t) : 0) }, 10);
    if (form.tuft) f.blob(end(1), [0.05, 0.12, 0.06], { tail: 1, role: MARK }, 7, 4);
  }

  const role = g.species.glow ? MARK : b.spike > 0.12 ? HORN : MARK;
  spine(f, g.spikes, b.spike, (t) => {
    const z = lerp(-L * 0.42, L * 0.46, t);
    return { p: [0, lift(z) + G * (0.9 - Math.max(0, t - 0.8)), z], rig: {} };
  }, role);

  if (form.shell) {
    const n = 12;
    const list: Ring[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI;
      const dome = Math.sin(a) ** 0.65;
      list.push(ring([0, y + G * 0.1 + Math.sin(a) * G * 0.38, Math.cos(a) * L * 0.62], Math.max(0.002, dome * G * 1.46), Math.max(0.002, dome * G * 1.02)));
    }
    f.tube(list, 22, { role: SHELL }, 22);
    // Flared marginal carapace rim & dorsal ridge keel.
    for (let i = 0; i < 5; i++) {
      const t = (i + 0.5) / 5;
      const z = lerp(-L * 0.42, L * 0.42, t);
      f.blob([0, y + G * (0.48 + 0.12 * Math.sin(t * Math.PI)), z], [G * 0.36, G * 0.16, L * 0.12], { role: SHELL }, 8, 5);
    }
  }

  const legs = [
    [-1, -1, 0], [1, -1, 0.5], [-1, 1, 0.5], [1, 1, 0],
  ] as const;
  for (const [s, end, ph] of legs) {
    const back = end > 0;
    const big = hop && back ? 1.5 : 1;
    const out = low ? G * 0.86 : G * 0.52;
    const z = end * L * (back ? 0.33 : 0.31);
    const hip: V3 = [s * out, lift(z) - G * (low ? 0.1 : 0.2), z];
    const footX = low ? s * (G * 0.9 + b.leg * 0.95) : s * G * 0.5;
    const footZ = hop && back ? z - b.leg * 0.2 : z + (low ? -b.leg * 0.15 : 0);
    const kneeY = low ? hip[1] * 0.92 : hip[1] * (back ? 0.54 : 0.48);
    const kneeZ = z + (hop && back ? -b.leg * 0.55 : back ? b.leg * 0.13 : -b.leg * 0.03);
    const knee: V3 = [low ? lerp(hip[0], footX, 0.62) : lerp(hip[0], footX, 0.6), kneeY, kneeZ];
    const t0 = (low ? G * 0.3 : G * 0.38) * big;
    const thin = Math.max(0.012, Math.min(G * 0.2, b.leg * 0.13) * (hop && back ? 1.15 : 1));
    f.tube(
      [
        ring([hip[0] * 0.8, hip[1] + G * 0.18, hip[2]], t0 * 0.7, t0),
        ring([lerp(hip[0], knee[0], 0.35), lerp(hip[1], knee[1], 0.35), lerp(hip[2], knee[2], 0.35)], t0 * 0.78, t0 * 0.95),
        ring(knee, thin * 1.15),
        ring([lerp(knee[0], footX, 0.55), knee[1] * 0.45, lerp(knee[2], footZ, 0.5)], thin * 0.8),
        ring([footX, thin * 0.95, footZ], thin * 0.95),
        ring([footX, thin * 0.35, footZ - thin * (hop && back ? 3.2 : 0.9)], thin * 0.95, thin * 0.5),
        ring([footX, thin * 0.2, footZ - thin * (hop && back ? 4.6 : 1.5)], thin * 0.25, thin * 0.12),
      ],
      8,
      { mode: LEG, hip, swing: low ? 0.75 : 0.52, knee, bend: low ? 0.35 : 0.85, below: (t) => smoothstep(0.28, 0.42, t), phase: hop ? (back ? 0 : 0.42) : ph, role: (t) => (t > 0.8 && !low ? HORN : 0) },
      14,
    );
  }
  return { neck: sh, wave: [b.tail * (low ? 0.28 : 0.2), low ? 5 / Math.max(0.3, b.tail) : 1.4, low ? 1 : 0.3, low ? 0.6 : 1.7], height: Math.max(nk[1] + h, y + G) * 0.92, radius: Math.max(G * 1.1, L * 0.36), length: L + b.neck + h * 2 + b.snout };
}
