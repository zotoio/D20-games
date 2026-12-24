import * as THREE from "three";
import { clamp01, lerp, smoothstep } from "@demos/core";
import type { Genome } from "../world/creatures.ts";

type V3 = [number, number, number];
interface Ring {
  c: V3;
  rx: number;
  ry: number;
}

/** What a surface is made of. Values from 0 to 1 blend hide into marking colour. */
export const HIDE = 0;
export const MARK = 1;
export const HORN = 2;
export const EYE = 3;
export const GLOW = 4;
export const SKIN = 5;
export const SHELL = 6;

/** How the vertex shader moves a part. */
const STILL = 0;
const LEG = 1;
const CRAWL = 2;
const WING = 3;
const BELL = 4;

type Along = number | ((t: number) => number);
interface Rigging {
  mode?: number;
  /** Pivot and swing of the upper joint. */
  hip?: V3;
  swing?: number;
  knee?: V3;
  bend?: number;
  /** 0 above the lower joint, 1 below it. */
  below?: Along;
  phase?: number;
  head?: Along;
  tail?: Along;
  role?: Along;
}

const at = (v: Along | undefined, t: number, d = 0): number => (v === undefined ? d : typeof v === "number" ? v : v(t));
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const ring = (c: V3, rx: number, ry = rx): Ring => ({ c, rx, ry });

/** Grows a body out of tubes and sheets, with joint data on every vertex so one draw call can animate a whole herd. */
class Flesh {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly hip: number[] = [];
  private readonly knee: number[] = [];
  private readonly sway: number[] = [];
  private readonly role: number[] = [];
  private readonly idx: number[] = [];

  private vert(p: THREE.Vector3, n: THREE.Vector3, t: number, r: Rigging): void {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    const h = r.hip ?? [0, 0, 0];
    const k = r.knee ?? h;
    this.hip.push(h[0], h[1], h[2], r.swing ?? 0);
    this.knee.push(k[0], k[1], k[2], (r.bend ?? 0) * at(r.below, t));
    this.sway.push(r.phase ?? 0, at(r.head, t), at(r.tail, t), r.mode ?? STILL);
    this.role.push(at(r.role, t));
  }

  /** A closed tube through rings of varying size. Rings are resampled along a smooth curve. */
  tube(rings: readonly Ring[], seg: number, rig: Rigging, steps = rings.length * 2): this {
    const curve = new THREE.CatmullRomCurve3(rings.map((r) => new THREE.Vector3(...r.c)), false, "centripetal");
    const n = Math.max(2, steps);
    const base = this.pos.length / 3;
    const right = new THREE.Vector3(1, 0, 0);
    const tan = new THREE.Vector3();
    const prev = new THREE.Vector3();
    const up = new THREE.Vector3();
    const rad = (t: number, key: "rx" | "ry") => {
      const f = t * (rings.length - 1);
      const i = Math.min(rings.length - 2, Math.floor(f));
      const s = f - i;
      return lerp(rings[i]![key], rings[i + 1]![key], s * s * (3 - 2 * s));
    };
    const pts: THREE.Vector3[] = [];
    const nrm: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const c = curve.getPoint(t);
      curve.getTangent(t, tan);
      if (i === 0) {
        if (Math.abs(tan.x) > 0.9) right.set(0, 0, 1);
      } else if (prev.dot(tan) < 0.9999) right.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(prev, tan));
      right.addScaledVector(tan, -right.dot(tan)).normalize();
      prev.copy(tan);
      up.crossVectors(tan, right).normalize();
      const rx = rad(t, "rx");
      const ry = rad(t, "ry");
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const [x, y] = [Math.cos(a), Math.sin(a)];
        pts.push(new THREE.Vector3().copy(c).addScaledVector(right, x * rx).addScaledVector(up, y * ry));
        nrm.push(new THREE.Vector3());
      }
    }
    const tris: [number, number, number][] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
      const a = i * seg + j;
      const b = i * seg + ((j + 1) % seg);
      tris.push([a, b, a + seg], [b, b + seg, a + seg]);
    }
    for (const [s, dir] of [[0, 1], [n * seg, -1]] as const) for (let j = 1; j < seg - 1; j++) tris.push(dir > 0 ? [s, s + j + 1, s + j] : [s, s + j, s + j + 1]);
    this.commit(pts, nrm, tris, base, (i) => Math.floor(i / seg) / n, rig);
    return this;
  }

  private commit(pts: THREE.Vector3[], nrm: THREE.Vector3[], tris: [number, number, number][], base: number, tOf: (i: number) => number, rig: Rigging): void {
    const u = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (const [a, b, c] of tris) {
      u.subVectors(pts[b]!, pts[a]!);
      v.subVectors(pts[c]!, pts[a]!);
      u.cross(v);
      nrm[a]!.add(u);
      nrm[b]!.add(u);
      nrm[c]!.add(u);
      this.idx.push(base + a, base + b, base + c);
    }
    pts.forEach((p, i) => {
      if (nrm[i]!.lengthSq() < 1e-14) nrm[i]!.set(0, 1, 0);
      this.vert(p, nrm[i]!.normalize(), tOf(i), rig);
    });
  }

  blob(c: V3, r: V3, rig: Rigging, seg = 10, rings = 6): this {
    const list: Ring[] = [];
    for (let i = 0; i <= rings; i++) {
      const a = (i / rings) * Math.PI;
      list.push(ring([c[0], c[1], c[2] + Math.cos(a) * r[2]], Math.max(0.001, Math.sin(a) * r[0]), Math.max(0.001, Math.sin(a) * r[1])));
    }
    return this.tube(list, seg, rig, rings + 2);
  }

  /** Cone or thorn from `a` to `b`. */
  thorn(a: V3, b: V3, r: number, rig: Rigging, seg = 5): this {
    return this.tube([ring(a, r), ring([lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.5), lerp(a[2], b[2], 0.5)], r * 0.55), ring(b, 0.001)], seg, rig, 3);
  }

  /** Faceted crystal with hard edges. */
  crystal(a: V3, dir: V3, len: number, r: number, rig: Rigging): this {
    const d = new THREE.Vector3(...dir).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(q).add(new THREE.Vector3(...a));
    const n = 5;
    const face = (...v: THREE.Vector3[]) => {
      const base = this.pos.length / 3;
      const tris: [number, number, number][] = v.length === 4 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]];
      this.commit(v, v.map(() => new THREE.Vector3()), tris, base, (i) => (i > 1 ? 1 : 0), rig);
    };
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [(i / n) * 6.2832, ((i + 1) / n) * 6.2832];
      const [b0, b1] = [p(Math.cos(a0) * r, 0, Math.sin(a0) * r), p(Math.cos(a1) * r, 0, Math.sin(a1) * r)];
      const [t0, t1] = [p(Math.cos(a0) * r * 0.86, len * 0.72, Math.sin(a0) * r * 0.86), p(Math.cos(a1) * r * 0.86, len * 0.72, Math.sin(a1) * r * 0.86)];
      face(b1, b0, t0, t1);
      face(t1, t0, p(r * 0.12, len, r * 0.1));
    }
    return this;
  }

  /** A thin sheet from a grid of points: wings, fins and feathers. Lit from both sides. */
  sheet(cols: number, rows: number, point: (u: number, v: number) => V3, rig: Omit<Rigging, "role" | "below"> & { role?: (u: number, v: number) => number; below?: Along }): this {
    const base = this.pos.length / 3;
    const pts: THREE.Vector3[] = [];
    const nrm: THREE.Vector3[] = [];
    const tris: [number, number, number][] = [];
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
      pts.push(new THREE.Vector3(...point(i / cols, j / rows)));
      nrm.push(new THREE.Vector3());
      if (i < cols && j < rows) {
        const a = i * (rows + 1) + j;
        tris.push([a, a + rows + 1, a + 1], [a + 1, a + rows + 1, a + rows + 2]);
      }
    }
    const start = this.role.length;
    this.commit(pts, nrm, tris, base, (i) => Math.floor(i / (rows + 1)) / cols, { ...rig, role: 0 } as Rigging);
    if (rig.role) for (let i = 0; i < pts.length; i++) this.role[start + i] = rig.role(Math.floor(i / (rows + 1)) / cols, (i % (rows + 1)) / rows);
    return this;
  }

  build(scale: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const f = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n);
    for (let i = 0; i < this.pos.length; i++) this.pos[i]! *= scale;
    for (const a of [this.hip, this.knee]) for (let i = 0; i < a.length; i++) if (i % 4 !== 3) a[i]! *= scale;
    g.setAttribute("position", f(this.pos, 3));
    g.setAttribute("normal", f(this.nor, 3));
    g.setAttribute("aHip", f(this.hip, 4));
    g.setAttribute("aKnee", f(this.knee, 4));
    g.setAttribute("aSway", f(this.sway, 4));
    g.setAttribute("aRole", f(this.role, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export interface Carcass {
  geometry: THREE.BufferGeometry;
  /** Neck joint, in scaled metres. */
  neck: V3;
  /** Side-to-side wave: metres at full weight, waves per metre, share driven by movement, idle speed. */
  wave: [number, number, number, number];
  /** Height of the back, and half width, for hit tests and portraits. */
  height: number;
  radius: number;
  length: number;
}

const SIDES = [-1, 1] as const;

function face(f: Flesh, c: V3, h: number, g: Genome, rig: Rigging, spread = 0.72, forward = 0.55, count = 1): void {
  const e = g.body.eye;
  if (e < 0.003) return;
  for (const s of SIDES) for (let i = 0; i < count; i++) {
    const k = 1 - i * 0.22;
    f.blob([c[0] + s * h * spread * (1 - i * 0.28), c[1] + h * (0.32 + i * 0.26), c[2] - h * (forward + i * 0.16)], [e * k, e * k, e * k], { ...rig, role: EYE }, 7, 4);
  }
}

function horns(f: Flesh, root: V3, h: number, g: Genome, rig: Rigging): void {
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

function spine(f: Flesh, n: number, h: number, on: (t: number) => { p: V3; rig: Rigging }, role: number, lean = 0.5): void {
  if (h < 0.015) return;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const { p, rig } = on(t);
    const k = h * (0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
    f.thorn([p[0], p[1] - k * 0.15, p[2]], [p[0], p[1] + k, p[2] + k * lean], k * 0.28, { ...rig, role });
  }
}

/** Four-legged animals, and hoppers with oversized hind legs. */
function beast(f: Flesh, g: Genome): Omit<Carcass, "geometry"> {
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
  f.tube(rings, low ? 12 : 14, { head: headAt }, 38);
  const headRig: Rigging = { head: 1 };
  f.blob(hp(h * 1.16 + b.snout, h * 0.05), [h * 0.2, h * 0.14, h * 0.1], { ...headRig, role: HORN }, 6, 4);
  face(f, hp(h * 0.45), h, g, headRig, 0.86, hop && low ? 0.2 : 0.42);

  if (b.ear > 0.01) for (const s of SIDES) {
    const gill = g.species.id === "blind-newt";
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
    const thick = low ? G * 0.6 : G * (b.tail > 0.35 && g.species.id === "stilt-fox" ? 0.5 : 0.2);
    const bush = g.species.id === "stilt-fox";
    const end = (t: number): V3 => [0, r0[1] - Math.sin(down) * b.tail * t * (low ? t : 1) * (low ? 1.1 : 1), r0[2] + Math.cos(down) * b.tail * t];
    const tr = [0, 0.25, 0.5, 0.75, 1].map((t) => ring(end(t), Math.max(0.003, bush ? thick * (0.4 + Math.sin(t * 2.7) * 0.85) * (1 - t * 0.3) : thick * (1 - t) ** 0.8 + 0.004)));
    f.tube(tr, 8, { tail: (t) => t * t, role: (t) => (bush ? smoothstep(0.7, 0.85, t) : 0) }, 10);
    if (g.species.id === "basalt-ox") f.blob(end(1), [0.05, 0.12, 0.06], { tail: 1, role: MARK }, 7, 4);
  }

  const role = g.species.glow ? MARK : b.spike > 0.12 ? HORN : MARK;
  spine(f, g.spikes, b.spike, (t) => {
    const z = lerp(-L * 0.42, L * 0.46, t);
    return { p: [0, lift(z) + G * (0.9 - Math.max(0, t - 0.8)), z], rig: {} };
  }, role);

  if (form.shell) {
    const n = 9;
    const list: Ring[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI;
      list.push(ring([0, y + G * 0.12 + Math.sin(a) * G * 0.35, Math.cos(a) * L * 0.6], Math.max(0.002, Math.sin(a) ** 0.7 * G * 1.42), Math.max(0.002, Math.sin(a) ** 0.7 * G * 0.98)));
    }
    f.tube(list, 16, { role: SHELL }, 16);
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

/** Two-legged runners and waders. */
function strider(f: Flesh, g: Genome): Omit<Carcass, "geometry"> {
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
    13,
    { head: (t) => smoothstep(0.42, 0.66, t), role: (t) => smoothstep(0.6, 0.74, t) * 0.8 },
    34,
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

/** Crabs, beetles, spiders and mantises. */
function crawler(f: Flesh, g: Genome): Omit<Carcass, "geometry"> {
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
    f.blob([0, y, 0], [G * wide, G * 0.72, L * 0.5], {}, 14, 9);
    f.blob([0, y - G * 0.04, top[2]], [head * (wide > 1 ? 1.1 : 0.9), head * 0.62, head * 0.75], { head: 0.35 }, 10, 6);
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

/** Birds, bats and moths. */
function flyer(f: Flesh, g: Genome): Omit<Carcass, "geometry"> {
  const b = g.body;
  const { form } = g.species;
  const [G, L, h] = [b.girth, b.len, b.head];
  const y = b.leg + G * 0.8;
  const sh: V3 = [0, y + G * 0.3, -L * 0.34];
  const hd: V3 = [0, sh[1] + b.neck * 0.62 + h * 0.2, sh[2] - b.neck * 0.7 - h * 0.35];
  f.tube([ring([0, y + G * 0.1, L * 0.5], G * 0.14), ring([0, y, L * 0.24], G * 0.66, G * 0.6), ring([0, y - G * 0.04, -L * 0.08], G, G), ring(sh, G * 0.72, G * 0.76), ring([0, lerp(sh[1], hd[1], 0.6), lerp(sh[2], hd[2], 0.6)], lerp(G * 0.5, h * 0.8, 0.6)), ring(hd, h * 0.95, h * 0.95), ring([0, hd[1] - h * 0.05, hd[2] - h * 0.75], h * 0.66, h * 0.6), ring([0, hd[1] - h * 0.12, hd[2] - h * 1.12], h * 0.16)], 11, { head: (t) => smoothstep(0.42, 0.66, t), role: (t) => (g.species.id === "ash-vulture" ? smoothstep(0.52, 0.62, t) : 0) }, 26);
  const hr: Rigging = { head: 1 };
  if (form.beak) {
    const r: V3 = [0, hd[1] - h * 0.12, hd[2] - h * 0.8];
    f.tube([ring(r, h * 0.42, h * 0.38), ring(add(r, [0, h * 0.04, -b.snout * 0.55]), h * 0.24, h * 0.26), ring(add(r, [0, -h * 0.34, -b.snout]), 0.003)], 7, { ...hr, role: HORN }, 7);
  } else f.blob([0, hd[1] - h * 0.18, hd[2] - h * 0.98], [h * 0.34, h * 0.28, b.snout * 0.7], { ...hr, role: 0.6 }, 7, 4);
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

function fish(f: Flesh, g: Genome): Omit<Carcass, "geometry"> {
  const b = g.body;
  const [G, L] = [b.girth, b.len];
  const tail = (z: number) => smoothstep(-L * 0.2, L * 0.72, z);
  const w = (t: number) => tail(lerp(L * 0.5, -L * 0.5, t));
  f.tube([ring([0, 0, L * 0.5], G * 0.08, G * 0.2), ring([0, 0, L * 0.3], G * 0.26, G * 0.52), ring([0, 0, 0], G * 0.52, G * 1.12), ring([0, 0, -L * 0.24], G * 0.54, G * 1.02), ring([0, -G * 0.06, -L * 0.42], G * 0.36, G * 0.54), ring([0, -G * 0.1, -L * 0.52], G * 0.1, G * 0.14)], 12, { tail: w }, 22);
  for (const s of SIDES) {
    f.blob([s * G * 0.38, G * 0.16, -L * 0.36], [b.eye, b.eye, b.eye], { role: EYE }, 7, 4);
    f.sheet(2, 3, (u, v) => [s * (G * 0.42 + u * G * 0.9), -G * 0.25 - u * G * 0.5, -L * 0.14 + v * G * (0.5 + u * 0.7)], { tail: 0.1, role: () => 0.8 });
    f.sheet(4, 4, (u, v) => [0, s * (G * 0.1 + u * b.tail * 0.8) * (0.5 + v * 0.5), L * 0.46 + v * b.tail * (0.45 + u * 0.75)], { tail: 1, role: (u, v) => Math.max(u, v) });
  }
  f.sheet(6, 3, (u, v) => {
    const z = lerp(-L * 0.18, L * 0.34, u);
    return [0, G * lerp(1, 0.44, u) * 0.96 + v * b.spike * Math.sin(0.5 + u * 2.4), z + v * b.spike * 0.5];
  }, { tail: 0.4, role: (_u, v) => 0.4 + v * 0.6 });
  return { neck: [0, 0, -L * 0.2], wave: [L * 0.2, 6 / L, 1, 0], height: G * 2, radius: Math.max(G * 1.4, L * 0.35), length: L + b.tail };
}

function serpent(f: Flesh, g: Genome): Omit<Carcass, "geometry"> {
  const b = g.body;
  const { form } = g.species;
  const [G, L, h] = [b.girth, b.len, b.head];
  const front = -L * 0.42;
  const rings: Ring[] = [];
  const n = 13;
  const thick = (t: number) => Math.max(0.004, G * Math.min(1, t * 2.4) ** 0.8 * (1 - smoothstep(0.86, 1, t) * 0.3));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const r = thick(t);
    const z = lerp(L * 0.58, front, t);
    rings.push(ring([0, r * 0.94 + smoothstep(0.84, 1, t) * h * 1.5, z], r, r * 0.95));
  }
  const nk = rings[n]!.c;
  f.tube(rings, 11, { tail: (t) => (1 - smoothstep(0.86, 1, t)) * Math.min(1, 0.4 + (1 - t)), head: (t) => smoothstep(0.86, 1, t) }, 56);
  const hr: Rigging = { head: 1 };
  f.tube([ring(add(nk, [0, 0, h * 0.3]), G * 0.7), ring(add(nk, [0, h * 0.06, -h * 0.4]), h * 0.92, h * 0.6), ring(add(nk, [0, h * 0.02, -h * 1.1]), h * 0.76, h * 0.48), ring(add(nk, [0, -h * 0.06, -h * 1.2 - b.snout]), h * 0.42, h * 0.28), ring(add(nk, [0, -h * 0.08, -h * 1.36 - b.snout]), h * 0.1)], 11, hr, 15);
  face(f, add(nk, [0, h * 0.02, -h * 0.5]), h, g, hr, 0.7, 0.45);
  horns(f, add(nk, [0, -h * 0.25, -h * 0.1]), h, g, hr);
  if (form.hood) for (const s of SIDES) f.sheet(4, 6, (u, v) => [s * (G * 0.6 + Math.sin(v * Math.PI) * u * h * 1.5), nk[1] + h * 0.3 - v * h * 1.5 - u * h * 0.1, nk[2] + h * (0.1 + v * 1.4)], { head: 0.75, role: (u) => u });
  spine(f, g.spikes * 2, b.spike, (t) => {
    const k = lerp(0.84, 0.14, t);
    const r = thick(k);
    return { p: [0, r * 1.85, lerp(L * 0.58, front, k)], rig: { tail: Math.min(1, 0.4 + (1 - k)) } };
  }, MARK, 0.8);
  return { neck: [0, G, front + L * 0.12], wave: [Math.min(0.42, L * 0.095), 7.4 / L, 1, 0], height: nk[1] + h, radius: Math.max(0.34, L * 0.12), length: L };
}

function jelly(f: Flesh, g: Genome): Omit<Carcass, "geometry"> {
  const b = g.body;
  const [R, H] = [b.girth, b.len * 0.5];
  const outline: [number, number][] = [[0.01, 1], [0.42, 0.94], [0.76, 0.72], [0.96, 0.4], [1, 0.12], [0.9, 0], [0.74, 0.1], [0.5, 0.36], [0.01, 0.5]];
  f.sheet(20, 16, (u, v) => {
    const q = v * (outline.length - 1);
    const i = Math.min(outline.length - 2, Math.floor(q));
    const [r, y] = [0, 1].map((k) => lerp(outline[i]![k]!, outline[i + 1]![k]!, q - i)) as [number, number];
    return [Math.cos(-u * 6.28319) * R * r, y * H, Math.sin(-u * 6.28319) * R * r];
  }, { mode: BELL, hip: [0, H * 0.6, 0], swing: 1, role: (_u, v) => (v > 0.42 && v < 0.62 ? MARK : 0) });
  f.blob([0, H * 0.62, 0], [R * 0.34, H * 0.22, R * 0.34], { mode: BELL, hip: [0, H * 0.6, 0], swing: 0.6, role: GLOW }, 9, 6);
  for (let i = 0; i < g.spikes + 2; i++) {
    const a = (i / (g.spikes + 2)) * 6.2832;
    const inner = i % 3 === 0;
    const r = R * (inner ? 0.3 : 0.84);
    const len = b.tail * (inner ? 1 : 0.7 + ((i * 29) % 10) / 24);
    const c = (t: number): V3 => [Math.cos(a) * r * (1 - t * 0.25), H * (inner ? 0.4 : 0.06) - t * len, Math.sin(a) * r * (1 - t * 0.25)];
    f.tube([ring(c(0), inner ? 0.022 : 0.009), ring(c(0.5), inner ? 0.03 : 0.006), ring(c(1), 0.002)], 5, { tail: (t) => t, role: inner ? 0.6 : GLOW }, 12);
  }
  return { neck: [0, H, 0], wave: [b.tail * 0.13, 7 / b.tail, 0, 1.5], height: H, radius: R * 1.1, length: R * 2 };
}

const BUILD = { beast, hopper: beast, strider, crawler, flyer, fish, serpent, jelly } as const;

/** Builds the mesh for one variant, already scaled to its own size. */
export function grow(g: Genome): Carcass {
  const f = new Flesh();
  const c = BUILD[g.species.plan](f, g);
  const k = g.scale;
  return { geometry: f.build(k), neck: [c.neck[0] * k, c.neck[1] * k, c.neck[2] * k], wave: [c.wave[0] * k, c.wave[1] / k, c.wave[2], c.wave[3]], height: c.height * k, radius: c.radius * k, length: c.length * k };
}
