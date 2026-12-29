import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MODELS = path.resolve(__dirname, "../public/assets/models");

const HERO_WEAPONS = [
  { id: "rifle", hero: "vk9-rifle-hero.glb", lod1: "vk9-rifle-lod1.glb", hands: "fp-hands-rifle.glb", handsLod1: "fp-hands-rifle-lod1.glb", mag: "VK9_Mag", slide: "VK9_Slide" },
  { id: "scatter", hero: "breaker-scatter-hero.glb", lod1: "breaker-scatter-lod1.glb", hands: "fp-hands-scatter.glb", handsLod1: "fp-hands-scatter-lod1.glb", mag: "Scatter_Mag", slide: "Scatter_Slide" },
  { id: "rail", hero: "longshore-rail-hero.glb", lod1: "longshore-rail-lod1.glb", hands: "fp-hands-rail.glb", handsLod1: "fp-hands-rail-lod1.glb", mag: "Rail_Mag", slide: "Rail_Slide" },
  { id: "arc", hero: "kiln-arc-hero.glb", lod1: "kiln-arc-lod1.glb", hands: "fp-hands-arc.glb", handsLod1: "fp-hands-arc-lod1.glb", mag: "Arc_Mag", slide: "Arc_Slide" },
] as const;

interface GlbInfo {
  tris: number;
  nodeNames: string[];
  matNames: string[];
  imageCount: number;
  hasNormal: boolean;
  hasOrm: boolean;
  hasDraco: boolean;
  maxMinFinite: boolean;
}

function parseGlb(file: string): GlbInfo {
  const buf = readFileSync(file);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // "glTF"
  expect(buf.readUInt32LE(4)).toBe(2);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));

  let tris = 0;
  let hasDraco = false;
  let maxMinFinite = true;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (prim.extensions?.KHR_draco_mesh_compression) hasDraco = true;
      const idxAcc = json.accessors?.[prim.indices];
      if (idxAcc) tris += Math.floor((idxAcc.count ?? 0) / 3);
      const posAcc = json.accessors?.[prim.attributes?.POSITION];
      if (posAcc) {
        for (const v of [...(posAcc.min ?? []), ...(posAcc.max ?? [])]) {
          if (!Number.isFinite(v)) maxMinFinite = false;
        }
      }
    }
  }
  const mats = json.materials ?? [];
  const hasNormal = mats.some((m: { normalTexture?: unknown }) => Boolean(m.normalTexture));
  const hasOrm = mats.some((m: { pbrMetallicRoughness?: { metallicRoughnessTexture?: unknown } }) => Boolean(m.pbrMetallicRoughness?.metallicRoughnessTexture));
  return {
    tris,
    nodeNames: (json.nodes ?? []).map((n: { name?: string }) => n.name ?? ""),
    matNames: mats.map((m: { name?: string }) => m.name ?? ""),
    imageCount: (json.images ?? []).length,
    hasNormal,
    hasOrm,
    hasDraco,
    maxMinFinite,
  };
}

describe("Hero First-Person Weapons & Sculpted Gloves (PR C)", () => {
  for (const w of HERO_WEAPONS) {
    it(`${w.id}: hero GLB + hands stay strictly under 30k triangles with 2K PBR, Draco, and LOD1`, () => {
      const heroPath = path.join(MODELS, w.hero);
      const lod1Path = path.join(MODELS, w.lod1);
      const handsPath = path.join(MODELS, w.hands);
      const handsLod1Path = path.join(MODELS, w.handsLod1);
      for (const p of [heroPath, lod1Path, handsPath, handsLod1Path]) {
        expect(existsSync(p), `Missing ${p}`).toBe(true);
      }

      const hero = parseGlb(heroPath);
      const lod1 = parseGlb(lod1Path);
      const hands = parseGlb(handsPath);
      const handsLod1 = parseGlb(handsLod1Path);

      expect(hero.maxMinFinite).toBe(true);
      expect(hands.maxMinFinite).toBe(true);
      expect(hero.hasDraco).toBe(true);
      expect(hands.hasDraco).toBe(true);
      expect(hero.hasNormal).toBe(true);
      expect(hero.hasOrm).toBe(true);
      expect(hands.hasNormal).toBe(true);
      expect(hands.hasOrm).toBe(true);

      // Combined first-person viewmodel (weapon + sculpted hands) < 30k tris!
      expect(hero.tris + hands.tris).toBeLessThan(30_000);
      expect(lod1.tris).toBeLessThan(hero.tris);
      expect(handsLod1.tris).toBeLessThan(hands.tris);
      expect(statSync(lod1Path).size).toBeLessThan(statSync(heroPath).size);

      // Moving sub-parts & sculpted hand meshes present
      expect(hero.nodeNames.some((n) => n.includes(w.mag))).toBe(true);
      expect(hero.nodeNames.some((n) => n.includes(w.slide))).toBe(true);
      expect(hands.nodeNames.some((n) => n.includes("Hand_L"))).toBe(true);
      expect(hands.nodeNames.some((n) => n.includes("Hand_R"))).toBe(true);
      expect(hands.nodeNames.some((n) => n.includes("Armature_L"))).toBe(true);
      expect(hands.nodeNames.some((n) => n.includes("Armature_R"))).toBe(true);
      expect(hands.matNames.some((n) => n.includes("GloveLeather"))).toBe(true);
      expect(hands.matNames.some((n) => n.includes("GloveFabric"))).toBe(true);
      expect(hands.matNames.some((n) => n.includes("GloveCarbon"))).toBe(true);

      // No duplicate image bloat
      expect(hero.imageCount).toBeLessThanOrEqual(16);
      expect(hands.imageCount).toBeLessThanOrEqual(16);
    });
  }

  it("EMP canister grenade hero GLB + LOD1 exist and stay within budget", () => {
    const heroPath = path.join(MODELS, "emp-grenade-hero.glb");
    const lod1Path = path.join(MODELS, "emp-grenade-lod1.glb");
    expect(existsSync(heroPath)).toBe(true);
    expect(existsSync(lod1Path)).toBe(true);
    const hero = parseGlb(heroPath);
    const lod1 = parseGlb(lod1Path);
    expect(hero.maxMinFinite).toBe(true);
    expect(hero.hasDraco).toBe(true);
    expect(hero.hasNormal).toBe(true);
    expect(hero.hasOrm).toBe(true);
    expect(hero.tris).toBeLessThan(5_000);
    expect(lod1.tris).toBeLessThan(hero.tris);
  });
});
