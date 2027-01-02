import { describe, expect, it } from "vitest";
import { findSurface, fitStain, STAIN_DROP, STAIN_REACH, surfaceBehind } from "../src/render/decals.ts";
import { BLOOD_LIFE, bloodSpray, capDecalSize, decalBudget, impactPuffScale } from "../src/render/fx.ts";
import { chunkScreenLimit, clampTowardCamera, Wreckage } from "../src/render/wreckage.ts";
import { CollisionWorld } from "../src/world/collision.ts";
import { GRID, type World } from "../src/world/types.ts";

const FLOOR = 10;
const flatWorld = () =>
  new CollisionWorld({ height: new Float32Array(GRID * GRID).fill(FLOOR), splatA: new Uint8Array(GRID * GRID * 4), boxes: [], trees: [], rocks: [], crystals: [], pylons: [], caveNodes: [], caveEdges: [], highland: { x: 5000, z: 5000 } } as unknown as World);

describe("wreckage budget", () => {
  it("gives mobile and low tiers fewer chunks, shorter lives and fewer stains", () => {
    const pool = new Wreckage();
    pool.detail = 0.1;
    const mobile = pool.budget();
    pool.detail = 0.25;
    const low = pool.budget();
    pool.detail = 1;
    const ultra = pool.budget();
    expect(mobile.chunks).toBeLessThan(low.chunks);
    expect(low.chunks).toBeLessThan(ultra.chunks);
    expect(mobile.life).toBeLessThan(ultra.life);
    expect(mobile.stains).toBeLessThan(ultra.stains);
    pool.dispose();
  });

  it("caps live decals lower on mobile and low than on ultra", () => {
    expect(decalBudget(0.1)).toBeLessThan(decalBudget(0.25));
    expect(decalBudget(0.25)).toBeLessThan(decalBudget(1));
  });

  it("shrinks close impact dust and caps point-blank decals", () => {
    expect(impactPuffScale(8)).toBe(1);
    expect(impactPuffScale(1.2)).toBeLessThan(impactPuffScale(4));
    expect(impactPuffScale(1.2)).toBeLessThanOrEqual(0.12);
    expect(capDecalSize(1.48, 12)).toBeLessThanOrEqual(0.78);
    expect(capDecalSize(0.7, 0.4)).toBeLessThan(0.12);
    expect(capDecalSize(2.4, 8, 2.1)).toBeGreaterThan(1.2);
  });

  it("caps gib size to about 8% of the view and slows chunks flying at the camera", () => {
    expect(chunkScreenLimit(6)).toBeLessThan(0.7);
    expect(chunkScreenLimit(2)).toBeLessThan(chunkScreenLimit(8));
    const slowed = clampTowardCamera(0, 0, 8, 0, 1.6, -4, 0, 1.6, 0);
    expect(slowed.z).toBeLessThan(8);
    expect(Math.hypot(slowed.x, slowed.y, slowed.z)).toBeLessThanOrEqual(1.71);
  });
});

describe("blood and giblets", () => {
  const at = { x: 0, y: FLOOR + 1.6, z: 0 };
  const dir = { x: 1, y: 0, z: 0 };

  it("gives every drop of blood gravity and a short life on every tier", () => {
    for (const detail of [0.1, 0.25, 1]) {
      for (const heavy of [false, true]) {
        const drops = bloodSpray(at, dir, heavy, detail);
        expect(drops.length).toBeGreaterThan(0);
        for (const d of drops) {
          expect(d.gravity).toBeGreaterThan(0);
          expect(d.life).toBeGreaterThan(0);
          expect(d.life).toBeLessThanOrEqual(BLOOD_LIFE);
        }
      }
    }
    expect(BLOOD_LIFE).toBeLessThan(0.7);
  });

  it("lets gibs fall, settle on the ground and despawn, even above the camera", () => {
    const col = flatWorld();
    const pool = new Wreckage();
    pool.detail = 0.1;
    const start = { x: 0, y: FLOOR + 4, z: 0 };
    pool.lookFrom({ x: 0, y: FLOOR + 1.6, z: 0.5 });
    pool.fling(start, { x: 0, y: 0, z: 0 }, 6, [0x8a1814], 1, true, "organic");
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) pool.update(1 / 60, col);
    };
    run(0.6);
    for (const g of pool.live()) expect(g.y).toBeLessThan(start.y - 0.5);
    run(0.8);
    const landed = pool.live();
    expect(landed.length).toBe(6);
    for (const g of landed) {
      expect(g.settled).toBe(true);
      expect(g.y).toBeGreaterThanOrEqual(FLOOR);
      expect(g.y - FLOOR).toBeLessThan(0.15);
    }
    // Filling the pool again reuses slots, which must start in the air.
    for (let i = 0; i < 13; i++) pool.fling(start, dir, 6, [0x8a1814], 1, true, "organic");
    for (const g of pool.live()) expect(g.settled).toBe(false);
    run(pool.budget().life + 3);
    expect(pool.live()).toEqual([]);
    pool.dispose();
  });

  it("places stains only where a ray meets a fixed surface", () => {
    const col = flatWorld();
    const down = { x: 0, y: -1, z: 0 };
    expect(findSurface(col, at, down, STAIN_DROP)?.y).toBeCloseTo(FLOOR, 1);
    expect(findSurface(col, { ...at, y: FLOOR + 20 }, down, STAIN_DROP)).toBeNull();
    expect(findSurface(col, at, dir, STAIN_REACH)).toBeNull();
    expect(surfaceBehind(col, at, { x: 0, y: 1, z: 0 })).toBeNull();
    expect(surfaceBehind(col, { ...at, y: FLOOR }, { x: 0, y: 1, z: 0 })).not.toBeNull();

    col.addCylinder(1.5, FLOOR, 0, 0.34, 1.8, "flesh");
    expect(findSurface(col, at, dir, STAIN_REACH)).toBeNull();
    col.addBox(-2, FLOOR, 0, 0.4, 4, 6, 0);
    const wall = findSurface(col, at, { x: -1, y: 0, z: 0 }, STAIN_REACH)!;
    expect(wall.nx).toBeCloseTo(1);
    expect(fitStain(col, wall, 0.6)).toBe(0.6);

    col.addBox(0, FLOOR, 10, 1, 1, 1, 0);
    const top = findSurface(col, { x: 0, y: FLOOR + 2, z: 10 }, down, STAIN_DROP)!;
    expect(top.y).toBeCloseTo(FLOOR + 1);
    const fitted = fitStain(col, top, 3);
    expect(fitted).toBeGreaterThan(0);
    expect(fitted).toBeLessThan(1.5);
  });
});
