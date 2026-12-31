import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_KEYS } from "../src/content/keys.ts";
import { defaultSettings } from "../src/game/settings.ts";
import { rifle } from "../src/render/models/weapons/rifle.ts";

const MODELS = path.resolve(__dirname, "../public/assets/models");

function parseGlb(file: string) {
  const buf = readFileSync(file);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  let tris = 0;
  let hasDraco = false;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (prim.extensions?.KHR_draco_mesh_compression) hasDraco = true;
      const idxAcc = json.accessors?.[prim.indices];
      if (idxAcc) tris += Math.floor((idxAcc.count ?? 0) / 3);
    }
  }
  return {
    tris,
    hasDraco,
    nodeNames: (json.nodes ?? []).map((n: { name?: string }) => n.name ?? ""),
    matNames: (json.materials ?? []).map((m: { name?: string }) => m.name ?? ""),
  };
}

describe("VK-9 blue electronic sight", () => {
  it("keeps the day-1 ADS height after swapping the iron-sight rings", () => {
    expect(rifle.sight[1]).toBe(0.116);
  });

  it("ships Draco Ultra and mobile LOD GLBs with sight and laser nodes", () => {
    const ultraPath = path.join(MODELS, "vk9-blue-sight.glb");
    const lodPath = path.join(MODELS, "vk9-blue-sight-lod.glb");
    expect(existsSync(ultraPath)).toBe(true);
    expect(existsSync(lodPath)).toBe(true);
    const ultra = parseGlb(ultraPath);
    const lod = parseGlb(lodPath);
    expect(ultra.hasDraco).toBe(true);
    expect(lod.hasDraco).toBe(true);
    expect(ultra.tris).toBeGreaterThanOrEqual(15_000);
    expect(ultra.tris).toBeLessThanOrEqual(20_000);
    expect(lod.tris).toBeLessThan(ultra.tris);
    for (const name of ["Sight_Body", "Sight_Glass", "Laser_Body", "Laser_Emitter", "Sight_Window"]) {
      expect(ultra.nodeNames).toContain(name);
    }
    expect(ultra.matNames.some((n: string) => n.includes("AnodisedGunmetal"))).toBe(true);
    expect(ultra.matNames.some((n: string) => n.includes("ReticleLens"))).toBe(true);
  });

  it("defaults the weapon laser off and binds it to T because L is the lamp", () => {
    expect(defaultSettings().weaponLaser).toBe(false);
    expect(DEFAULT_KEYS.laser[0]).toBe("KeyT");
    expect(DEFAULT_KEYS.lights[0]).toBe("KeyL");
  });
});
