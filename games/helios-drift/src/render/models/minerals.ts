import { SeededRng } from "@demos/core";
import * as THREE from "three";
import { COMMODITIES, type CommodityId } from "../../content/commodities.ts";
import { ROCK_SHAPES } from "../../world/asteroids.ts";
import { Kit } from "../kit.ts";
import { crystal, dim, grounded, lump, mix } from "./forms.ts";

/** Asteroids of radius 1. */
export function asteroidShapes(color: number, detail: number): THREE.BufferGeometry[] {
  return Array.from({ length: ROCK_SHAPES }, (_, i) => {
    const s = [1, 0.8, 0.62, 0.9, 0.7][i]!;
    const k = new Kit();
    const base = dim(color, 0.84 + (i % 3) * 0.16);
    k.of("stone").add(lump(1 / 1.1, { seed: 100 + i * 17, detail, rough: 0.44, scale: [1.15, s, 0.7 + ((i * 7) % 4) * 0.1], craters: 10 + i * 2, smooth: true }), base);
    if (detail >= 10) {
      // Embedded dark regolith boulders add silhouette crags on close-LOD asteroids without extra draw calls.
      const rng = new SeededRng(300 + i * 29);
      for (let j = 0; j < 4; j++) {
        const a = rng.range(0, Math.PI * 2);
        const b = rng.range(-0.7, 0.7);
        const rad = 0.62;
        k.add(lump(rng.range(0.16, 0.28), { seed: rng.int(1, 9999), detail: 2, rough: 0.38, scale: [1.2, 0.7, 0.9] }), dim(base, 0.74), [Math.cos(a) * Math.cos(b) * rad, Math.sin(b) * rad * s, Math.sin(a) * Math.cos(b) * rad]);
      }
    }
    return k.build();
  });
}

/** The ore that shows on an asteroid of radius 1: a seam of crystals on one side. */
export function asteroidOre(item: CommodityId): THREE.BufferGeometry {
  const c = COMMODITIES[item];
  const rng = new SeededRng(5).fork(item);
  const k = new Kit();
  const v = new THREE.Vector3();
  for (let i = 0; i < 22; i++) {
    v.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v));
    k.of("crystal", rng.range(0.25, 0.9));
    const r = rng.range(0.03, 0.075);
    crystal(k, [v.x * 0.72, v.y * 0.6, v.z * 0.62], [e.x, e.y, e.z], r, rng.range(0.2, 0.36), 5, c.color);
  }
  return k.build();
}

/** A deposit breaking the ground, about a metre across. */
export function oreShape(item: CommodityId): THREE.BufferGeometry {
  const c = COMMODITIES[item];
  const rng = new SeededRng(11).fork(item);
  const k = new Kit();
  k.of("stone");
  for (let i = 0; i < 4; i++) k.add(lump(rng.range(0.3, 0.55), { seed: rng.int(0, 999), detail: 2, rough: 0.35, scale: [1.2, 0.7, 1] }), mix(0x4a443d, c.color, 0.12), [rng.range(-0.35, 0.35), 0.02, rng.range(-0.35, 0.35)]);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const lean = rng.range(0.15, 0.8);
    k.of("crystal", rng.range(0.15, 0.7));
    crystal(k, [Math.cos(a) * 0.24, 0.12, Math.sin(a) * 0.24], [Math.sin(a) * lean, 0, -Math.cos(a) * lean], rng.range(0.06, 0.15), rng.range(0.45, 1.1), 5, c.color);
  }
  return grounded(k.build(), 0.5, 0.5);
}

/** A mineral spire that hangs in the air: rock below, crystal above, about two metres tall. */
export function spireShape(item: CommodityId): THREE.BufferGeometry {
  const c = COMMODITIES[item];
  const k = new Kit();
  k.of("stone").add(lump(0.6, { seed: 31, detail: 3, rough: 0.32, scale: [0.8, 1.5, 0.75] }), 0x5b5044, [0, -0.35, 0]).cyl(0.34, 0.02, 1.1, 0x4c4238, [0.05, -1.2, 0], undefined, 7);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4;
    const lean = 0.1 + (i % 4) * 0.2;
    k.of("crystal", 0.3 + (i % 3) * 0.3);
    crystal(k, [Math.cos(a) * 0.22, 0.2, Math.sin(a) * 0.22], [Math.sin(a) * lean, 0, -Math.cos(a) * lean], 0.07 + (i % 3) * 0.04, 0.7 + ((i * 3) % 5) * 0.14, 6, c.color);
  }
  return k.build();
}
