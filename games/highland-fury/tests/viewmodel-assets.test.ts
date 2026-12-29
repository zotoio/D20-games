import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: "SCALAR" | "VEC2" | "VEC3" | "VEC4" | "MAT4";
}

interface GltfJson {
  nodes?: { name?: string }[];
  meshes?: {
    name?: string;
    primitives: {
      attributes: Record<string, number>;
      indices?: number;
    }[];
  }[];
  accessors?: GltfAccessor[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number }[];
}

function parseGlb(filePath: string): { json: GltfJson; bin: DataView } {
  const buf = readFileSync(filePath);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  expect(view.getUint32(0, true)).toBe(0x46546c67); // "glTF"
  expect(view.getUint32(4, true)).toBe(2);
  let offset = 12;
  let json: GltfJson | null = null;
  let bin = new DataView(new ArrayBuffer(0));
  while (offset < buf.byteLength) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    if (chunkType === 0x4e4f534a) {
      json = JSON.parse(buf.subarray(dataStart, dataStart + chunkLen).toString("utf8")) as GltfJson;
    } else if (chunkType === 0x004e4942) {
      bin = new DataView(buf.buffer, buf.byteOffset + dataStart, chunkLen);
    }
    offset = dataStart + chunkLen;
  }
  expect(json).not.toBeNull();
  return { json: json!, bin };
}

function readVec3(json: GltfJson, bin: DataView, accessorIdx: number): Float32Array {
  const acc = json.accessors![accessorIdx]!;
  const bv = json.bufferViews![acc.bufferView!]!;
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Float32Array(acc.count * 3);
  for (let i = 0; i < acc.count * 3; i++) {
    out[i] = bin.getFloat32(base + i * 4, true);
  }
  return out;
}

function readIndices(json: GltfJson, bin: DataView, accessorIdx: number): Uint32Array {
  const acc = json.accessors![accessorIdx]!;
  const bv = json.bufferViews![acc.bufferView!]!;
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Uint32Array(acc.count);
  for (let i = 0; i < acc.count; i++) {
    if (acc.componentType === 5123) out[i] = bin.getUint16(base + i * 2, true);
    else if (acc.componentType === 5125) out[i] = bin.getUint32(base + i * 4, true);
    else out[i] = bin.getUint8(base + i);
  }
  return out;
}

function validateGlb(filePath: string, requiredNodes: string[], maxTris: number): number {
  const { json, bin } = parseGlb(filePath);
  const nodeNames = new Set((json.nodes ?? []).map((n) => n.name ?? ""));
  for (const req of requiredNodes) {
    expect(nodeNames.has(req), `${path.basename(filePath)} missing node ${req}`).toBe(true);
  }

  let totalTris = 0;
  let degenerateTris = 0;
  let nonFiniteCount = 0;
  let badNormals = 0;

  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives) {
      const posIdx = prim.attributes.POSITION;
      expect(posIdx, `${path.basename(filePath)} primitive missing POSITION`).toBeDefined();
      const pos = readVec3(json, bin, posIdx!);
      for (let i = 0; i < pos.length; i++) {
        if (!Number.isFinite(pos[i])) nonFiniteCount++;
      }

      const normIdx = prim.attributes.NORMAL;
      expect(normIdx, `${path.basename(filePath)} primitive missing NORMAL`).toBeDefined();
      const norm = readVec3(json, bin, normIdx!);
      for (let i = 0; i < norm.length; i += 3) {
        const len = Math.hypot(norm[i]!, norm[i + 1]!, norm[i + 2]!);
        if (!Number.isFinite(len) || len < 0.85 || len > 1.15) badNormals++;
      }

      if (prim.indices !== undefined) {
        const idx = readIndices(json, bin, prim.indices);
        const triCount = Math.floor(idx.length / 3);
        totalTris += triCount;
        for (let t = 0; t < triCount; t++) {
          const i0 = idx[t * 3]! * 3;
          const i1 = idx[t * 3 + 1]! * 3;
          const i2 = idx[t * 3 + 2]! * 3;
          const ux = pos[i1]! - pos[i0]!, uy = pos[i1 + 1]! - pos[i0 + 1]!, uz = pos[i1 + 2]! - pos[i0 + 2]!;
          const vx = pos[i2]! - pos[i0]!, vy = pos[i2 + 1]! - pos[i0 + 1]!, vz = pos[i2 + 2]! - pos[i0 + 2]!;
          const cx = uy * vz - uz * vy;
          const cy = uz * vx - ux * vz;
          const cz = ux * vy - uy * vx;
          if (cx * cx + cy * cy + cz * cz < 1e-18) degenerateTris++;
        }
      }
    }
  }

  expect(nonFiniteCount, `${path.basename(filePath)} has NaN/Inf positions`).toBe(0);
  expect(badNormals, `${path.basename(filePath)} has unnormalized/NaN normals`).toBe(0);
  expect(degenerateTris, `${path.basename(filePath)} has degenerate triangles`).toBe(0);
  expect(totalTris, `${path.basename(filePath)} exceeds tri budget ${maxTris}`).toBeGreaterThan(0);
  expect(totalTris, `${path.basename(filePath)} exceeds tri budget ${maxTris}`).toBeLessThanOrEqual(maxTris);
  return totalTris;
}

const MODELS_DIR = path.resolve(import.meta.dirname, "../public/assets/models");

describe("Highland Fury hero viewmodel GLB assets", () => {
  it("validates Ultra hands, brushes, and forage stay under 30k total tris with clean geometry", () => {
    const hands = validateGlb(path.join(MODELS_DIR, "fp-hands.glb"), ["Hand_Left", "Hand_Right"], 18000);
    const boar = validateGlb(path.join(MODELS_DIR, "fp-brush-boar.glb"), ["Brush_Boar_Body", "BristleBed"], 10000);
    const amber = validateGlb(path.join(MODELS_DIR, "fp-brush-amber.glb"), ["Brush_Amber_Body", "BristleBed"], 10000);
    const kelp = validateGlb(path.join(MODELS_DIR, "fp-brush-kelp.glb"), ["Brush_Kelp_Body", "BristleBed"], 10000);
    validateGlb(path.join(MODELS_DIR, "fp-forage.glb"), ["Forage_goldenSeed"], 10000);
    expect(hands + Math.max(boar, amber, kelp)).toBeLessThanOrEqual(30000);
  });

  it("validates LOD variants are strictly lighter than Ultra", () => {
    const handsUltra = validateGlb(path.join(MODELS_DIR, "fp-hands.glb"), ["Hand_Left", "Hand_Right"], 18000);
    const handsLod = validateGlb(path.join(MODELS_DIR, "fp-hands-lod.glb"), ["Hand_Left", "Hand_Right"], 8000);
    expect(handsLod).toBeLessThan(handsUltra);
    validateGlb(path.join(MODELS_DIR, "fp-brush-boar-lod.glb"), ["Brush_Boar_Body", "BristleBed"], 4000);
    validateGlb(path.join(MODELS_DIR, "fp-brush-amber-lod.glb"), ["Brush_Amber_Body", "BristleBed"], 4000);
    validateGlb(path.join(MODELS_DIR, "fp-brush-kelp-lod.glb"), ["Brush_Kelp_Body", "BristleBed"], 4000);
    validateGlb(path.join(MODELS_DIR, "fp-forage-lod.glb"), ["Forage_goldenSeed"], 5000);
  });
});
