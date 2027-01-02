import * as THREE from "three";
import { lerp } from "@demos/core";

export type V3 = [number, number, number];
export interface Ring {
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
export const STILL = 0;
export const LEG = 1;
export const CRAWL = 2;
export const WING = 3;
export const BELL = 4;

export type Along = number | ((t: number) => number);
export interface Rigging {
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

export const at = (v: Along | undefined, t: number, d = 0): number => (v === undefined ? d : typeof v === "number" ? v : v(t));
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const ring = (c: V3, rx: number, ry = rx): Ring => ({ c, rx, ry });

/** Grows a body out of tubes and sheets, with joint data on every vertex so one draw call can animate a whole herd. */
export class Flesh {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly hip: number[] = [];
  private readonly knee: number[] = [];
  private readonly sway: number[] = [];
  private readonly role: number[] = [];
  private readonly idx: number[] = [];
  /** Tessellation multiplier. 1 is the live procedural mesh; export uses a higher value for hero GLBs. */
  readonly detail: number;

  constructor(detail = 1) {
    this.detail = Math.max(1, detail);
  }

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
    seg = Math.max(4, Math.round(seg * this.detail));
    const n = Math.max(2, Math.round(steps * this.detail));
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
    cols = Math.max(1, Math.round(cols * this.detail));
    rows = Math.max(1, Math.round(rows * this.detail));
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
