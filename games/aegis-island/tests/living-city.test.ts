import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { CROWD_BUDGET } from "../src/render/city-crowd.ts";
import { CollisionWorld } from "../src/world/collision.ts";
import { touchesRoad } from "../src/world/sample.ts";
import type { World } from "../src/world/types.ts";
import { generateWorld } from "../src/world/worldgen.ts";

let world: World;
let again: World;
let col: CollisionWorld;

beforeAll(async () => {
  world = await generateWorld(1883);
  again = await generateWorld(1883);
  col = new CollisionWorld(world);
}, 60000);

describe("living city", () => {
  it("generates cityData deterministically for the same seed", () => {
    expect(world.cityData).toBeDefined();
    expect(again.cityData).toEqual(world.cityData);
  });

  it("places all 6 shop archetypes, stalls, fires, and life layers clear of roads", () => {
    const cd = world.cityData!;
    const kinds = new Set(cd.shops.map((s) => s.kind));
    expect(kinds).toEqual(new Set(["general", "food", "workshop", "cafe", "radio", "pharmacy"]));
    expect(cd.shops.length).toBeGreaterThanOrEqual(12);
    expect(cd.stalls.length).toBeGreaterThanOrEqual(10);
    expect(cd.fires.length).toBeGreaterThanOrEqual(8);
    expect(cd.wires.length).toBeGreaterThanOrEqual(8);
    expect(cd.flags.length).toBeGreaterThanOrEqual(6);
    expect(cd.steamVents.length).toBeGreaterThanOrEqual(6);
    expect(cd.gulls.length).toBeGreaterThanOrEqual(3);
    expect(cd.crowd.length).toBe(60);

    for (const s of cd.shops) expect(touchesRoad(world, s.x, s.z, 2.0), s.id).toBe(false);
    for (const st of cd.stalls) expect(touchesRoad(world, st.x, st.z, 1.5), st.id).toBe(false);
    for (const f of cd.fires) expect(touchesRoad(world, f.x, f.z, 1.0), f.id).toBe(false);
  });

  it("includes every crowd routine role", () => {
    const roles = new Set(world.cityData!.crowd.map((c) => c.role));
    expect(roles).toEqual(new Set(["walker", "chat", "shopkeeper", "cafe", "carrier", "kid", "tender"]));
  });

  it("scales NPC crowd count cleanly across quality presets", () => {
    expect(CROWD_BUDGET.low.total).toBeLessThan(CROWD_BUDGET.medium.total);
    expect(CROWD_BUDGET.medium.total).toBeLessThan(CROWD_BUDGET.high.total);
    expect(CROWD_BUDGET.high.total).toBeLessThan(CROWD_BUDGET.ultra.total);
    expect(CROWD_BUDGET.ultra.total).toBeGreaterThanOrEqual(30);
    expect(CROWD_BUDGET.ultra.total).toBeLessThanOrEqual(60);
    expect(CROWD_BUDGET.low.rigged).toBeLessThanOrEqual(CROWD_BUDGET.ultra.rigged);
  });

  it("blocks player/bullets with solid collision at shopfronts and market stalls", () => {
    const cd = world.cityData!;
    const shop = cd.shops[0]!;
    // Point 2m in front of the shop looking straight through its doorway/wall
    const dx = -Math.sin(shop.yaw);
    const dz = -Math.cos(shop.yaw);
    const hit = col.raycast(shop.x - dx * 3.0, shop.y + 1.5, shop.z - dz * 3.0, dx, 0, dz, 8);
    expect(hit?.kind).toBe("box");

    const stall = cd.stalls[0]!;
    const p = { x: stall.x, y: stall.y + 0.3, z: stall.z };
    col.resolve(p, 0.4, 1.8);
    expect(Math.hypot(p.x - stall.x, p.z - stall.z)).toBeGreaterThan(0.3);
  });

  it("validates all 10 modular city GLB assets (header, tri budget, normals, no NaN)", () => {
    const dir = path.resolve(import.meta.dirname, "../public/assets/models/city");
    const files = [
      "city-roof-gable.glb",
      "city-balcony.glb",
      "city-awning.glb",
      "city-water-tank.glb",
      "city-chimney.glb",
      "city-market-stall.glb",
      "city-brazier.glb",
      "city-wreck.glb",
      "city-shop-front.glb",
      "city-street-lantern.glb",
    ];
    for (const file of files) {
      const buf = readFileSync(path.join(dir, file));
      expect(buf.readUInt32LE(0), `${file} magic`).toBe(0x46546c67); // 'glTF'
      expect(buf.readUInt32LE(4), `${file} version`).toBe(2);
      const jsonLen = buf.readUInt32LE(12);
      const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as {
        meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
        accessors: { count: number; min?: number[]; max?: number[]; bufferView?: number; byteOffset?: number; componentType: number; type: string }[];
        bufferViews: { byteOffset?: number; byteLength: number }[];
      };
      const binStart = 20 + jsonLen + 8;
      let tris = 0;
      for (const m of json.meshes) {
        for (const p of m.primitives) {
          expect(p.attributes.POSITION, `${file} POSITION`).toBeTypeOf("number");
          expect(p.attributes.NORMAL, `${file} NORMAL`).toBeTypeOf("number");
          const posAcc = json.accessors[p.attributes.POSITION!]!;
          for (const v of [...(posAcc.min ?? []), ...(posAcc.max ?? [])]) {
            expect(Number.isFinite(v), `${file} finite bbox`).toBe(true);
          }
          // Check raw float vertices for NaN
          const bv = json.bufferViews[posAcc.bufferView!]!;
          const off = binStart + (bv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
          for (let i = 0; i < posAcc.count * 3; i++) {
            expect(Number.isFinite(buf.readFloatLE(off + i * 4)), `${file} finite vertex`).toBe(true);
          }
          if (p.indices !== undefined) {
            tris += json.accessors[p.indices]!.count / 3;
          } else {
            tris += posAcc.count / 3;
          }
        }
      }
      expect(tris, `${file} tri budget > 0`).toBeGreaterThan(20);
      expect(tris, `${file} tri budget < 5000`).toBeLessThan(5000);
    }
  });
});
