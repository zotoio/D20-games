import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONAL_ASSETS, parseOptionalAssetManifest } from "../src/content/assets.ts";
import {
  enhanceDioramaGlbMaterials,
  findBrushableFringeNode,
  instantiateDioramaGlb,
  matchDioramaClipName,
} from "../src/render/optional-assets.ts";
import { terrainHeight, terrainZoneWeights } from "../src/world/terrain.ts";

describe("miniature coastal diorama terrain heightfield & zone blending", () => {
  it("slopes smoothly from elevated croft terrace down through pasture and dunes into coastal seabed", () => {
    const croftY = terrainHeight(0, -34);
    const pastureY = terrainHeight(0, -5);
    const beachY = terrainHeight(0, 7.5);
    const seaY = terrainHeight(0, 26);

    expect(croftY).toBeGreaterThan(pastureY);
    expect(pastureY).toBeGreaterThan(beachY);
    expect(beachY).toBeGreaterThan(seaY);
    expect(seaY).toBeLessThan(-1.0);
  });

  it("produces normalized multi-zone weights summing to 1 across all coastal biomes", () => {
    const samples: readonly [number, number][] = [
      [0, -34], // croft earth & turf
      [0, -6], // mossy pasture
      [14, 1.5], // dry coastal heather
      [0, 6.8], // dry golden sand
      [0, 13.2], // wet surf shoreline
    ];
    for (const [x, z] of samples) {
      const w = terrainZoneWeights(x, z);
      const sum = w.turf + w.heather + w.sand + w.wetSand + w.soil;
      expect(sum).toBeCloseTo(1, 5);
    }
    expect(terrainZoneWeights(0, -6).turf).toBeGreaterThan(0.5);
    expect(terrainZoneWeights(0, 6.8).sand).toBeGreaterThan(0.6);
    expect(terrainZoneWeights(0, 13.2).wetSand).toBeGreaterThan(0.8);
  });
});

describe("diorama GLB loader hooks (TRELLIS.2 + Blender 5.2.1 + SkinTokens)", () => {
  it("accepts all 6 canonical diorama GLB slots in OptionalAssetManifestSchema", () => {
    const parsed = parseOptionalAssetManifest({
      version: 1,
      models: {
        highlandCow: "../assets/models/highland-cow.glb",
        farmer: "../assets/models/farmer.glb",
        roboMower: "../assets/models/robo-mower.glb",
        seagull: "../assets/models/seagull.glb",
        coastalHut: "../assets/models/coastal-hut.glb",
        farmerBrush: "../assets/models/farmer-brush.glb",
      },
      textures: {},
      voices: {},
    });
    expect(parsed.models.highlandCow).toBe(DEFAULT_OPTIONAL_ASSETS.models.highlandCow);
    expect(parsed.models.farmer).toBe(DEFAULT_OPTIONAL_ASSETS.models.farmer);
    expect(parsed.models.roboMower).toBe(DEFAULT_OPTIONAL_ASSETS.models.roboMower);
    expect(parsed.models.seagull).toBe(DEFAULT_OPTIONAL_ASSETS.models.seagull);
    expect(parsed.models.coastalHut).toBe(DEFAULT_OPTIONAL_ASSETS.models.coastalHut);
    expect(parsed.models.farmerBrush).toBe(DEFAULT_OPTIONAL_ASSETS.models.farmerBrush);
  });

  it("maps animation clip names and binds Cow_Fringe_Brushable + PBR wool/eye/tin materials", () => {
    expect(matchDioramaClipName("Cow_Idle_Loop")).toBe("idle");
    expect(matchDioramaClipName("Cow_Walk_Cycle")).toBe("walk");
    expect(matchDioramaClipName("Rage_Charge_Gallop")).toBe("charge");
    expect(matchDioramaClipName("Brush_Snort_Happy")).toBe("brush");
    expect(matchDioramaClipName("Gull_Wing_Flap")).toBe("flap");

    // Build a synthetic rigged GLB hierarchy matching Blender 5.2.1 + SkinTokens naming
    const scene = new THREE.Group();
    const woolMat = new THREE.MeshStandardMaterial({ name: "Highland_Wool_Coat", roughness: 0.4, metalness: 0.2 });
    const eyeMat = new THREE.MeshStandardMaterial({ name: "Cow_Eye_Sclera", roughness: 0.5, metalness: 0.1 });
    const woolMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), woolMat);
    woolMesh.name = "Cow_Wool_Body";
    const eyeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), eyeMat);
    eyeMesh.name = "Cow_Eye_Left";
    const fringeNode = new THREE.Group();
    fringeNode.name = "Cow_Fringe_Brushable";
    scene.add(woolMesh, eyeMesh, fringeNode);

    const owned: { dispose(): void }[] = [];
    const idleClip = new THREE.AnimationClip("Idle", 1.0, []);
    const brushClip = new THREE.AnimationClip("Brush_Happy", 0.8, []);

    const inst = instantiateDioramaGlb({ scene, animations: [idleClip, brushClip] }, "highlandCow", owned);
    expect(findBrushableFringeNode(inst.root)).toBe(inst.fringeNode);
    expect(inst.fringeNode).not.toBeNull();
    expect(inst.mixer).not.toBeNull();
    expect(inst.actions.has("idle")).toBe(true);
    expect(inst.actions.has("brush")).toBe(true);

    // Verify tactile wool-felt MeshPhysicalMaterial sheen & glossy clearcoat eyes
    const clonedWool = inst.root.getObjectByName("Cow_Wool_Body") as THREE.Mesh;
    const clonedEye = inst.root.getObjectByName("Cow_Eye_Left") as THREE.Mesh;
    expect(clonedWool.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    const wMat = clonedWool.material as THREE.MeshPhysicalMaterial;
    expect(wMat.roughness).toBeGreaterThanOrEqual(0.92);
    expect(wMat.metalness).toBe(0);
    expect(wMat.sheen).toBeCloseTo(0.85, 2);

    expect(clonedEye.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    const eMat = clonedEye.material as THREE.MeshPhysicalMaterial;
    expect(eMat.roughness).toBeCloseTo(0.08, 2);
    expect(eMat.clearcoat).toBeCloseTo(1.0, 2);

    // Verify weathered-tin robotic mower metallic enhancement
    const mowerScene = new THREE.Group();
    const tinMat = new THREE.MeshStandardMaterial({ name: "Mower_Tin_Chassis", roughness: 0.9, metalness: 0.0 });
    const tinMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), tinMat);
    tinMesh.name = "RoboMower_Chassis";
    mowerScene.add(tinMesh);
    enhanceDioramaGlbMaterials(mowerScene, "roboMower", owned);
    expect(tinMat.metalness).toBeCloseTo(0.65, 2);
    expect(tinMat.roughness).toBeCloseTo(0.62, 2);

    inst.dispose();
    for (const item of owned) item.dispose();
  });
});
