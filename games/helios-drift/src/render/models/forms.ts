import { Noise2D, SeededRng } from "@demos/core";
import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Kit, P3 } from "../kit.ts";

const v = new THREE.Vector3();

interface Lump {
  seed: number;
  /** Subdivisions. */
  detail: number;
  /** Share of the radius the surface moves in and out. */
  rough: number;
  scale?: P3;
  /** Craters pressed into it. */
  craters?: number;
  smooth?: boolean;
}

/** A ball beaten into a rock. */
export function lump(r: number, o: Lump): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1, o.detail);
  raw.deleteAttribute("uv");
  raw.deleteAttribute("normal");
  const g = o.smooth ? mergeVertices(raw, 1e-4) : raw;
  if (g !== raw) raw.dispose();
  const noise = new Noise2D(o.seed);
  const rng = new SeededRng(o.seed);
  const cuts = Array.from({ length: 7 }, () => new THREE.Vector4(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1), 0)).map((c) => {
    const l = Math.hypot(c.x, c.y, c.z) || 1;
    return new THREE.Vector4(c.x / l, c.y / l, c.z / l, rng.range(0.62, 0.92));
  });
  const pits = Array.from({ length: o.craters ?? 0 }, () => ({ d: new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(), r: 0.12 + rng.next() ** 2 * 0.38 }));
  const pos = g.attributes.position!;
  const field = (x: number, y: number, z: number, k: number) => noise.get(x * k + 7, y * k + z * k * 0.7) * 0.6 + noise.get(z * k - 3, x * k - y * k * 0.6) * 0.4;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const { x, y, z } = v;
    const f1 = field(x, y, z, 1.35);
    const f2 = field(x, y, z, 3.2);
    const f3 = field(x, y, z, 7.6);
    // Blend ridged crests with broad fractures so asteroids and boulders read like real broken rock.
    const ridge = (0.5 - Math.abs(f2)) * 0.65;
    let h = 1 + o.rough * (f1 * 1.02 + f2 * 0.42 + ridge * 0.35 + f3 * 0.24);
    // Flat cleavage planes, where a slab has sheared away.
    for (const c of cuts) {
      const d = (x * c.x + y * c.y + z * c.z) * h;
      if (d > c.w) h *= 1 - (1 - c.w / d) * 0.88;
    }
    for (const p of pits) {
      const a = Math.acos(Math.min(1, v.dot(p.d))) / p.r;
      if (a < 1.55) {
        const bowl = a < 1 ? -0.46 * (1 - a * a) ** 1.15 + 0.13 * a * a * a : 0.13 * (1 - (a - 1) / 0.55) ** 1.4;
        h += p.r * bowl;
      }
    }
    pos.setXYZ(i, x * h * r, y * h * r, z * h * r);
  }
  if (o.scale) g.scale(...o.scale);
  g.computeVertexNormals();
  return g;
}

/** Darkens a finished shape towards the ground, where less sky reaches it. */
export function grounded(g: THREE.BufferGeometry, height: number, low = 0.45): THREE.BufferGeometry {
  const p = g.attributes.position!;
  const c = g.attributes.color!;
  for (let i = 0; i < p.count; i++) {
    const k = low + (1 - low) * Math.min(1, Math.max(0, p.getY(i) / height));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

/** A crystal: a leaning prism with a point. */
export function crystal(k: Kit, pos: P3, rot: P3, r: number, h: number, sides: number, color: number): void {
  k.at(pos, rot, () => k.cyl(r * 0.78, r, h * 0.76, color, [0, h * 0.38, 0], undefined, sides).cyl(0.001, r * 0.78, h * 0.24, color, [0, h * 0.88, 0], undefined, sides));
}

export const mix = (a: number, b: number, t: number): number => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
export const dim = (c: number, k: number): number => new THREE.Color(c).multiplyScalar(k).getHex();
