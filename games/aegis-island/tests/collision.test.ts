import { beforeAll, describe, expect, it } from "vitest";
import { CollisionWorld } from "../src/world/collision.ts";
import { terrainHeight } from "../src/world/sample.ts";
import { generateWorld } from "../src/world/worldgen.ts";

let col: CollisionWorld;
beforeAll(async () => {
  col = new CollisionWorld(await generateWorld(1883));
}, 60000);

describe("collision", () => {
  it("walks from the surface through the whole cave system to the far exit", () => {
    const w = col.world;
    const route = [w.mouths[0]!, w.caveNodes[1]!, w.caveNodes[3]!, w.mouths[1]!];
    const m = w.mouths[0]!;
    const p = { x: m.x - m.dx * 12, y: 0, z: m.z - m.dz * 12 };
    p.y = terrainHeight(w.height, p.x, p.z);
    let underground = false;
    for (const target of [...route, { x: w.mouths[1]!.x - w.mouths[1]!.dx * 10, z: w.mouths[1]!.z - w.mouths[1]!.dz * 10 }]) {
      for (let i = 0; i < 4000; i++) {
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.5) break;
        p.x += (dx / d) * 0.1;
        p.z += (dz / d) * 0.1;
        col.resolve(p, 0.4, 1.8);
        p.y = col.groundAt(p.x, p.z, p.y);
        underground ||= col.caveDepth(p.x, p.y + 1, p.z) > 0.95;
      }
      expect(Math.hypot(target.x - p.x, target.z - p.z)).toBeLessThan(2);
    }
    expect(underground).toBe(true);
    expect(col.caveDepth(p.x, p.y + 1, p.z)).toBe(0);
  });

  it("stops bullets at walls and terrain and keeps clear lines clear", () => {
    const c = col.world.city;
    const hit = col.raycast(c.x - 60 * Math.cos(c.yaw), c.y + 20, c.z + 60 * Math.sin(c.yaw), Math.cos(c.yaw), 0, -Math.sin(c.yaw), 200);
    expect(hit?.kind).toBe("box");
    expect(hit?.mat).toBeTruthy();
    const down = col.raycast(500, 300, -300, 0, -1, 0, 600);
    expect(down?.y).toBeCloseTo(terrainHeight(col.world.height, 500, -300), 1);
    expect(["sand", "jungle", "stone", "concrete"]).toContain(down?.mat);
    expect(col.lineOfSight(0, 260, 0, 100, 260, 100)).toBe(true);
    expect(col.lineOfSight(-420, 30, 0, 420, 30, 0)).toBe(false);
  });

  it("pushes bodies out of boxes", () => {
    const b = col.addBox(900, 0, 900, 4, 4, 4, 0.4);
    const p = { x: 901.5, y: 0.5, z: 900 };
    col.resolve(p, 0.4, 1.8);
    const dx = p.x - 900;
    const dz = p.z - 900;
    const lx = Math.abs(dx * b.cos - dz * b.sin);
    const lz = Math.abs(dx * b.sin + dz * b.cos);
    expect(Math.max(lx, lz)).toBeGreaterThanOrEqual(2.39);
  });
});
