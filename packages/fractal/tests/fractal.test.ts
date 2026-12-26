import { SeededRng } from "@demos/core";
import { describe, expect, it } from "vitest";
import { Chunks, FOLDS, FRACTAL_GLSL, LAYERS, LEAST, layersAt, packLayers, sampleField, sampleSheet } from "../src/index.ts";

const SPOTS = Array.from({ length: 200 }, (_, i) => [Math.cos(i * 2.4) * (i / 100), Math.sin(i * 2.4) * (i / 100)] as const);
const picture = (seed: number, depth: number) => {
  const layers = layersAt(seed, depth);
  return SPOTS.map(([x, y]) => sampleField(x, y, layers));
};
const mean = (p: { glow: number; edge: number }[]) => p.reduce((s, v) => s + v.glow + v.edge, 0) / p.length;

describe("the zoom", () => {
  it("is the same for the same seed and depth, and another for another", () => {
    expect(picture(7, 12.3)).toEqual(picture(7, 12.3));
    expect(picture(7, 12.3)).not.toEqual(picture(8, 12.3));
    expect(picture(7, 12.3)).not.toEqual(picture(7, 40.3));
  });
  it("always has weights that add up to 1", () => {
    for (let d = 0; d < 30; d += 0.173) expect(layersAt(3, d).reduce((s, l) => s + l.weight, 0)).toBeCloseTo(1, 9);
  });
  it("only changes a sheet's shape while nobody can see it", () => {
    for (let i = 0, before = layersAt(5, 0); i < 3000; i++) {
      const now = layersAt(5, i * 0.01);
      now.forEach((l, j) => {
        if (l.cx !== before[j]!.cx) expect(Math.max(l.weight, before[j]!.weight)).toBeLessThan(0.001);
        else expect(l.scale).toBeLessThanOrEqual(before[j]!.scale);
      });
      before = now;
    }
  });
  it("runs for ever without a jump in brightness", () => {
    for (const from of [0, 5000]) {
      let last = mean(picture(11, from));
      for (let i = 1; i < 600; i++) {
        const now = mean(picture(11, from + i / 60));
        expect(Math.abs(now - last)).toBeLessThan(0.05);
        last = now;
      }
    }
  });
  it("takes the look a game gives each sheet", () => {
    const layers = layersAt(1, 9.5, (g) => ({ fold: 20 + g, hue: 0.25 }));
    expect(new Set(layers.map((l) => l.fold)).size).toBe(LAYERS);
    expect(layers.every((l) => l.hue === 0.25)).toBe(true);
  });
  it("reuses what it is given", () => {
    const own = layersAt(1, 0);
    expect(layersAt(1, 3, undefined, own)).toBe(own);
  });
});

describe("the field", () => {
  it("is a number from 0 to 1 everywhere, also where a fold would divide by nothing", () => {
    const rng = new SeededRng(9);
    const layers = Array.from({ length: 40 }, (_, i) => layersAt(i, rng.range(0, 90))).flat();
    for (const l of layers)
      for (const [x, y] of [[0, 0], [-0, -0], [1e-9, 0], [-1, 0], [0, -1], [1e6, -1e6], ...SPOTS.slice(0, 40)] as const) {
        const { glow, edge } = sampleSheet(x, y, l);
        for (const v of [glow, edge]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
  });
  it("survives a depth that makes no sense", () => {
    for (const d of [Number.NaN, Number.POSITIVE_INFINITY, -4]) expect(layersAt(1, d).every((l) => Object.values(l).every(Number.isFinite))).toBe(true);
  });
  it("is guarded in the shader as it is here", () => {
    expect(FRACTAL_GLSL).toContain(`max(dot(z, z), ${LEAST})`);
    expect(FRACTAL_GLSL).toContain(`i < ${FOLDS}`);
    expect(FRACTAL_GLSL).not.toMatch(/\/ dot\(|normalize\(/);
  });
  it("packs into two rows of four numbers", () => {
    const [a, b] = [new Float32Array(LAYERS * 4), new Float32Array(LAYERS * 4)];
    const layers = layersAt(2, 1.5);
    packLayers(layers, a, b);
    expect(a[4]).toBeCloseTo(layers[1]!.cx);
    expect(b[5]).toBeCloseTo(layers[1]!.weight);
  });
});

describe("chunks", () => {
  const make = () => new Chunks(4, () => ({ k: -1, v: 0 }), (c, k, rng) => Object.assign(c, { k, v: rng.next() }));
  it("keeps the newest, in order, in the same objects", () => {
    const c = make();
    c.restart(5);
    const held = new Set(c.slots);
    for (let i = 0; i < 50; i++) expect(held.has(c.push())).toBe(true);
    expect([...c].map((x) => x.k)).toEqual([46, 47, 48, 49]);
    expect(c.at(45)).toBeNull();
    expect(c.at(50)).toBeNull();
    expect(c.at(47)!.k).toBe(47);
  });
  it("makes the same things from the same seed", () => {
    const [a, b, other] = [make(), make(), make()];
    a.restart(5);
    b.restart(9);
    b.push();
    b.restart(5);
    other.restart(6);
    const three = (c: typeof a) => [c.push().v, c.push().v, c.push().v];
    const first = three(a);
    expect(three(b)).toEqual(first);
    expect(three(other)).not.toEqual(first);
  });
});
