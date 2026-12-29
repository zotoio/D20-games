import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONAL_ASSETS, parseOptionalAssetManifest } from "../src/content/assets.ts";
import { COW_KINDS, COWS } from "../src/content/cows.ts";
import { RIVAL_BULL_KINDS, RIVAL_BULLS } from "../src/content/threats.ts";
import {
  enhanceDioramaGlbMaterials,
  findBrushableFringeNode,
  instantiateDioramaGlb,
  matchDioramaClipName,
} from "../src/render/optional-assets.ts";
import {
  computeSlowMoTimeScale,
  computeTiltShiftProfile,
  quantizeAngle,
  quantizePhase,
  quantizeStopMotion,
  stepDampedSpring,
  STOP_MOTION,
} from "../src/render/stop-motion.ts";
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
      moos: {},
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
    expect(wMat.sheen).toBeGreaterThanOrEqual(0.85);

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

  it("clones wool materials per instance with natural Highland coat palettes (including dark-peat Barnacle, zero purple)", () => {
    const scene = new THREE.Group();
    const woolMat = new THREE.MeshStandardMaterial({ name: "Material_0", roughness: 0.7, metalness: 0.0 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), woolMat);
    mesh.name = "highland_cow_Mesh";
    scene.add(mesh);

    const owned: { dispose(): void }[] = [];
    const gingerDef = COWS[COW_KINDS[0]!];
    const bullDef = RIVAL_BULLS[RIVAL_BULL_KINDS[0]!];

    const gingerInst = instantiateDioramaGlb({ scene, animations: [] }, "highlandCow", owned, {
      sheenHex: 0xffe2b4,
      coatTintRgb: gingerDef.glbCoatTint,
      cloneMaterials: true,
    });
    const bullInst = instantiateDioramaGlb({ scene, animations: [] }, "highlandBull", owned, {
      sheenHex: 0x9c6a4e,
      coatTintRgb: bullDef.glbCoatTint,
      cloneMaterials: true,
    });

    const gingerMat = (gingerInst.root.getObjectByName("highland_cow_Mesh") as THREE.Mesh)
      .material as THREE.MeshPhysicalMaterial;
    const bullMat = (bullInst.root.getObjectByName("highland_cow_Mesh") as THREE.Mesh)
      .material as THREE.MeshPhysicalMaterial;

    // Cloned per-instance materials must be independent and keep natural warm Highland coat tints (R > B, zero purple!)
    expect(gingerMat).not.toBe(bullMat);
    expect(gingerMat.color.r).toBeGreaterThan(bullMat.color.r);
    expect(bullMat.color.r).toBeGreaterThan(bullMat.color.b);
    expect(bullMat.color.g).toBeGreaterThan(bullMat.color.b);

    // Verify every cow & rival bull table entry uses a natural warm Highland coat (never purple/burgundy!)
    for (const kind of COW_KINDS) {
      const c = COWS[kind];
      const r = (c.coatHex >> 16) & 255;
      const b = c.coatHex & 255;
      expect(r).toBeGreaterThan(b);
      expect(c.glbCoatTint[0]).toBeGreaterThanOrEqual(c.glbCoatTint[2] * 0.9);
    }
    for (const kind of RIVAL_BULL_KINDS) {
      const bull = RIVAL_BULLS[kind];
      const r = (bull.coatHex >> 16) & 255;
      const g = (bull.coatHex >> 8) & 255;
      const b = bull.coatHex & 255;
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThanOrEqual(b);
      expect(bull.glbCoatTint[0]).toBeGreaterThan(bull.glbCoatTint[2]);
    }

    gingerInst.dispose();
    bullInst.dispose();
    for (const item of owned) item.dispose();
  });
});

describe("hybrid stop-motion puppet cadence + locked 60 fps micro-detail math", () => {
  it("quantizes continuous time onto discrete ~12–14 Hz stop-motion frames with phase offsets", () => {
    const hz = STOP_MOTION.cowHz;
    expect(hz).toBeGreaterThanOrEqual(12);
    expect(hz).toBeLessThanOrEqual(15);

    // Samples within the same 1/12 s bucket map to the exact same stepped frame
    const tA = quantizeStopMotion(1.01, hz);
    const tB = quantizeStopMotion(1.05, hz);
    const tNext = quantizeStopMotion(1.12, hz);
    expect(tA).toBeCloseTo(tB, 6);
    expect(tNext).toBeGreaterThan(tA);
    expect(tNext - tA).toBeCloseTo(1 / hz, 5);

    // Phase and angle quantization produce tactile discrete puppet increments
    expect(quantizePhase(1.01, 2.5)).toBeCloseTo(quantizePhase(1.15, 2.5), 6);
    expect(quantizeAngle(0.01, 0.08)).toBe(0);
    expect(quantizeAngle(0.09, 0.08)).toBeCloseTo(0.08, 6);
  });

  it("drives silky 60 fps damped springs smoothly to target for Cow_Fringe_Brushable & brush strokes", () => {
    let pos = 0;
    let vel = 0;
    for (let i = 0; i < 60; i++) {
      const next = stepDampedSpring(pos, vel, 1.0, 90, 14, 1 / 60);
      pos = next.pos;
      vel = next.vel;
      expect(Number.isFinite(pos)).toBe(true);
      expect(Number.isFinite(vel)).toBe(true);
    }
    expect(pos).toBeGreaterThan(0.92);
    expect(pos).toBeLessThan(1.08);
    expect(Math.abs(vel)).toBeLessThan(0.5);
  });

  it("computes microsecond-feel bullet-time dilation (~0.18x) and eases smoothly back to 1.0x", () => {
    expect(computeSlowMoTimeScale(0, STOP_MOTION.slowMoDurationSec, STOP_MOTION.slowMoMinScale)).toBe(1);
    const deepImpact = computeSlowMoTimeScale(
      STOP_MOTION.slowMoDurationSec * 0.85,
      STOP_MOTION.slowMoDurationSec,
      STOP_MOTION.slowMoMinScale,
    );
    expect(deepImpact).toBeCloseTo(STOP_MOTION.slowMoMinScale, 3);

    const midRecovery = computeSlowMoTimeScale(
      STOP_MOTION.slowMoDurationSec * 0.2,
      STOP_MOTION.slowMoDurationSec,
      STOP_MOTION.slowMoMinScale,
    );
    expect(midRecovery).toBeGreaterThan(STOP_MOTION.slowMoMinScale);
    expect(midRecovery).toBeLessThan(1);
  });

  it("steps GLB AnimationMixer strictly on stop-motion tick boundaries via updateStepped", () => {
    const scene = new THREE.Group();
    const clip = new THREE.AnimationClip("Walk", 2.0, []);
    const owned: { dispose(): void }[] = [];
    const inst = instantiateDioramaGlb({ scene, animations: [clip] }, "highlandCow", owned);
    inst.playClip("walk");

    // 4 frames at 60 fps = 0.066s < 1/12s (0.0833s): mixer time should hold on frame 0
    for (let i = 0; i < 4; i++) inst.updateStepped(1 / 60, 12);
    expect(inst.mixer!.time).toBeCloseTo(0, 6);

    // 5th frame crosses 1/12s boundary -> advances by exactly 1/12s!
    inst.updateStepped(1 / 60, 12);
    expect(inst.mixer!.time).toBeCloseTo(1 / 12, 5);

    inst.dispose();
    for (const item of owned) item.dispose();
  });

  it("dials tilt-shift strongly up on wide shots, sweeps, and zooms while keeping hero cow close-ups crisp", () => {
    const cowCloseUp = computeTiltShiftProfile({
      nearestForwardSubjectDist: 2.1,
      cowCloseUp: 0.92,
      sweepEnergy: 0,
      zoomEnergy: 0,
      pitchRad: -0.1,
    });
    const wideCoastal = computeTiltShiftProfile({
      nearestForwardSubjectDist: 10.5,
      cowCloseUp: 0,
      sweepEnergy: 0,
      zoomEnergy: 0,
      pitchRad: -0.14,
    });
    const sweepingPan = computeTiltShiftProfile({
      nearestForwardSubjectDist: 6.5,
      cowCloseUp: 0,
      sweepEnergy: 0.95,
      zoomEnergy: 0,
      pitchRad: -0.12,
    });
    const zoomBurst = computeTiltShiftProfile({
      nearestForwardSubjectDist: 4.0,
      cowCloseUp: 0,
      sweepEnergy: 0,
      zoomEnergy: 0.95,
      pitchRad: -0.16,
    });

    // Hero cow close-up stays crisp & sharp across glossy wet eyes and brushable wool fringe
    expect(cowCloseUp.blurStrength).toBeLessThan(0.55);
    expect(cowCloseUp.bandHalfWidth).toBeGreaterThanOrEqual(0.32);

    // Wide establishing shots, sweeping pans, and zooms dial up a strong top/bottom miniature blur band
    expect(wideCoastal.blurStrength).toBeGreaterThanOrEqual(2.7);
    expect(wideCoastal.bandHalfWidth).toBeLessThanOrEqual(0.15);
    expect(sweepingPan.blurStrength).toBeGreaterThanOrEqual(2.6);
    expect(sweepingPan.bandHalfWidth).toBeLessThanOrEqual(0.15);
    expect(zoomBurst.blurStrength).toBeGreaterThanOrEqual(2.4);
    expect(zoomBurst.bandHalfWidth).toBeLessThanOrEqual(0.15);
  });
});
