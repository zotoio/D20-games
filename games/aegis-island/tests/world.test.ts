import { beforeAll, describe, expect, it } from "vitest";
import { caveSample, terrainHeight } from "../src/world/sample.ts";
import { generateWorld, parseSeed } from "../src/world/worldgen.ts";
import type { World } from "../src/world/types.ts";

let world: World;
beforeAll(async () => {
  world = await generateWorld(1883);
}, 60000);

describe("world generation", () => {
  it("is deterministic for a seed and different across seeds", async () => {
    const again = await generateWorld(1883);
    expect(again.height).toEqual(world.height);
    expect(again.boxes).toEqual(world.boxes);
    expect(again.trees.length).toBe(world.trees.length);
    const other = await generateWorld(1884);
    expect(other.height).not.toEqual(world.height);
  }, 60000);

  it("contains all four biomes plus the coast", () => {
    const counts = [0, 0, 0, 0, 0];
    for (const b of world.biome) counts[b]!++;
    for (const c of counts) expect(c).toBeGreaterThan(8000);
  });

  it("has one relay per region and every scripted site above water", () => {
    expect(world.relays.map((r) => r.id).sort()).toEqual(["caves", "city", "nexus", "rainforest"]);
    for (const s of [...world.npcs, ...world.relays, ...world.terminals, ...world.crates]) expect(s.y).toBeGreaterThan(1);
    expect(new Set(world.vehicles.map((v) => v.kind)).size).toBe(2);
  });

  it("keeps every road climbable", () => {
    for (const road of world.roads) {
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1]!;
        const b = road.points[i]!;
        const run = Math.hypot(a.x - b.x, a.z - b.z);
        if (run > 1) expect(Math.abs(a.y - b.y) / run, `${road.id}#${i}`).toBeLessThan(0.45);
      }
    }
  });

  it("leaves every road clear of buildings on any seed", async () => {
    const hits: string[] = [];
    for (const seed of [1883, 1977, 7, 42, 90210]) {
      const w = seed === 1883 ? world : await generateWorld(seed);
      const solid = w.boxes.filter((b) => b.solid && b.h > 0.6);
      for (const r of w.roads) {
        for (const p of r.points) {
          for (const b of solid) {
            if (b.y > p.y + 3 || b.y + b.h < p.y + 0.7) continue;
            const dx = p.x - b.x;
            const dz = p.z - b.z;
            const u = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
            const v = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
            if (Math.abs(u) < b.w / 2 + 1.5 && Math.abs(v) < b.d / 2 + 1.5) hits.push(`${seed} ${r.id} ${Math.round(p.x)},${Math.round(p.z)} ${b.mat}`);
          }
        }
      }
    }
    expect(hits).toEqual([]);
  }, 120000);

  it("covers every cave with rock and meets the surface at the mouths", () => {
    const cs = { sd: 0, floor: 0, ceil: 0 };
    for (const n of world.caveNodes) {
      if (n.r === 0) continue;
      caveSample(world, n.x, n.z, cs);
      expect(cs.sd).toBeLessThan(0);
      expect(terrainHeight(world.height, n.x, n.z)).toBeGreaterThan(cs.ceil + 2);
      expect(n.floor).toBeGreaterThan(3);
    }
    for (const m of world.mouths) {
      expect(Math.abs(terrainHeight(world.height, m.x - m.dx * 4, m.z - m.dz * 4) - m.floor)).toBeLessThan(1.2);
      expect(terrainHeight(world.height, m.x + m.dx * 9, m.z + m.dz * 9)).toBeGreaterThan(m.floor + 7);
    }
  });

  it("accepts numeric and text seeds", () => {
    expect(parseSeed("42")).toBe(42);
    expect(parseSeed("krakatoa")).toBe(parseSeed(" KRAKATOA "));
  });
});
