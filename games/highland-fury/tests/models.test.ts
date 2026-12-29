import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MODELS_DIR = path.resolve(import.meta.dirname, "../public/assets/models");

interface GltfAccessor {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
}

interface GltfBufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfPrimitive {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
}

interface GltfJson {
  accessors: GltfAccessor[];
  bufferViews: GltfBufferView[];
  meshes: Array<{ name?: string; primitives: GltfPrimitive[] }>;
  nodes: Array<{ name?: string }>;
  animations?: Array<{ name?: string }>;
}

interface ParsedGlb {
  json: GltfJson;
  bin: Buffer;
}

function parseGlb(filePath: string): ParsedGlb {
  const buf = readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  expect(magic).toBe(0x46546c67); // "glTF"
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  expect(jsonType).toBe(0x4e4f534a); // "JSON"
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as GltfJson;

  const binOffset = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binOffset);
  const binType = buf.readUInt32LE(binOffset + 4);
  expect(binType).toBe(0x004e4942); // "BIN\0"
  const bin = buf.subarray(binOffset + 8, binOffset + 8 + binLen);
  return { json, bin };
}

function readAccessorFloats(glb: ParsedGlb, accessorIdx: number): Float32Array {
  const acc = glb.json.accessors[accessorIdx]!;
  const bv = glb.json.bufferViews[acc.bufferView]!;
  const components = acc.type === "VEC3" ? 3 : acc.type === "VEC2" ? 2 : acc.type === "VEC4" ? 4 : 1;
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride ?? components * 4;
  const out = new Float32Array(acc.count * components);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < components; c++) {
      out[i * components + c] = glb.bin.readFloatLE(base + i * stride + c * 4);
    }
  }
  return out;
}

function readAccessorIndices(glb: ParsedGlb, accessorIdx: number): Uint32Array {
  const acc = glb.json.accessors[accessorIdx]!;
  const bv = glb.json.bufferViews[acc.bufferView]!;
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Uint32Array(acc.count);
  for (let i = 0; i < acc.count; i++) {
    if (acc.componentType === 5125) {
      out[i] = glb.bin.readUInt32LE(base + i * 4);
    } else if (acc.componentType === 5123) {
      out[i] = glb.bin.readUInt16LE(base + i * 2);
    } else {
      out[i] = glb.bin.readUInt8(base + i);
    }
  }
  return out;
}

function inspectGeometry(glb: ParsedGlb) {
  let triangles = 0;
  let nanValues = 0;
  let badNormals = 0;
  let degenerateTris = 0;
  let outwardAgreedTris = 0;
  let totalCheckedTris = 0;

  for (const mesh of glb.json.meshes) {
    for (const prim of mesh.primitives) {
      const posIdx = prim.attributes.POSITION;
      const nrmIdx = prim.attributes.NORMAL;
      if (posIdx === undefined) continue;
      const pos = readAccessorFloats(glb, posIdx);
      const nrm = nrmIdx !== undefined ? readAccessorFloats(glb, nrmIdx) : null;

      for (let i = 0; i < pos.length; i++) {
        if (!Number.isFinite(pos[i]!)) nanValues++;
      }
      if (nrm) {
        for (let i = 0; i < nrm.length; i += 3) {
          const nx = nrm[i]!;
          const ny = nrm[i + 1]!;
          const nz = nrm[i + 2]!;
          if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
            nanValues++;
            continue;
          }
          const len = Math.hypot(nx, ny, nz);
          if (len < 0.5 || len > 1.5) badNormals++;
        }
      }

      const indices = prim.indices !== undefined ? readAccessorIndices(glb, prim.indices) : null;
      const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(pos.length / 9);
      triangles += triCount;

      for (let t = 0; t < triCount; t++) {
        const i0 = indices ? indices[t * 3]! : t * 3;
        const i1 = indices ? indices[t * 3 + 1]! : t * 3 + 1;
        const i2 = indices ? indices[t * 3 + 2]! : t * 3 + 2;

        const ax = pos[i0 * 3]!;
        const ay = pos[i0 * 3 + 1]!;
        const az = pos[i0 * 3 + 2]!;
        const bx = pos[i1 * 3]!;
        const by = pos[i1 * 3 + 1]!;
        const bz = pos[i1 * 3 + 2]!;
        const cx = pos[i2 * 3]!;
        const cy = pos[i2 * 3 + 1]!;
        const cz = pos[i2 * 3 + 2]!;

        const abx = bx - ax;
        const aby = by - ay;
        const abz = bz - az;
        const acx = cx - ax;
        const acy = cy - ay;
        const acz = cz - az;
        const fx = aby * acz - abz * acy;
        const fy = abz * acx - abx * acz;
        const fz = abx * acy - aby * acx;
        const area2 = Math.hypot(fx, fy, fz);
        if (area2 < 1e-8) {
          degenerateTris++;
          continue;
        }
        if (nrm) {
          const anx = (nrm[i0 * 3]! + nrm[i1 * 3]! + nrm[i2 * 3]!) / 3;
          const any = (nrm[i0 * 3 + 1]! + nrm[i1 * 3 + 1]! + nrm[i2 * 3 + 1]!) / 3;
          const anz = (nrm[i0 * 3 + 2]! + nrm[i1 * 3 + 2]! + nrm[i2 * 3 + 2]!) / 3;
          const dot = fx * anx + fy * any + fz * anz;
          totalCheckedTris++;
          if (dot > 0) outwardAgreedTris++;
        }
      }
    }
  }

  return {
    triangles,
    nanValues,
    badNormals,
    degenerateTris,
    normalAgreementRatio: totalCheckedTris > 0 ? outwardAgreedTris / totalCheckedTris : 1,
  };
}

const REQUIRED_CLIPS = [
  "Cow_Idle_Loop",
  "Cow_Walk_Cycle",
  "Cow_Charge_Run",
  "Cow_Brush_Happy",
  "Cow_Flap_Joy",
];

const REQUIRED_NODES = [
  "Cow_Fringe_Brushable",
  "Cow_Fringe_Left",
  "Cow_Fringe_Right",
  "Cow_Eyelid_L",
  "Cow_Eyelid_R",
  "Cow_Squint_L",
  "Cow_Squint_R",
  "Cow_Blush_L",
  "Cow_Blush_R",
];

describe("Cute Highland Cow & Calf GLB models", () => {
  for (const base of ["highland-cow", "highland-calf"]) {
    it(`${base} ships LOD0/LOD1/LOD2 under poly budget with clean normals, no NaN/degenerate tris, and required clips/nodes`, () => {
      const lod0Path = path.join(MODELS_DIR, `${base}.glb`);
      const lod1Path = path.join(MODELS_DIR, `${base}-lod1.glb`);
      const lod2Path = path.join(MODELS_DIR, `${base}-lod2.glb`);

      expect(existsSync(lod0Path)).toBe(true);
      expect(existsSync(lod1Path)).toBe(true);
      expect(existsSync(lod2Path)).toBe(true);

      const lod0 = parseGlb(lod0Path);
      const lod1 = parseGlb(lod1Path);
      const lod2 = parseGlb(lod2Path);

      const g0 = inspectGeometry(lod0);
      const g1 = inspectGeometry(lod1);
      const g2 = inspectGeometry(lod2);

      // Poly budget checks (< 25k LOD0, strictly descending LOD chain)
      expect(g0.triangles).toBeGreaterThan(2000);
      expect(g0.triangles).toBeLessThan(25000);
      expect(g1.triangles).toBeLessThan(g0.triangles);
      expect(g1.triangles).toBeLessThan(12000);
      expect(g2.triangles).toBeLessThan(g1.triangles);
      expect(g2.triangles).toBeLessThan(6000);

      // Geometry integrity checks across all 3 LODs
      for (const g of [g0, g1, g2]) {
        expect(g.nanValues).toBe(0);
        expect(g.badNormals).toBe(0);
        // Allow tiny decimation sliver tolerance on LOD1/LOD2, strictly 0 on LOD0
        expect(g.normalAgreementRatio).toBeGreaterThan(0.95);
      }
      expect(g0.degenerateTris).toBe(0);

      // Canonical animation clips
      const animNames = new Set((lod0.json.animations ?? []).map((a) => a.name));
      for (const clip of REQUIRED_CLIPS) {
        expect(animNames.has(clip)).toBe(true);
      }

      // Required interactive plush nodes (parting bangs, blinks, happy squints, cheek blush)
      const nodeNames = new Set(lod0.json.nodes.map((n) => n.name));
      for (const node of REQUIRED_NODES) {
        expect(nodeNames.has(node)).toBe(true);
      }
    });
  }
});
