import { SeededRng } from "@demos/core";
import { describe, expect, it } from "vitest";
import { CIRCUIT_IDS, CIRCUITS } from "../src/content/circuits.ts";
import { mixMunsell, munsell, toLinear, turnMunsell } from "../src/content/munsell.ts";
import { paletteAt, ROLES } from "../src/content/palette.ts";
import { HEADROOM, SHOULDER } from "../src/world/clearance.ts";
import { sub, type V3 } from "../src/world/vec.ts";
import { clashes, collapse, type Tile } from "../src/world/wfc.ts";
import { buildWorld, readSeed } from "../src/world/world.ts";

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: V3) => Math.hypot(...a);
const cases = CIRCUIT_IDS.flatMap((id) => [CIRCUITS[id].seed, 7, 424242].map((seed) => [id, seed] as const));
const worlds = new Map(cases.map(([id, seed]) => [`${id}/${seed}`, buildWorld(id, seed)]));

describe.each(cases)("%s, seed %i", (id, seed) => {
  const { track, clear, architecture, scatter, ground } = worlds.get(`${id}/${seed}`)!;

  it("closes into a smooth loop of a fair length", () => {
    expect(track.length).toBeGreaterThan(2000);
    expect(track.length).toBeLessThan(5200);
    const steps = track.points.map((p, i) => size(sub(track.points[(i + 1) % track.count]!, p)));
    expect(Math.max(...steps)).toBeLessThan(track.step * 1.1);
    expect(Math.min(...steps)).toBeGreaterThan(track.step * 0.9);
    // Neither the heading nor the roll may jump, least of all where the end meets the start.
    for (let i = 0; i < track.count; i++) {
      const j = (i + 1) % track.count;
      expect(dot(track.aheads[i]!, track.aheads[j]!)).toBeGreaterThan(0.985);
      expect(dot(track.ups[i]!, track.ups[j]!)).toBeGreaterThan(0.985);
    }
  });

  it("gives every place a square frame of its own", () => {
    for (let s = 0; s < track.length; s += 23)
      for (const x of [-track.half, 0, track.half]) {
        const { p, r, u, t } = track.place(s, x, 1);
        for (const v of [r, u, t]) expect(size(v)).toBeCloseTo(1, 4);
        expect(Math.abs(dot(r, u)) + Math.abs(dot(u, t)) + Math.abs(dot(t, r))).toBeLessThan(1e-4);
        expect(p.every(Number.isFinite)).toBe(true);
      }
  });

  it("never runs one part of the road through another", () => {
    // Two places far apart along the road must be apart in the world too, or have room to pass one over the other.
    const far = 60;
    for (let i = 0; i < track.count; i += 4)
      for (let j = i + far; j < track.count - Math.max(0, far - i); j += 4) {
        const d = sub(track.points[i]!, track.points[j]!);
        if (Math.hypot(d[0], d[2]) < track.half * 2) expect(Math.abs(d[1])).toBeGreaterThan(HEADROOM * 0.8);
      }
  });

  it("banks into its bends", () => {
    if (!track.corkscrews.length) for (let i = 0; i < track.count; i += 5) if (Math.abs(track.flatBend[i]!) > 0.006) expect(Math.sign(track.rights[i]![1])).toBe(-Math.sign(track.flatBend[i]!));
  });

  it("builds nothing in the way", () => {
    expect(architecture.pieces.length).toBeGreaterThan(40);
    const { ramps, rings, pads, crystals } = track.features;
    expect(Math.min(ramps.length, rings.length, pads.length)).toBeGreaterThan(1);
    expect(crystals.length).toBeGreaterThan(20);
    // Spans cross the road on purpose, over the space that has to stay free. Everything else keeps its middle outside it.
    for (const p of architecture.pieces) expect(clear.distance(p.p), p.kind).toBeGreaterThan(0);
    for (const t of scatter.trees) expect(clear.distance(t.p)).toBeGreaterThan(0);
    for (const t of [...scatter.rocks, ...scatter.spires]) expect(clear.clears(t.p, t.size)).toBe(true);
    // Reeds may stand close under a rail, but never on its inner side.
    for (let i = 0; i < scatter.reeds.length; i += 8 * 97) expect(clear.distance([scatter.reeds[i]!, scatter.reeds[i + 1]!, scatter.reeds[i + 2]!])).toBeGreaterThan(1 - SHOULDER);
  });

  it("keeps the ground under the road", () => {
    if (ground.empty) return;
    for (let s = 0; s < track.length; s += 9)
      for (const x of [-track.half, 0, track.half]) {
        const { p } = track.place(s, x);
        expect(ground.height(p[0], p[2])).toBeLessThan(p[1] - 0.3);
      }
  });

  it("places buildings that agree with their neighbours", () => {
    expect(clashes(architecture.tiles, architecture.grid, architecture.cells)).toBe(0);
  });

  it("opens a short way round that is shorter", () => {
    const { split } = track;
    if (!split) return;
    let [long, short] = [0, 0];
    for (let s = split.a; s < split.b - 1; s++) {
      long += size(sub(track.place(s + 1, 0).p, track.place(s, 0).p));
      short += size(sub(track.place(s + 1, track.branchX).p, track.place(s, track.branchX).p));
    }
    expect(short).toBeLessThan(long);
    expect(track.features.barriers).toHaveLength(1);
  });
});

describe("seeds", () => {
  it("builds the same world twice and different worlds from different seeds", () => {
    const [a, b, c] = [buildWorld("canyon", 5), buildWorld("canyon", 5), buildWorld("canyon", 6)];
    expect(b.track.points).toEqual(a.track.points);
    expect(b.architecture.pieces).toEqual(a.architecture.pieces);
    expect(b.track.features).toEqual(a.track.features);
    expect(c.track.points).not.toEqual(a.track.points);
  });
  it("reads digits as they are, words by their letters, and nothing as nothing", () => {
    expect(readSeed(" 1968 ")).toBe(1968);
    expect(readSeed("Lucy")).toBe(readSeed("lucy"));
    expect(readSeed("Lucy")).not.toBe(readSeed("Sky"));
    expect(readSeed("   ")).toBeNull();
    for (const t of ["99999999999999999999", "<b>", "-4", "1e9", "\u0000"]) expect(Number.isSafeInteger(readSeed(t))).toBe(true);
  });
});

describe("wave function collapse", () => {
  const tile = (id: string, xp: string, xn: string): Tile => ({ id, weight: 1, sockets: [xp, xn, "", "", "", ""] });
  it("settles every cell so that touching faces match", () => {
    const tiles = [tile("a", "1", "2"), tile("b", "2", "1"), tile("c", "1", "1")];
    const grid = { size: [6, 3, 5], ring: false } as const;
    for (let n = 0; n < 20; n++) expect(clashes(tiles, grid, collapse(tiles, grid, () => true, new SeededRng(n)))).toBe(0);
  });
  it("gives up loudly when nothing fits", () => {
    expect(() => collapse([tile("a", "1", "2")], { size: [2, 1, 1], ring: false }, () => true, new SeededRng(1))).toThrow(/arrangement/);
    expect(() => collapse([tile("a", "1", "1")], { size: [2, 1, 1], ring: false }, () => false, new SeededRng(1))).toThrow(/no tile/);
  });
});

describe("colour", () => {
  it("reads Munsell and stays inside what a screen can show", () => {
    expect(munsell("5R 4/14")).toMatchObject({ v: 4, c: 14 });
    for (let h = 0; h < 100; h += 5) for (const v of [1, 4, 8]) for (const x of toLinear({ h, v, c: 12 })) expect(x >= 0 && x <= 1).toBe(true);
  });
  it("turns the short way round the wheel and comes back after a full turn", () => {
    const [a, b] = [munsell("10RP 5/10"), munsell("5R 5/10")];
    const mid = mixMunsell(a, b, 0.5).h;
    expect(Math.min(mid, 100 - mid)).toBeLessThan(6);
    expect(turnMunsell(a, 100).h).toBeCloseTo(a.h % 100, 6);
  });
  it("moves smoothly through the zones, over the line and into the next lap", () => {
    for (const id of CIRCUIT_IDS) {
      const { zones, lapTurn } = CIRCUITS[id];
      const steps = Array.from({ length: 1601 }, (_, i) => paletteAt(zones, (i / 800) % 1, Math.floor(i / 800), lapTurn));
      for (let i = 1; i < steps.length; i++)
        for (const r of ROLES) {
          const [a, b] = [toLinear(steps[i - 1]![r]), toLinear(steps[i]![r])];
          expect(Math.max(...a.map((v, k) => Math.abs(v - b[k]!))), `${id} ${r} ${i}`).toBeLessThan(0.08);
        }
    }
  });
});
