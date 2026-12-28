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
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.range(-0.28, 0.28);
      const lean = i === 0 ? 0.06 : i < 5 ? rng.range(0.22, 0.56) : rng.range(0.55, 0.95);
      const h = i === 0 ? 6.8 : i < 5 ? rng.range(2.2, 4.7) : rng.range(0.9, 2.0);
      const dist = i === 0 ? 0.12 : i < 5 ? 0.42 : 0.78;
      k.of("crystal", i === 0 ? 0.22 : i % 3 === 0 ? 0.16 : 0.04);
      crystal(k, [Math.cos(a) * dist, -0.45, Math.sin(a) * dist], [Math.cos(a) * lean, rng.next() * 3, -Math.sin(a) * lean], i === 0 ? 0.66 : i < 5 ? rng.range(0.22, 0.44) : rng.range(0.14, 0.26), h, 6, mix(d.color, d.glow ?? d.color, rng.range(0.05, 0.55)));
    }
    k.of("stone").add(lump(1.12, { seed: rng.int(0, 999), detail: 2, rough: 0.34, scale: [1.35, 0.45, 1.25] }), dim(d.color, 0.52));
    return { height: 2.2, low: 0.35 };
  },
  canopy: (k, d, rng, lite) => {
    // A trunk of twisted cords and buttress roots holding up layered caps that light their own undersides.
    const H = rng.range(17, 21);
    const bark = 0x352d2a;
    k.of("stone");
    for (let i = 0; i < (lite ? 3 : 6); i++) {
      const a = (i / (lite ? 3 : 6)) * TAU;
      const at = (r: number, y: number, t: number): [number, number, number] => [Math.cos(a + t) * r, y, Math.sin(a + t) * r];
      k.pipe([at(2.8, -0.9, 0), at(1.2, 1.0, 0.22), at(0.45, 4.2, 0.72), at(0.36, H * 0.62, 1.5), at(1.65, H * 0.9, 2)], lite ? 0.42 : i % 2 ? 0.32 : 0.25, i % 2 ? bark : 0x413631, lite ? 3 : 5);
    }
    const cap = (x: number, y: number, z: number, r: number) => {
      k.of("cloth").lathe([[r, -0.15 * r], [r * 0.96, 0.02 * r], [r * 0.76, r * 0.22], [r * 0.42, r * 0.36], [0, r * 0.42]], d.color, [x, y, z], undefined, lite ? 9 : 18);
      k.of("cloth").lathe([[0, r * 0.14], [r * 0.42, r * 0.07], [r * 0.82, -r * 0.06], [r, -r * 0.15]], mix(d.color, 0x0d1b16, 0.48), [x, y, z], undefined, lite ? 9 : 18);
      k.of("lit", 1.25);
      for (let i = 0; i < (lite ? 5 : 10); i++) {
        const a = (i / (lite ? 5 : 10)) * TAU + x;
        k.rod([x + Math.cos(a) * r * 0.22, y + r * 0.03, z + Math.sin(a) * r * 0.22], [x + Math.cos(a) * r * 0.88, y - r * 0.13, z + Math.sin(a) * r * 0.88], lite ? 0.06 : 0.038, d.glow!, 3);
      }
      // Bioluminescent threads hang from the rim.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + y;
        const l = rng.range(1.4, 4.6);
        if (lite) continue;
        k.of("cloth").rod([x + Math.cos(a) * r * 0.9, y - r * 0.12, z + Math.sin(a) * r * 0.9], [x + Math.cos(a) * r * 0.9, y - r * 0.12 - l, z + Math.sin(a) * r * 0.9], 0.03, dim(d.color, 0.65), 3).of("lit", 1.9).ball(0.09, d.glow!, [x + Math.cos(a) * r * 0.9, y - r * 0.12 - l, z + Math.sin(a) * r * 0.9], undefined, 5);
      }
    };
    cap(0, H * 0.9, 0, 6.5);
    cap(2.2, H * 0.68, 1.1, 3.6);
    cap(-1.9, H * 0.56, -1.3, 2.9);
    return { height: 6, low: 0.35 };
  },
  fern: (k, d, rng, lite) => {
    k.of("cloth");
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + rng.range(-0.2, 0.2);
      const l = rng.range(0.8, 1.35);
      k.at([0, 0, 0], [0, a, 0], () => {
        // A frond is a folded strip that arches and droops.
        const c = mix(d.color, 0x7f9a4a, rng.next() * 0.3);
        let [x0, y0, w0] = [0.04, 0.02, 0.05];
        const joints = lite ? 2 : 5;
        for (let s = 1; s <= joints; s++) {
          const t = s / joints;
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
  spore: (k, d, rng, lite) => {
    for (let i = 0; i < 4; i++) {
      const [x, z] = i === 0 ? [0, 0] : [rng.range(-0.9, 0.9), rng.range(-0.9, 0.9)];
      const h = i === 0 ? 2.9 : rng.range(0.7, 1.7);
      const r = h * 0.15;
      k.of("cloth").pipe([[x, -0.1, z], [x + rng.range(-0.12, 0.12), h * 0.5, z + rng.range(-0.12, 0.12)], [x * 1.1, h, z * 1.1]], h * 0.028, dim(d.color, 0.8), lite ? 3 : 6);
      k.of("cloth").ball(r, d.color, [x * 1.1, h, z * 1.1], [1, 1.25, 1], lite ? 7 : 12);
      k.of("lit", 1.7);
      for (let j = 0; j < 11; j++) {
        const y = 1 - (j / 10) * 1.7;
        const a = j * 2.4;
        const q = Math.sqrt(Math.max(0, 1 - y * y));
        k.ball(r * 0.17, d.glow!, [x * 1.1 + Math.cos(a) * q * r, h + y * r * 1.25, z * 1.1 + Math.sin(a) * q * r], undefined, lite ? 3 : 5);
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
    // Solid brutalist ruined concrete megastructure with shear core, corner piers, and rubble skirts (no thin aliased scraps).
    const [w, floors] = [5.4, rng.int(5, 8)];
    const f = 3.8;
    const rust = 0x62422d;
    const coreH = floors * f * rng.range(0.68, 0.96);
    // Heavy L-shaped elevator/structural shear core gives unmistakable silhouette at any distance.
    k.of("stone")
      .box(w * 0.9, coreH + 2.5, w * 0.9, dim(d.color, 0.82), [-w * 0.45, coreH / 2 - 1.25, -w * 0.3], undefined, 0.14)
      .box(w * 1.45, coreH * 0.62 + 2.5, w * 0.52, dim(d.color, 0.9), [w * 0.15, (coreH * 0.62) / 2 - 1.25, -w * 0.58], undefined, 0.12);
    // Thick chamfered corner concrete piers and heavy floor slabs.
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const up = floors * f * rng.range(0.58, 1.02);
      k.of("stone").box(1.18, up + 3, 1.18, dim(d.color, rng.range(0.76, 1.02)), [x * w, up / 2 - 1.5, z * w * 0.78], undefined, 0.12);
      k.of("metal").rod([x * w, up, z * w * 0.78], [x * w + rng.range(-0.4, 0.4), up + rng.range(0.8, 1.9), z * w * 0.78], 0.11, rust, 5);
    }
    for (let i = 1; i <= floors; i++) {
      const lost = i / floors;
      if (rng.chance(lost * 0.38)) continue;
      const tilt = rng.chance(0.22) ? rng.range(-0.12, 0.12) : 0;
      const half = rng.chance(lost * 0.65);
      k.of("stone").box(half ? w * 1.25 : w * 2.24, 0.58, w * 1.78, dim(d.color, rng.range(0.78, 1.04)), [half ? -w * 0.48 : 0, i * f, 0], [0, 0, tilt], 0.08);
      // Recessed dark window bays and solid parapet wall segments.
      for (const s of [-1, 1]) {
        if (rng.chance(0.22 + lost * 0.55)) continue;
        k.of("stone").box(w * 1.35, f * 0.46, 0.42, dim(d.color, 0.74), [rng.range(-w * 0.3, w * 0.3), i * f - f * 0.74, s * w * 0.84], undefined, 0.06);
        k.of("dark").box(w * 1.05, f * 0.36, 0.22, 0x24231e, [0, i * f - f * 0.34, s * w * 0.72], undefined, 0.02);
      }
    }
    // Grounded concrete rubble skirt around the footing.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rng.range(-0.2, 0.2);
      const dist = rng.range(3.5, 7.6);
      k.of("stone").box(rng.range(1.6, 3.4), rng.range(0.55, 1.35), rng.range(1.5, 3.0), dim(d.color, rng.range(0.65, 0.92)), [Math.cos(a) * dist, 0.3, Math.sin(a) * dist], [rng.range(-0.28, 0.28), rng.next() * 3, rng.range(-0.28, 0.28)], 0.1);
    }
    return { height: 9, low: 0.48 };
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
    // Wind-carved stratified sandstone hoodoo mesa with crisp stepped ledges & embedded fulgurite crystal seams.
    const H = rng.range(11.5, 16.5);
    const pts: [number, number][] = [[2.85, -1.2], [2.55, 0.4]];
    const bands = 10;
    for (let i = 1; i <= bands; i++) {
      const t = i / bands;
      const y = t * H;
      const undercut = i % 2 === 1 ? 0.72 : 1.14;
      const r = Math.max(0.45, (2.35 - t * 1.55) * undercut * rng.range(0.88, 1.12));
      pts.push([r, y - 0.16], [r * (i % 2 === 1 ? 1.08 : 0.94), y + 0.14]);
    }
    pts.push([0.92, H + 0.5], [0.0, H + 0.95]);
    k.of("stone").lathe(pts, d.color, [0, 0, 0], [rng.range(-0.04, 0.04), rng.next() * TAU, rng.range(-0.04, 0.04)], 7);
    // Asymmetric wind-scoured horizontal sandstone strata slabs breaking rotational symmetry.
    for (let i = 0; i < 4; i++) {
      const y = H * (0.22 + i * 0.20);
      const a = rng.next() * TAU;
      const w = Math.max(1.1, (2.6 - (y / H) * 1.4) * rng.range(0.85, 1.25));
      k.of("stone").box(w, rng.range(0.42, 0.85), w * rng.range(0.6, 0.95), dim(d.color, i % 2 ? 0.86 : 1.08), [Math.cos(a) * 0.35, y, Math.sin(a) * 0.35], [rng.range(-0.06, 0.06), a, rng.range(-0.06, 0.06)], 0.14);
    }
    // Flanking buttress talus slabs at the footing.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + rng.range(-0.3, 0.3);
      k.of("stone").cyl(rng.range(0.55, 0.95), rng.range(1.15, 1.65), rng.range(1.8, 3.6), dim(d.color, 0.78), [Math.cos(a) * 1.55, 0.7, Math.sin(a) * 1.55], [Math.sin(a) * 0.16, a, -Math.cos(a) * 0.16], 7);
    }
    if (d.glow) {
      k.of("crystal", 0.55);
      for (let i = 0; i < 3; i++) {
        const y = H * (0.28 + i * 0.24);
        const r = Math.max(0.65, 2.05 - (y / H) * 1.25);
        for (let j = 0; j < 3; j++) {
          const a = (j / 3) * TAU + i * 1.4;
          crystal(k, [Math.cos(a) * r * 0.76, y, Math.sin(a) * r * 0.76], [Math.cos(a) * 0.52, a, -Math.sin(a) * 0.52], 0.085, rng.range(0.55, 1.1), 5, d.glow);
        }
      }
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

/** Soft edible cues on a finished growth so ripe instances read from a distance without changing the silhouette. */
function ripeMarks(k: Kit, d: ScatterDef, height: number, rng: SeededRng): void {
  const glow = d.glow ?? mix(d.color, 0xb8e070, 0.55);
  k.of("lit", 2.4);
  const tips = d.kind === "fern" ? 5 : d.kind === "spore" ? 3 : 4;
  for (let i = 0; i < tips; i++) {
    const a = (i / tips) * TAU + rng.range(-0.15, 0.15);
    const r = d.kind === "rock" || d.kind === "slab" ? rng.range(0.35, 0.85) : rng.range(0.2, 0.55);
    const y = height * rng.range(0.35, 0.95);
    k.ball(d.kind === "fern" ? 0.055 : 0.07, glow, [Math.cos(a) * r, y, Math.sin(a) * r], undefined, 6);
  }
  // A faint coronal ring at mid height so ripe plants shimmer against ordinary neighbours.
  k.of("lit", 1.6).torus(Math.max(0.28, height * 0.22), 0.018, glow, [0, height * 0.55, 0], [Math.PI / 2, 0, 0], 12, 5);
}

/**
 * A few versions of one growth, so a field of them does not repeat. The lite ones, for the kinds that have them, match
 * the full ones in order and outline. `ripe` adds soft edible glow marks for forageable instances.
 */
export function growthShapes(d: ScatterDef, seed: number, lite = false, ripe = false): THREE.BufferGeometry[] {
  const rng = new SeededRng(seed).fork(d.kind).fork(ripe ? "ripe" : "plain");
  return Array.from({ length: d.kind === "dune" ? 1 : 3 }, () => {
    const k = new Kit();
    const { height, low } = GROW[d.kind](k, d, rng, lite);
    if (ripe) ripeMarks(k, d, height, rng);
    return grounded(k.build(), height, low);
  });
}
