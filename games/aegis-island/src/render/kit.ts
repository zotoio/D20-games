import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

type V3 = readonly [number, number, number];

/** Collects coloured primitives and merges them into one geometry, so each rigid part is one draw call. */
export class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: number, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    const c = new THREE.Color(color);
    const n = g.attributes.position!.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }

  /** Bevelled box. */
  box(w: number, h: number, d: number, color: number, pos?: V3, rot?: V3, bevel = 0.02): this {
    const r = Math.min(bevel, w / 2.2, h / 2.2, d / 2.2);
    return this.add(new RoundedBoxGeometry(w, h, d, 1, r), color, pos, rot);
  }

  cyl(rTop: number, rBottom: number, h: number, color: number, pos?: V3, rot?: V3, seg = 14): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, seg), color, pos, rot);
  }

  ball(r: number, color: number, pos?: V3, scale?: V3, seg = 14): this {
    return this.add(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), color, pos, [0, 0, 0], scale);
  }

  capsule(r: number, len: number, color: number, pos?: V3, rot?: V3, seg = 14): this {
    return this.add(new THREE.CapsuleGeometry(r, len, 6, seg), color, pos, rot);
  }

  torus(r: number, tube: number, color: number, pos?: V3, rot?: V3, seg = 24): this {
    return this.add(new THREE.TorusGeometry(r, tube, 8, seg), color, pos, rot);
  }

  /** Extrudes a side profile (x, y) along z with a bevel, centred on z. Used for guns and hulls. */
  profile(points: readonly (readonly [number, number])[], depth: number, color: number, pos: V3 = [0, 0, 0], rot?: V3, bevel = 0.012): this {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, depth - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1 });
    g.translate(0, 0, -(depth - bevel * 2) / 2);
    return this.add(g, color, pos, rot);
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    this.parts.length = 0;
    return g;
  }
}
