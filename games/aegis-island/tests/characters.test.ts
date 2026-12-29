import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MODELS_DIR = path.resolve(import.meta.dirname, "../public/assets/models");

interface GlbDoc {
  json: any;
  bin: Buffer;
}

function parseGlb(filePath: string): GlbDoc {
  const buf = readFileSync(filePath);
  expect(buf.length).toBeGreaterThan(20);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // "glTF"
  expect(buf.readUInt32LE(4)).toBe(2);

  let offset = 12;
  let json: any = null;
  let bin = Buffer.alloc(0);
  while (offset + 8 <= buf.length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const chunkData = buf.subarray(offset + 8, offset + 8 + chunkLen);
    if (chunkType === 0x4e4f534a) {
      json = JSON.parse(chunkData.toString("utf8"));
    } else if (chunkType === 0x004e4942) {
      bin = chunkData;
    }
    offset += 8 + chunkLen;
  }
  expect(json).not.toBeNull();
  return { json, bin };
}

function readAccessorFloats(doc: GlbDoc, idx: number): { count: number; comps: number; data: number[] } {
  const acc = doc.json.accessors[idx];
  const bv = doc.json.bufferViews[acc.bufferView];
  const comps = acc.type === "SCALAR" ? 1 : acc.type === "VEC2" ? 2 : acc.type === "VEC3" ? 3 : 4;
  const byteOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride ?? comps * 4;
  const data: number[] = new Array(acc.count * comps);
  for (let i = 0; i < acc.count; i++) {
    const base = byteOffset + i * stride;
    for (let c = 0; c < comps; c++) {
      if (acc.componentType === 5126) {
        data[i * comps + c] = doc.bin.readFloatLE(base + c * 4);
      } else if (acc.componentType === 5121) {
        data[i * comps + c] = doc.bin.readUInt8(base + c) / (acc.normalized ? 255 : 1);
      } else if (acc.componentType === 5123) {
        data[i * comps + c] = doc.bin.readUInt16LE(base + c * 2) / (acc.normalized ? 65535 : 1);
      } else {
        throw new Error(`Unsupported componentType ${acc.componentType}`);
      }
    }
  }
  return { count: acc.count, comps, data };
}

function readIndices(doc: GlbDoc, idx: number): number[] {
  const acc = doc.json.accessors[idx];
  const bv = doc.json.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out: number[] = new Array(acc.count);
  for (let i = 0; i < acc.count; i++) {
    if (acc.componentType === 5125) out[i] = doc.bin.readUInt32LE(byteOffset + i * 4);
    else if (acc.componentType === 5123) out[i] = doc.bin.readUInt16LE(byteOffset + i * 2);
    else if (acc.componentType === 5121) out[i] = doc.bin.readUInt8(byteOffset + i);
    else throw new Error(`Unsupported index componentType ${acc.componentType}`);
  }
  return out;
}

function inspectGlb(file: string) {
  const full = path.join(MODELS_DIR, file);
  expect(existsSync(full), `Missing GLB: ${file}`).toBe(true);
  const doc = parseGlb(full);

  let totalTris = 0;
  let degenTris = 0;
  let nanVerts = 0;
  let badWeightVerts = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  let hasWeights = false;
  let hasJoints = false;
  let dracoCount = 0;

  for (const mesh of doc.json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const dracoExt = prim.extensions?.KHR_draco_mesh_compression;
      const posIdx = prim.attributes?.POSITION;
      if (posIdx === undefined) continue;
      const posAcc = doc.json.accessors[posIdx];

      if (prim.attributes?.WEIGHTS_0 !== undefined) hasWeights = true;
      if (prim.attributes?.JOINTS_0 !== undefined) hasJoints = true;

      if (dracoExt) {
        dracoCount++;
        const bv = doc.json.bufferViews[dracoExt.bufferView];
        expect(bv?.byteLength ?? 0, `empty Draco buffer in ${file}`).toBeGreaterThan(0);
        if (Array.isArray(posAcc.min) && Array.isArray(posAcc.max)) {
          for (const v of [...posAcc.min, ...posAcc.max]) {
            if (!Number.isFinite(v)) nanVerts++;
          }
          if (posAcc.min[1] < minY) minY = posAcc.min[1];
          if (posAcc.max[1] > maxY) maxY = posAcc.max[1];
        }
        if (prim.indices !== undefined) {
          const idxAcc = doc.json.accessors[prim.indices];
          totalTris += Math.floor((idxAcc?.count ?? 0) / 3);
        }
        continue;
      }

      const pos = readAccessorFloats(doc, posIdx);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.data[i * 3]!;
        const y = pos.data[i * 3 + 1]!;
        const z = pos.data[i * 3 + 2]!;
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) nanVerts++;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }

      if (prim.attributes?.NORMAL !== undefined) {
        const nrm = readAccessorFloats(doc, prim.attributes.NORMAL);
        for (let i = 0; i < nrm.data.length; i++) {
          if (!Number.isFinite(nrm.data[i]!)) nanVerts++;
        }
      }

      if (prim.attributes?.WEIGHTS_0 !== undefined) {
        const w = readAccessorFloats(doc, prim.attributes.WEIGHTS_0);
        for (let i = 0; i < w.count; i++) {
          const sum = w.data[i * 4]! + w.data[i * 4 + 1]! + w.data[i * 4 + 2]! + w.data[i * 4 + 3]!;
          if (Math.abs(sum - 1) > 0.03) badWeightVerts++;
        }
      }

      if (prim.indices !== undefined) {
        const idx = readIndices(doc, prim.indices);
        const triCount = Math.floor(idx.length / 3);
        totalTris += triCount;
        for (let t = 0; t < triCount; t++) {
          const i0 = idx[t * 3]! * 3;
          const i1 = idx[t * 3 + 1]! * 3;
          const i2 = idx[t * 3 + 2]! * 3;
          const ax = pos.data[i1]! - pos.data[i0]!;
          const ay = pos.data[i1 + 1]! - pos.data[i0 + 1]!;
          const az = pos.data[i1 + 2]! - pos.data[i0 + 2]!;
          const bx = pos.data[i2]! - pos.data[i0]!;
          const by = pos.data[i2 + 1]! - pos.data[i0 + 1]!;
          const bz = pos.data[i2 + 2]! - pos.data[i0 + 2]!;
          const cx = ay * bz - az * by;
          const cy = az * bx - ax * bz;
          const cz = ax * by - ay * bx;
          const area = 0.5 * Math.hypot(cx, cy, cz);
          if (!Number.isFinite(area) || area < 1e-8) degenTris++;
        }
      }
    }
  }

  const clipNames = (doc.json.animations ?? []).map((a: any) => String(a.name).toLowerCase());
  const mats = doc.json.materials ?? [];
  const hasBaseColorMap = mats.some((m: any) => m.pbrMetallicRoughness?.baseColorTexture !== undefined);
  const hasNormalMap = mats.some((m: any) => m.normalTexture !== undefined);
  const hasOrmMap = mats.some((m: any) => m.pbrMetallicRoughness?.metallicRoughnessTexture !== undefined);
  const jointCount = (doc.json.skins?.[0]?.joints ?? []).length;

  return {
    totalTris,
    degenTris,
    nanVerts,
    badWeightVerts,
    minY,
    maxY,
    height: maxY - minY,
    hasWeights,
    hasJoints,
    jointCount,
    dracoCount,
    clipNames,
    hasBaseColorMap,
    hasNormalMap,
    hasOrmMap,
  };
}

const HERO_NPCS = [
  "npc-okafor",
  "npc-rourke",
  "npc-moss",
  "npc-wick",
  "npc-sable",
  "resistance-commander-rigged",
];

const BASE_HUMANS = ["resistance-human", "resistance-trooper"];
const REQUIRED_CLIPS = ["idle", "walk", "run", "aim", "talk"];

describe("Aegis character GLB asset integrity", () => {
  for (const name of HERO_NPCS) {
    it(`${name}.glb passes bounds, skinning, PBR, clip & budget checks`, () => {
      const r = inspectGlb(`${name}.glb`);
      expect(r.nanVerts).toBe(0);
      expect(r.degenTris).toBe(0);
      expect(r.totalTris).toBeGreaterThan(2000);
      expect(r.totalTris).toBeLessThan(25000);
      expect(r.height).toBeGreaterThan(1.55);
      expect(r.height).toBeLessThan(2.05);
      expect(Math.abs(r.minY)).toBeLessThan(0.05);
      expect(r.hasWeights).toBe(true);
      expect(r.hasJoints).toBe(true);
      expect(r.jointCount).toBe(19);
      expect(r.badWeightVerts).toBe(0);
      expect(r.hasBaseColorMap).toBe(true);
      expect(r.hasNormalMap).toBe(true);
      expect(r.hasOrmMap).toBe(true);
      for (const clip of REQUIRED_CLIPS) {
        expect(r.clipNames, `missing clip ${clip} on ${name}`).toContain(clip);
      }
    });

    const lod1File = name === "resistance-commander-rigged" ? "resistance-commander-lod1.glb" : `${name}-lod1.glb`;
    it(`${lod1File} passes LOD1 budget & skinning checks`, () => {
      const r = inspectGlb(lod1File);
      expect(r.nanVerts).toBe(0);
      expect(r.degenTris).toBe(0);
      expect(r.totalTris).toBeGreaterThan(1000);
      expect(r.totalTris).toBeLessThan(10000);
      expect(r.hasWeights).toBe(true);
      expect(r.hasJoints).toBe(true);
      expect(r.jointCount).toBe(19);
      expect(r.badWeightVerts).toBe(0);
      for (const clip of REQUIRED_CLIPS) {
        expect(r.clipNames).toContain(clip);
      }
    });
  }

  for (const name of BASE_HUMANS) {
    it(`${name}.glb and LOD1 pass topology, grounding, skinning & clip checks`, () => {
      const lod0 = inspectGlb(`${name}.glb`);
      expect(lod0.nanVerts).toBe(0);
      expect(lod0.totalTris).toBeGreaterThan(2000);
      expect(lod0.totalTris).toBeLessThan(25000);
      expect(lod0.height).toBeGreaterThan(1.55);
      expect(lod0.height).toBeLessThan(2.05);
      expect(Math.abs(lod0.minY)).toBeLessThan(0.06);
      expect(lod0.hasWeights).toBe(true);
      expect(lod0.hasJoints).toBe(true);
      expect(lod0.jointCount).toBe(19);
      expect(lod0.badWeightVerts).toBe(0);
      for (const clip of REQUIRED_CLIPS) {
        expect(lod0.clipNames).toContain(clip);
      }

      const lod1 = inspectGlb(`${name}-lod1.glb`);
      expect(lod1.nanVerts).toBe(0);
      expect(lod1.totalTris).toBeLessThan(10000);
      expect(lod1.badWeightVerts).toBe(0);
      for (const clip of REQUIRED_CLIPS) {
        expect(lod1.clipNames).toContain(clip);
      }
    });
  }

  it("aegis-drone.glb has clean geometry and valid bounds", () => {
    const r = inspectGlb("aegis-drone.glb");
    expect(r.nanVerts).toBe(0);
    expect(r.totalTris).toBeGreaterThan(500);
    expect(r.totalTris).toBeLessThan(25000);
  });
});
