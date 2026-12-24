import { SeededRng } from "@demos/core";
import * as THREE from "three";
import type { ScatterDef, ScatterKind } from "../../../content/biomes/index.ts";
import { Kit } from "../../kit.ts";
import { crystal, dim, grounded, lump, mix } from "../forms.ts";

/** Builds one growth, standing at the origin, a few metres tall at scale 1. `lite` asks for the one seen from afar. */
type Grow = (k: Kit, d: ScatterDef, rng: SeededRng, lite: boolean) => { height: number; low?: number };

const TAU = Math.PI * 2;

const GROW: Readonly<Record<ScatterKind, Grow>> = {
  rock: (k, d, rng) => {
    k.of("stone").add(lump(0.9, { seed: rng.int(0, 9999), detail: 3, rough: 0.34, scale: [1.2, 0.72, 1] }), d.color, [0, 0.18, 0]);
    for (let i = 0; i < 2; i++) k.add(lump(rng.range(0.16, 0.34), { seed: rng.int(0, 9999), detail: 1, rough: 0.3 }), dim(d.color, 0.85), [rng.range(-1.6, 1.6), 0.03, rng.range(-1.6, 1.6)]);
    return { height: 0.8 };
  },
  column: (k, d, rng) => {
    // Basalt: packed six-sided posts, broken off at different heights.
    k.of("stone");
    for (let i = 0; i < 19; i++) {
      const ring = i === 0 ? 0 : i < 7 ? 1 : 2;
      const a = ring === 1 ? ((i - 1) / 6) * TAU : ((i - 7) / 12) * TAU;
      const r = ring * 0.72;
      const h = (8.4 - ring * 2.3) * rng.range(0.6, 1.12);
      k.cyl(0.39, 0.42, h + 1, dim(d.color, rng.range(0.8, 1.2)), [Math.cos(a) * r, h / 2 - 0.5, Math.sin(a) * r], [rng.range(-0.02, 0.02), rng.next() * 0.2, rng.range(-0.02, 0.02)], 6);
    }
    return { height: 5, low: 0.4 };
  },
  shard: (k, d, rng) => {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.range(-0.3, 0.3);
      const lean = i === 0 ? 0.08 : rng.range(0.25, 0.75);
      const h = i === 0 ? 6.5 : rng.range(1.8, 4.4);
      k.of("crystal", i % 3 === 0 ? 0.14 : 0.03);
      crystal(k, [Math.cos(a) * 0.3, -0.4, Math.sin(a) * 0.3], [Math.cos(a) * lean, rng.next() * 3, -Math.sin(a) * lean], i === 0 ? 0.62 : rng.range(0.2, 0.42), h, 6, mix(d.color, d.glow ?? d.color, rng.range(0, 0.5)));
    }
    k.of("stone").add(lump(1, { seed: rng.int(0, 999), detail: 2, rough: 0.3, scale: [1.3, 0.42, 1.2] }), dim(d.color, 0.5));
    return { height: 2.2, low: 0.35 };
  },
  canopy: (k, d, rng, lite) => {
    // A trunk of twisted cords holding up stacked caps that light their own undersides.
    const H = rng.range(17, 21);
    const bark = 0x3a3230;
    k.of("stone");
    for (let i = 0; i < (lite ? 3 : 6); i++) {
      const a = (i / (lite ? 3 : 6)) * TAU;
      const at = (r: number, y: number, t: number): [number, number, number] => [Math.cos(a + t) * r, y, Math.sin(a + t) * r];
      k.pipe([at(2.6, -0.8, 0), at(1.1, 0.9, 0.2), at(0.42, 4, 0.7), at(0.34, H * 0.62, 1.5), at(1.6, H * 0.9, 2)], lite ? 0.42 : i % 2 ? 0.3 : 0.24, i % 2 ? bark : 0x443a35, lite ? 3 : 5);
    }
    const cap = (x: number, y: number, z: number, r: number) => {
      k.of("cloth").lathe([[r, -0.14 * r], [r * 0.97, 0], [r * 0.72, r * 0.2], [r * 0.34, r * 0.32], [0, r * 0.36]], d.color, [x, y, z], undefined, lite ? 9 : 16);
      k.of("cloth").lathe([[0, r * 0.12], [r * 0.4, r * 0.06], [r * 0.8, -r * 0.06], [r, -r * 0.14]], mix(d.color, 0x101810, 0.4), [x, y, z], undefined, lite ? 9 : 16);
      k.of("lit", 1.1);
      for (let i = 0; i < (lite ? 5 : 9); i++) {
        const a = (i / (lite ? 5 : 9)) * TAU + x;
        k.rod([x + Math.cos(a) * r * 0.25, y + r * 0.02, z + Math.sin(a) * r * 0.25], [x + Math.cos(a) * r * 0.86, y - r * 0.12, z + Math.sin(a) * r * 0.86], lite ? 0.06 : 0.035, d.glow!, 3);
      }
      // Threads hang from the rim.
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + y;
        const l = rng.range(1.2, 4.2);
        if (lite) continue;
        k.of("cloth").rod([x + Math.cos(a) * r * 0.9, y - r * 0.12, z + Math.sin(a) * r * 0.9], [x + Math.cos(a) * r * 0.9, y - r * 0.12 - l, z + Math.sin(a) * r * 0.9], 0.03, dim(d.color, 0.7), 3).of("lit", 1.8).ball(0.075, d.glow!, [x + Math.cos(a) * r * 0.9, y - r * 0.12 - l, z + Math.sin(a) * r * 0.9], undefined, 5);
      }
    };
    cap(0, H * 0.9, 0, 6.4);
    cap(2.1, H * 0.68, 1.1, 3.4);
    cap(-1.8, H * 0.56, -1.3, 2.7);
    return { height: 6, low: 0.35 };
  },
  fern: (k, d, rng) => {
    k.of("cloth");
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + rng.range(-0.2, 0.2);
      const l = rng.range(0.8, 1.35);
      k.at([0, 0, 0], [0, a, 0], () => {
        // A frond is a folded strip that arches and droops.
        const c = mix(d.color, 0x7f9a4a, rng.next() * 0.3);
        let [x0, y0, w0] = [0.04, 0.02, 0.05];
        for (let s = 1; s <= 5; s++) {
          const t = s / 5;
          const [x1, y1] = [l * t, 0.85 * Math.sin(t * 2.3) * l * 0.72];
          const w1 = 0.24 * Math.sin(Math.min(1, t + 0.12) * Math.PI * 0.93) + 0.012;
          for (const side of [1, -1]) for (const up of [true, false]) {
            const q: [number, number, number][] = [[x0, y0, 0], [x1, y1, 0], [x1, y1 + w1 * 0.4, side * w1], [x0, y0 + w0 * 0.4, side * w0]];
            k.face((side > 0) === up ? q.reverse() : q, up ? c : dim(c, 0.6));
          }
          [x0, y0, w0] = [x1, y1, w1];
        }
      });
    }
    return { height: 0.7, low: 0.3 };
  },
  spore: (k, d, rng) => {
    for (let i = 0; i < 4; i++) {
      const [x, z] = i === 0 ? [0, 0] : [rng.range(-0.9, 0.9), rng.range(-0.9, 0.9)];
      const h = i === 0 ? 2.9 : rng.range(0.7, 1.7);
      const r = h * 0.15;
      k.of("cloth").pipe([[x, -0.1, z], [x + rng.range(-0.12, 0.12), h * 0.5, z + rng.range(-0.12, 0.12)], [x * 1.1, h, z * 1.1]], h * 0.028, dim(d.color, 0.8), 6);
      k.of("cloth").ball(r, d.color, [x * 1.1, h, z * 1.1], [1, 1.25, 1], 12);
      k.of("lit", 1.7);
      for (let j = 0; j < 11; j++) {
        const y = 1 - (j / 10) * 1.7;
        const a = j * 2.4;
        const q = Math.sqrt(Math.max(0, 1 - y * y));
        k.ball(r * 0.17, d.glow!, [x * 1.1 + Math.cos(a) * q * r, h + y * r * 1.25, z * 1.1 + Math.sin(a) * q * r], undefined, 5);
      }
    }
    return { height: 1.2, low: 0.4 };
  },
  spike: (k, d, rng) => {
    k.of("crystal", 0.03);
    for (let i = 0; i < 5; i++) {
      const a = rng.next() * TAU;
      const r = i === 0 ? 0 : rng.range(0.4, 0.8);
      const h = i === 0 ? 4.2 : rng.range(1, 2.4);
      // Blown over by the wind, all the same way.
      k.cyl(0.02, i === 0 ? 0.42 : 0.24, h, mix(d.color, 0xffffff, rng.next() * 0.3), [Math.cos(a) * r + h * 0.09, h / 2 - 0.2, Math.sin(a) * r], [0, 0, -0.18], 7);
    }
    return { height: 1.5, low: 0.55 };
  },
  tower: (k, d, rng) => {
    // The frame of a building with some of its floors, and some of its walls.
    const [w, floors] = [5.2, rng.int(6, 9)];
    const f = 3.6;
    const rust = 0x6b4630;
    for (const x of [-1, 0, 1]) for (const z of [-1, 1]) {
      const up = floors * f * rng.range(0.62, 1.04);
      k.of("stone").box(0.62, up + 3, 0.62, dim(d.color, rng.range(0.7, 1)), [x * w, up / 2 - 1.5, z * w * 0.8], undefined, 0.05);
      k.of("metal").rod([x * w, up, z * w * 0.8], [x * w + rng.range(-0.8, 0.8), up + rng.range(0.6, 2), z * w * 0.8 + 0.3], 0.05, rust, 4);
    }
    for (let i = 1; i <= floors; i++) {
      const lost = i / floors;
      if (rng.chance(lost * 0.4)) continue;
      const tilt = rng.chance(0.25) ? rng.range(-0.18, 0.18) : 0;
      const half = rng.chance(lost * 0.7);
      k.of("stone").box(half ? w * 1.2 : w * 2.3, 0.34, w * 1.9, dim(d.color, rng.range(0.75, 1.05)), [half ? -w * 0.52 : 0, i * f, 0], [0, 0, tilt], 0.04);
      k.of("dark");
      for (let j = 0; j < 6; j++) {
        if (rng.chance(0.25 + lost * 0.6)) continue;
        const s = j % 2 ? 1 : -1;
        k.of("stone").box(w * 0.7, f * rng.range(0.4, 0.92), 0.2, dim(d.color, rng.range(0.6, 0.9)), [(Math.floor(j / 2) - 1) * w * 0.76, i * f - f * 0.5, s * w * 0.88], undefined, 0.03);
      }
    }
    for (let i = 0; i < 7; i++) k.of("stone").box(rng.range(1, 3), rng.range(0.3, 1), rng.range(1, 3), dim(d.color, rng.range(0.6, 0.9)), [rng.range(-7.5, 7.5), 0.2, rng.range(-6, 6)], [rng.range(-0.4, 0.4), rng.next() * 3, rng.range(-0.4, 0.4)], 0.06);
    return { height: 9, low: 0.5 };
  },
  rebar: (k, d, rng) => {
    k.of("stone").box(1.9, 0.6, 1.3, d.color, [0, 0.1, 0], [0.12, 0, 0.2], 0.08).box(0.5, 1.5, 0.5, dim(d.color, 0.85), [0.2, 0.7, 0.1], [0.1, 0, -0.14], 0.05);
    k.of("metal");
    for (let i = 0; i < 9; i++) {
      const [x, z] = [rng.range(-0.7, 0.7), rng.range(-0.4, 0.4)];
      k.pipe([[x, 0.2, z], [x + rng.range(-0.2, 0.2), rng.range(0.9, 1.5), z], [x + rng.range(-1, 1), rng.range(1.4, 2.6), z + rng.range(-0.8, 0.8)]], 0.022, 0x744a30, 4);
    }
    return { height: 0.9 };
  },
  spire: (k, d, rng) => {
    // Layered stone, undercut by the wind, with ore in its seams.
    k.of("stone");
    let y = -1;
    let [ox, oz] = [0, 0];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const h = rng.range(1.3, 2.4);
      const r = (2.1 - t * 1.5) * rng.range(0.75, 1.15);
      ox += rng.range(-0.22, 0.3);
      oz += rng.range(-0.2, 0.2);
      k.add(lump(1, { seed: rng.int(0, 9999), detail: 2, rough: 0.2, scale: [r, h * 0.66, r * 0.92] }), dim(d.color, i % 2 ? 0.82 : 1.1), [ox, y + h / 2, oz]);
      if (d.glow && i % 3 === 1) k.of("lit", 0.7).torus(r * 0.86, 0.05, d.glow, [ox, y + h * 0.98, oz], [Math.PI / 2, 0, 0], 12, 4).of("stone");
      y += h * 0.92;
    }
    return { height: 6, low: 0.45 };
  },
  dune: (k, d) => {
    k.of("cloth").add(new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI / 2), d.color, [0, -0.25, 0], undefined, [5.4, 1.15, 3]);
    return { height: 0.4, low: 0.8 };
  },
  slab: (k, d, rng) => {
    k.of("stone");
    for (let i = 0; i < 4; i++) {
      const [w, l] = [rng.range(0.9, 2.2), rng.range(1, 2.4)];
      k.slab([[-w * 0.5, -l * 0.4], [w * 0.4, -l * 0.5], [w * 0.55, l * 0.3], [-0.1 * w, l * 0.5], [-w * 0.6, l * 0.2]], rng.range(0.16, 0.36), dim(d.color, rng.range(0.8, 1.15)), [rng.range(-1.1, 1.1), rng.range(0, 0.45), rng.range(-1.1, 1.1)], [-Math.PI / 2 + rng.range(-0.6, 0.6), rng.range(-0.5, 0.5), rng.next() * 3], 0.05);
    }
    if (d.glow) k.of("lit", 0.8).cyl(1.3, 1.5, 0.02, dim(d.glow, 0.5), [0, 0.05, 0], undefined, 9);
    return { height: 0.8, low: 0.4 };
  },
};

/** Growths with so many parts that the far ones need a lighter build. */
export const HAS_LITE: ReadonlySet<ScatterKind> = new Set(["canopy"]);

/** A few versions of one growth, so a field of them does not repeat. The lite ones match them in order and outline. */
export function growthShapes(d: ScatterDef, seed: number, lite = false): THREE.BufferGeometry[] {
  const rng = new SeededRng(seed).fork(d.kind);
  return Array.from({ length: d.kind === "dune" ? 1 : 3 }, () => {
    const k = new Kit();
    const { height, low } = GROW[d.kind](k, d, rng, lite);
    return grounded(k.build(), height, low);
  });
}
