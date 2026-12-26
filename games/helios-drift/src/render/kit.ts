import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type P3 = readonly [number, number, number];
export type P2 = readonly [number, number];

/** What a part is made of. `glow` lights it up in its own colour. */
export interface Finish {
  rough: number;
  metal: number;
  glow: number;
}
const f = (rough: number, metal: number, glow = 0): Finish => ({ rough, metal, glow });
export const FINISH = {
  paint: f(0.48, 0.14),
  gloss: f(0.18, 0.14),
  metal: f(0.28, 0.94),
  chrome: f(0.10, 0.98),
  brass: f(0.24, 0.92),
  dark: f(0.42, 0.72),
  rubber: f(0.90, 0.02),
  cloth: f(0.96, 0),
  stone: f(0.96, 0),
  crystal: f(0.08, 0.08),
  chitin: f(0.22, 0.18),
  lit: f(0.45, 0, 1),
} as const satisfies Record<string, Finish>;

const NONE: P3 = [0, 0, 0];
const ONE: P3 = [1, 1, 1];
const m4 = new THREE.Matrix4();
const pos4 = new THREE.Vector3();
const scl4 = new THREE.Vector3();
const q4 = new THREE.Quaternion();
const e4 = new THREE.Euler();

/** Collects coloured shapes and merges them into one geometry, so a whole ship is one draw call. */
export class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];
  private finish: Finish = FINISH.paint;
  private readonly stack: THREE.Matrix4[] = [];
  private base: THREE.Matrix4 | null = null;

  /** Everything added next is made of this. `glow` sets how bright lit parts are. */
  of(name: keyof typeof FINISH, glow?: number): this {
    this.finish = glow === undefined ? FINISH[name] : { ...FINISH[name], glow };
    return this;
  }

  /** Parts added inside `build` are placed relative to this spot. */
  at(pos: P3, rot: P3, build: (k: this) => void, scale: P3 = ONE): this {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
    if (this.base) {
      this.stack.push(this.base);
      m.premultiply(this.base);
    }
    const was = this.base;
    this.base = m;
    build(this);
    this.base = was;
    if (was) this.stack.pop();
    return this;
  }

  /** The same thing on both sides of the ship. */
  both(build: (side: 1 | -1) => void): this {
    build(1);
    build(-1);
    return this;
  }

  add(geo: THREE.BufferGeometry, color: number, pos: P3 = NONE, rot: P3 = NONE, scale: P3 = ONE): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const n of Object.keys(g.attributes)) if (n !== "position" && n !== "normal") g.deleteAttribute(n);
    m4.compose(pos4.set(...pos), q4.setFromEuler(e4.set(...rot)), scl4.set(...scale));
    if (this.base) m4.premultiply(this.base);
    g.applyMatrix4(m4);
    if (m4.determinant() < 0) flip(g);
    const c = new THREE.Color(color);
    const n = g.attributes.position!.count;
    const colors = new Float32Array(n * 3);
    const pbr = new Float32Array(n * 3);
    const { rough, metal, glow } = this.finish;
    for (let i = 0; i < n; i++) {
      colors.set([c.r, c.g, c.b], i * 3);
      pbr.set([rough, metal, glow], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setAttribute("pbr", new THREE.BufferAttribute(pbr, 3));
    this.parts.push(g);
    return this;
  }

  /** A box with its edges cut off. `cut` is how much. */
  box(w: number, h: number, d: number, color: number, pos?: P3, rot?: P3, cut = 0.02): this {
    return this.add(chamfered(w, h, d, Math.min(cut, w / 2.5, h / 2.5, d / 2.5)), color, pos, rot);
  }

  cyl(top: number, bottom: number, h: number, color: number, pos?: P3, rot?: P3, seg = 16, open = false): this {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, seg, 1, open), color, pos, rot);
  }

  ball(r: number, color: number, pos?: P3, scale?: P3, seg = 16): this {
    return this.add(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), color, pos, NONE, scale);
  }

  torus(r: number, tube: number, color: number, pos?: P3, rot?: P3, seg = 28, round = 8): this {
    return this.add(new THREE.TorusGeometry(r, tube, round, seg), color, pos, rot);
  }

  /** A round bar between two points. */
  rod(a: P3, b: P3, r: number, color: number, seg = 8, r2 = r): this {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const l = d.length();
    const g = new THREE.CylinderGeometry(r2, r, l, seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l || 1)));
    return this.add(g, color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
  }

  /** A pipe through a run of points. */
  pipe(points: readonly P3[], r: number, color: number, seg = 8): this {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.12);
    return this.add(new THREE.TubeGeometry(curve, points.length * 6, r, seg), color);
  }

  /** Spins a profile of (radius, height) around y. */
  lathe(points: readonly P2[], color: number, pos?: P3, rot?: P3, seg = 28): this {
    return this.add(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg), color, pos, rot);
  }

  /** A flat outline in x and y given depth along z, centred, with its edges cut. */
  slab(points: readonly P2[], depth: number, color: number, pos?: P3, rot?: P3, cut = 0.03): this {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const c = Math.min(cut, depth / 2.2);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, depth - c * 2), bevelEnabled: c > 0, bevelThickness: c, bevelSize: c, bevelOffset: -c, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -(depth - c * 2) / 2);
    return this.add(g, color, pos, rot);
  }

  /**
   * A skin stretched over outlines along z, from the nose back. Every outline has the same number of points, going
   * anticlockwise seen from behind. Faces stay flat, as if cut from plate. `skip` leaves out the sides that start at those points.
   */
  loft(rings: readonly { z: number; pts: readonly P2[] }[], color: number, { fore, aft, skip = [] }: { fore?: boolean; aft?: boolean; skip?: readonly number[] } = { fore: true, aft: true }): this {
    const out: number[] = [];
    const tri = (a: P3, b: P3, c: P3) => out.push(...a, ...b, ...c);
    for (let r = 0; r + 1 < rings.length; r++) {
      const A = rings[r]!;
      const B = rings[r + 1]!;
      const n = A.pts.length;
      for (let i = 0; i < n; i++) {
        if (skip.includes(i)) continue;
        const j = (i + 1) % n;
        const a: P3 = [...A.pts[i]!, A.z];
        const b: P3 = [...A.pts[j]!, A.z];
        const c: P3 = [...B.pts[j]!, B.z];
        const d: P3 = [...B.pts[i]!, B.z];
        tri(a, b, c);
        tri(a, c, d);
      }
    }
    const cap = (ring: { z: number; pts: readonly P2[] }, back: boolean) => {
      const cx = ring.pts.reduce((s, p) => s + p[0], 0) / ring.pts.length;
      const cy = ring.pts.reduce((s, p) => s + p[1], 0) / ring.pts.length;
      ring.pts.forEach((p, i) => {
        const q = ring.pts[(i + 1) % ring.pts.length]!;
        const [a, b]: [P3, P3] = [[...p, ring.z], [...q, ring.z]];
        if (back) tri([cx, cy, ring.z], a, b);
        else tri([cx, cy, ring.z], b, a);
      });
    };
    if (fore) cap(rings[0]!, false);
    if (aft) cap(rings.at(-1)!, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
    g.computeVertexNormals();
    return this.add(g, color);
  }

  /** One flat polygon, going anticlockwise seen from its front. */
  face(points: readonly P3[], color: number): this {
    const out: number[] = [];
    for (let i = 1; i + 1 < points.length; i++) out.push(...points[0]!, ...points[i]!, ...points[i + 1]!);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
    g.computeVertexNormals();
    return this.add(g, color);
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  build(): THREE.BufferGeometry {
    const g = this.parts.length > 0 ? mergeGeometries(this.parts) : new THREE.BufferGeometry();
    for (const p of this.parts) p.dispose();
    this.parts.length = 0;
    return g;
  }
}

/** Turns triangles the right way out again after a mirror. */
function flip(g: THREE.BufferGeometry): void {
  for (const n of ["position", "normal"]) {
    const a = g.attributes[n]!.array as Float32Array;
    for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) [a[i + 3 + k], a[i + 6 + k]] = [a[i + 6 + k]!, a[i + 3 + k]!];
  }
}

/** Six faces, twelve cut edges and eight corners, all flat. */
function chamfered(w: number, h: number, d: number, c: number): THREE.BufferGeometry {
  const [x, y, z] = [w / 2, h / 2, d / 2];
  if (c <= 0.001) return new THREE.BoxGeometry(w, h, d);
  const out: number[] = [];
  const nor: number[] = [];
  const face = (pts: P3[], n: P3) => {
    const l = Math.hypot(...n);
    const [a, b, e] = [pts[0]!, pts[1]!, pts[2]!];
    const cx = (b[1] - a[1]) * (e[2] - a[2]) - (b[2] - a[2]) * (e[1] - a[1]);
    const cy = (b[2] - a[2]) * (e[0] - a[0]) - (b[0] - a[0]) * (e[2] - a[2]);
    const cz = (b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0]);
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) pts.reverse();
    for (let i = 1; i + 1 < pts.length; i++) for (const p of [pts[0]!, pts[i]!, pts[i + 1]!]) {
      out.push(...p);
      nor.push(n[0] / l, n[1] / l, n[2] / l);
    }
  };
  const [X, Y, Z] = [x - c, y - c, z - c];
  for (const s of [1, -1]) {
    face([[s * x, -Y, -Z], [s * x, Y, -Z], [s * x, Y, Z], [s * x, -Y, Z]], [s, 0, 0]);
    face([[-X, s * y, -Z], [X, s * y, -Z], [X, s * y, Z], [-X, s * y, Z]], [0, s, 0]);
    face([[-X, -Y, s * z], [X, -Y, s * z], [X, Y, s * z], [-X, Y, s * z]], [0, 0, s]);
    for (const t of [1, -1]) {
      face([[s * x, t * Y, -Z], [s * X, t * y, -Z], [s * X, t * y, Z], [s * x, t * Y, Z]], [s, t, 0]);
      face([[s * x, -Y, t * Z], [s * X, -Y, t * z], [s * X, Y, t * z], [s * x, Y, t * Z]], [s, 0, t]);
      face([[-X, s * y, t * Z], [-X, s * Y, t * z], [X, s * Y, t * z], [X, s * y, t * Z]], [0, s, t]);
      for (const r of [1, -1]) face([[s * x, t * Y, r * Z], [s * X, t * y, r * Z], [s * X, t * Y, r * z]], [s, t, r]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** An outline with its corners cut, for `loft`. Anticlockwise seen from behind (+z towards you). */
export function octagon(x0: number, x1: number, y0: number, y1: number, cut: number, low = cut): P2[] {
  return [[x1 - low, y0], [x1, y0 + low], [x1, y1 - cut], [x1 - cut, y1], [x0 + cut, y1], [x0, y1 - cut], [x0, y0 + low], [x0 + low, y0]];
}
