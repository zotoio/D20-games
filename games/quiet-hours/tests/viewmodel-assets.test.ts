import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
}

interface GltfJson {
  nodes?: { name?: string }[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  accessors?: GltfAccessor[];
  bufferViews?: { byteOffset?: number; byteLength: number }[];
}

function validateGlb(filePath: string, requiredNodes: string[], maxTris: number): number {
  const buf = readFileSync(filePath);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  expect(view.getUint32(0, true)).toBe(0x46546c67);
  expect(view.getUint32(4, true)).toBe(2);
  let offset = 12;
  let json: GltfJson | null = null;
  let bin = new DataView(new ArrayBuffer(0));
  while (offset < buf.byteLength) {
    const len = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    if (type === 0x4e4f534a) json = JSON.parse(buf.subarray(offset + 8, offset + 8 + len).toString("utf8")) as GltfJson;
    else if (type === 0x004e4942) bin = new DataView(buf.buffer, buf.byteOffset + offset + 8, len);
    offset += 8 + len;
  }
  const names = new Set((json?.nodes ?? []).map((n) => n.name ?? ""));
  for (const r of requiredNodes) expect(names.has(r), `${path.basename(filePath)} missing ${r}`).toBe(true);

  let tris = 0;
  let bad = 0;
  for (const m of json?.meshes ?? []) {
    for (const p of m.primitives) {
      const pa = json!.accessors![p.attributes.POSITION!]!;
      const pbv = json!.bufferViews![pa.bufferView!]!;
      const pbase = (pbv.byteOffset ?? 0) + (pa.byteOffset ?? 0);
      const pos = new Float32Array(pa.count * 3);
      for (let i = 0; i < pos.length; i++) {
        pos[i] = bin.getFloat32(pbase + i * 4, true);
        if (!Number.isFinite(pos[i])) bad++;
      }
      const na = json!.accessors![p.attributes.NORMAL!]!;
      const nbv = json!.bufferViews![na.bufferView!]!;
      const nbase = (nbv.byteOffset ?? 0) + (na.byteOffset ?? 0);
      for (let i = 0; i < na.count; i++) {
        const nx = bin.getFloat32(nbase + i * 12, true);
        const ny = bin.getFloat32(nbase + i * 12 + 4, true);
        const nz = bin.getFloat32(nbase + i * 12 + 8, true);
        const len = Math.hypot(nx, ny, nz);
        if (!Number.isFinite(len) || len < 0.85 || len > 1.15) bad++;
      }
      if (p.indices !== undefined) {
        const ia = json!.accessors![p.indices]!;
        const ibv = json!.bufferViews![ia.bufferView!]!;
        const ibase = (ibv.byteOffset ?? 0) + (ia.byteOffset ?? 0);
        const readIdx = (k: number) => ia.componentType === 5123 ? bin.getUint16(ibase + k * 2, true) : bin.getUint32(ibase + k * 4, true);
        const count = Math.floor(ia.count / 3);
        tris += count;
        for (let t = 0; t < count; t++) {
          const i0 = readIdx(t * 3) * 3;
          const i1 = readIdx(t * 3 + 1) * 3;
          const i2 = readIdx(t * 3 + 2) * 3;
          const ux = pos[i1]! - pos[i0]!, uy = pos[i1 + 1]! - pos[i0 + 1]!, uz = pos[i1 + 2]! - pos[i0 + 2]!;
          const vx = pos[i2]! - pos[i0]!, vy = pos[i2 + 1]! - pos[i0 + 1]!, vz = pos[i2 + 2]! - pos[i0 + 2]!;
          const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
          if (cx * cx + cy * cy + cz * cz < 1e-18) bad++;
        }
      }
    }
  }
  expect(bad, `${path.basename(filePath)} geometry issues`).toBe(0);
  expect(tris).toBeGreaterThan(0);
  expect(tris).toBeLessThanOrEqual(maxTris);
  return tris;
}

const MODELS_DIR = path.resolve(import.meta.dirname, "../public/assets/models");

describe("Quiet Hours hero viewmodel GLB assets", () => {
  it("validates Mara's hands, brass lantern, and charcoal pencil under 30k combined tris", () => {
    const hands = validateGlb(path.join(MODELS_DIR, "fp-mara-hands.glb"), ["Hand_Left", "Hand_Right"], 16000);
    const lantern = validateGlb(path.join(MODELS_DIR, "fp-brass-lantern.glb"), ["Lantern_Frame", "Lantern_Glass", "flameCore"], 12000);
    const pencil = validateGlb(path.join(MODELS_DIR, "fp-charcoal-pencil.glb"), ["Charcoal_Pencil"], 5000);
    expect(hands + lantern + pencil).toBeLessThanOrEqual(30000);
  });

  it("keeps the lantern grip trim at the wrist instead of clipping the palm", () => {
    const rig = readFileSync(path.resolve(import.meta.dirname, "../src/render/fp-rig.ts"), "utf8");
    expect(rig).toContain("HAND_KEEP_Z = 0.02");
    expect(rig).toContain("hideForearmSleeve");
    expect(rig).toContain("tintWristAsSkin");
    expect(rig).not.toContain("fadeWristOffFrame");
    expect(rig).toContain("makeWristHint");
    expect(rig).toContain("LANTERN_GRIP_ROT");
    expect(rig).toContain("LANTERN_GRIP_ROT_PORTRAIT");
    expect(rig).toContain("LANTERN_GRIP_POS");
    expect(rig).toContain("LANTERN_GRIP_POS_PORTRAIT");
    expect(rig).toContain("LEFT_PIVOT_ROT");
    expect(rig).toContain("const LANTERN_GRIP_POS: readonly [number, number, number] = [0.0, -0.004, 0.004]");
    expect(rig).toContain("const LANTERN_GRIP_ROT: readonly [number, number, number] = [0.08, 1.5, -0.1]");
    expect(rig).toContain("LANTERN_GRIP_SCALE");
    expect(rig).toContain("leftHandGlb.scale.setScalar(gripScale)");
    expect(rig).toContain("lanternSwing.add(leftHandMount)");
    expect(rig).toContain("isWristPrimitive");
    expect(rig).toContain('meshName.endsWith("_palm_2")');
    expect(rig).toContain("sourceMat");
    expect(rig).not.toContain("trimForearm(l, -0.045)");
    expect(rig).not.toContain("-Math.PI / 2");
  });

  it("validates LOD assets are strictly lighter than Ultra", () => {
    expect(validateGlb(path.join(MODELS_DIR, "fp-mara-hands-lod.glb"), ["Hand_Left", "Hand_Right"], 6000))
      .toBeLessThan(validateGlb(path.join(MODELS_DIR, "fp-mara-hands.glb"), ["Hand_Left", "Hand_Right"], 16000));
    expect(validateGlb(path.join(MODELS_DIR, "fp-brass-lantern-lod.glb"), ["Lantern_Frame", "Lantern_Glass", "flameCore"], 5000))
      .toBeLessThan(validateGlb(path.join(MODELS_DIR, "fp-brass-lantern.glb"), ["Lantern_Frame", "Lantern_Glass", "flameCore"], 12000));
    expect(validateGlb(path.join(MODELS_DIR, "fp-charcoal-pencil-lod.glb"), ["Charcoal_Pencil"], 2000))
      .toBeLessThan(validateGlb(path.join(MODELS_DIR, "fp-charcoal-pencil.glb"), ["Charcoal_Pencil"], 5000));
  });
});
