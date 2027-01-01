import { warmupRenderer } from "@demos/render";
import { loadHighlandRock } from "./treegen-rocks.ts";
import { loadHighlandLandMaps } from "./land-maps.ts";
import * as THREE from "three";
import { COW_KINDS, COWS, type CowKind } from "../content/cows.ts";
import { FOODS, type FoodKind } from "../content/foods.ts";
import { PALETTE } from "../content/palette.ts";
import { RULES } from "../content/rules.ts";
import type { Chapter } from "../content/story.ts";
import {
  MOWERS,
  OBSTACLES,
  RIVAL_BULL_KINDS,
  RIVAL_BULLS,
  RIVAL_FARMERS,
  type MowerKind,
  type ObstacleKind,
  type RivalBullKind,
  type RivalFarmerKind,
} from "../content/threats.ts";
import {
  BRUSHES,
  JUDGE_BOSS,
  WEIRD_ANOMALIES,
  type BrushKind,
  type MutationKind,
  type WeirdAnomalyKind,
} from "../content/weird.ts";
import type { CoastLayout } from "../world/coast.ts";
import { terrainHeight } from "../world/terrain.ts";
import { FirstPersonViewModel } from "./viewmodel.ts";
import {
  buildCoastalCroftHut,
  buildCoastalHeadlands,
  buildDioramaTerrain,
  buildDriftingWoolClouds,
  buildFloatingTeacupLighthouse,
  buildInstancedCoastalFoliage,
  buildRollingOcean,
  type DriftingCloudEntry,
  type FoliageHandle,
  MiniatureTiltShiftPass,
  syncTiltShiftToDrawingBuffer,
  type OceanHandle,
  setupCoastalSkyAndEnv,
  type TeacupLighthouseHandle,
} from "./environment.ts";
import { buildHighlandHairCoat, type HighlandHairCoatHandle } from "./hair-coat.ts";
import {
  attachOptionalCowGlb,
  buildHighlandCowRig,
  updateHighlandCowRig,
  type HighlandCowRig,
} from "./highland-cow.ts";
import { MicroDetailSystem } from "./micro-detail.ts";
import {
  type DioramaGlbInstance,
  instantiateDioramaGlb,
  type LoadedOptionalAssets,
} from "./optional-assets.ts";
import {
  computeTiltShiftProfile,
  quantizeAngle,
  quantizePhase,
  quantizeStopMotion,
  stepDampedSpring,
  STOP_MOTION,
} from "./stop-motion.ts";
import {
  createBrushedBrassRoughnessTexture,
  createBrushedBrassTexture,
  createContactAoTexture,
  createDriftwoodNormalTexture,
  createDriftwoodTexture,
  createFairSignTexture,
  createKnitTexture,
  createScarredPeatTexture,
  createShingleNormalTexture,
  createShingleTexture,
  createTagTexture,
  createTartanFabricTexture,
  createTinNormalTexture,
  createTinRoughnessTexture,
  createTinTexture,
  createScorecardTexture,
  createTurfTexture,
  createWoolBumpTexture,
  createWoolNormalTexture,
  createWoolTexture,
} from "./textures.ts";

export type BurstKind = "wool" | "bolts" | "dust" | "feathers" | "splinters" | "petals";

/** Read-only frame snapshot rendered by the wool-felt / stop-motion 3D diorama stage. */
export interface StageSnapshot {
  readonly elapsed: number;
  /** Unscaled 60 fps wall-clock render time (keeps camera, springs, wool-fringe & atmosphere silky at 60 fps even during slow-mo!). */
  readonly renderTime: number;
  readonly chapter: Chapter;
  readonly gateOpen: boolean;
  readonly tideZ: number;
  readonly tideRising: boolean;
  readonly centralHp: number;
  readonly activeBrush: BrushKind;
  readonly activeAnomaly: WeirdAnomalyKind | null;
  readonly endlessWave: number;
  readonly reducedMotion: boolean;
  /** Damped micro-shake amplitude (metres) triggered on heavy impacts; ignored when reducedMotion is true. */
  readonly shakeIntensity: number;
  /** Active bullet-time scale (`1.0` normal, dips to `~0.18` on Rage Charge slam); renders at locked 60 fps. */
  readonly slowMoTimeScale: number;
  /** Optional world-space focus point for subtle 60 fps macro camera lean-in during a slow-mo impact burst. */
  readonly slowMoFocus: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly intensity: number;
  } | null;
  readonly player: {
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly pitch: number;
    readonly anger: number;
    readonly calm: boolean;
    readonly carryingFood: readonly FoodKind[];
    readonly carryingSeeds: number;
    readonly dashTimer: number;
    readonly rageTimer: number;
    readonly brushSwingTimer: number;
    readonly invulnTimer: number;
    readonly hopPhase: number;
  };
  readonly cows: readonly {
    readonly kind: CowKind;
    readonly displayName?: string;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly hunger: number;
    readonly groomed: number;
    readonly friendliness: number;
    readonly fairValue: number;
    readonly state: "graze" | "chasing" | "escort" | "departed" | "lost";
    readonly snortTimer: number;
    readonly happyTimer: number;
    readonly headTilt: number;
    readonly bobPhase: number;
    readonly mutations: readonly MutationKind[];
    readonly staticChargeTimer: number;
    readonly mooChorusTimer: number;
    readonly hoverY: number;
    readonly puffScale?: number;
    readonly glamourTier?: "none" | "shades" | "crown";
  }[];
  readonly foods: readonly {
    readonly id: number;
    readonly kind: FoodKind;
    readonly x: number;
    readonly z: number;
    readonly age: number;
  }[];
  readonly seeds: readonly {
    readonly id: number;
    readonly x: number;
    readonly z: number;
    readonly age: number;
  }[];
  readonly patches: readonly {
    readonly id: number;
    readonly x: number;
    readonly z: number;
    readonly state: "damaged" | "restored";
    readonly bloom: number;
  }[];
  readonly obstacles: readonly {
    readonly id: number;
    readonly kind: ObstacleKind;
    readonly x: number;
    readonly z: number;
    readonly broken: boolean;
  }[];
  readonly mowers: readonly {
    readonly id: number;
    readonly kind: MowerKind;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly hp: number;
    readonly spinPhase: number;
    readonly knockTimer: number;
    readonly actionTimer: number;
  }[];
  readonly driftBuoys: readonly {
    readonly id: number;
    readonly x: number;
    readonly z: number;
    readonly rollPhase: number;
  }[];
  readonly tapeRibbons: readonly {
    readonly id: number;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
  }[];
  readonly judgeBoss: {
    readonly active: boolean;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly springs: number;
    readonly maxSprings: number;
    readonly spotlightYaw: number;
    readonly dazzledTimer: number;
    readonly hitFlashTimer: number;
    readonly orbitPhase: number;
  };
  readonly seagulls: readonly {
    readonly id: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
    readonly state: "patrol" | "swoop" | "flee" | "squadron";
    readonly wingPhase: number;
    readonly carriedFood: FoodKind | null;
  }[];
  readonly rivalFarmers: readonly {
    readonly kind: RivalFarmerKind;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly state: "hidden" | "forage" | "aim";
    readonly aimTimer: number;
    readonly aimYaw: number;
    readonly aimLocked: boolean;
    readonly blastFlashTimer: number;
    readonly blastYaw: number;
    readonly bobPhase: number;
  }[];
  readonly rivalBull: {
    readonly kind: RivalBullKind;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly state: "hidden" | "prowl" | "telegraph" | "charge" | "dizzy";
    readonly timer: number;
    readonly targetX: number;
    readonly targetZ: number;
    readonly bobPhase: number;
  };
  /** Optional guidance woolly outline pulse around the current tutorial world target. */
  readonly guidanceTarget?: {
    readonly x: number;
    readonly z: number;
    readonly radius?: number;
    readonly color?: number;
  } | null;
}

interface MowerRig {
  readonly root: THREE.Group;
  readonly proceduralGroup: THREE.Group;
  readonly leafBlowerGroup: THREE.Group;
  readonly leafWindCone: THREE.Mesh;
  readonly hedgeShearsGroup: THREE.Group;
  readonly shearLeftBlade: THREE.Mesh;
  readonly shearRightBlade: THREE.Mesh;
  readonly body: THREE.Mesh;
  readonly bodyMat: THREE.MeshStandardMaterial;
  readonly blade: THREE.Mesh;
  readonly wheels: readonly THREE.Mesh[];
  readonly dustPuffs: readonly THREE.Mesh[];
  readonly beacon: THREE.Mesh;
  glbInstance: DioramaGlbInstance | null;
}

interface FarmerRig {
  readonly root: THREE.Group;
  readonly bodyGroup: THREE.Group;
  readonly proceduralGroup: THREE.Group;
  readonly coneGroup: THREE.Group;
  readonly coneMat: THREE.MeshBasicMaterial;
  readonly blastGroup: THREE.Group;
  readonly warnSprite: THREE.Sprite;
  glbInstance: DioramaGlbInstance | null;
}

interface GullRig {
  readonly root: THREE.Group;
  readonly proceduralGroup: THREE.Group;
  readonly leftWing: THREE.Mesh;
  readonly rightWing: THREE.Mesh;
  readonly grassTuft: THREE.Mesh;
  glbInstance: DioramaGlbInstance | null;
}

interface PatchRig {
  readonly root: THREE.Group;
  readonly scarMesh: THREE.Mesh;
  readonly bloomGroup: THREE.Group;
}

interface ParticleSlot {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.MeshStandardMaterial;
  active: boolean;
  kind: BurstKind;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinZ: number;
  gravity: number;
  drag: number;
  life: number;
  maxLife: number;
  baseScale: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  maxOpacity: number;
}

/**
 * Handcrafted miniature coastal diorama 3D stage for Highland Fury (`org1.jpg` aesthetic):
 * - Contoured pasture-to-beach terrain with multi-zone vertex/canvas PBR blending
 * - Atmospheric coastal sky dome + PMREM environment map + warm golden `PCFSoftShadowMap` sunlight
 * - Animated rolling whitecap coastal ocean surf shader tied to the tide cycle
 * - High-density instanced 3D swaying sea-grass, tufted wool-felt moss cushions, wildflowers & beach pebbles
 * - `MeshPhysicalMaterial` needle-felted wool sheen + glossy catchlight eyes + weathered riveted-tin mowers
 * - Optional TRELLIS.2 + Blender 5.2.1 + SkinTokens rigged GLB loader with `AnimationMixer` & `Cow_Fringe_Brushable`
 * - Subtle motion-safe miniature diorama tilt-shift DOF pass (disabled when `reducedMotion` is active)
 */
export class HighlandStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(66, 16 / 9, 0.08, 260);
  private readonly owned: { dispose(): void }[] = [];

  private readonly sunLight: THREE.DirectionalLight;
  private readonly sunTarget = new THREE.Object3D();
  private readonly ocean: OceanHandle;
  private readonly foliage: FoliageHandle;
  private readonly microDetail: MicroDetailSystem;
  private readonly tiltShift: MiniatureTiltShiftPass | null;
  private readonly particles: ParticleSlot[] = [];
  private particleWoolGeo!: THREE.BufferGeometry;
  private particleShardGeo!: THREE.BufferGeometry;
  private particleCursor = 0;
  private lastRenderElapsed = 0;
  private lastSceneCalls = 0;
  private lastSlowMoScale = 1;
  private brushSpringPos = 0;
  private brushSpringVel = 0;
  private macroFocusStrength = 0;
  private hasCamHistory = false;
  private lastCamX = 0;
  private lastCamZ = 0;
  private lastCamYaw = 0;
  private lastCamPitch = 0;
  private lastCamFov = 66;
  private sweepEnergy = 0;
  private zoomEnergy = 0;
  private tiltShiftFocusY = 0.46;
  private tiltShiftStrength = 1.55;
  private tiltShiftBandHalfWidth = 0.18;

  private driftMatRef: THREE.MeshStandardMaterial | null = null;
  private optionalAssetsRef: LoadedOptionalAssets | null = null;
  private readonly glbInstances: DioramaGlbInstance[] = [];
  private readonly hutContainers: { root: THREE.Group; procedural: THREE.Group; width: number }[] = [];
  private readonly brushMeshGroup: THREE.Group;
  private readonly brushStaticGroup: THREE.Group;
  private readonly brushKelpGroup: THREE.Group;

  private readonly centralRing: THREE.Mesh;
  private readonly centralFlowers: THREE.Group;
  private readonly handsGroup: THREE.Group;
  private readonly brushPivot: THREE.Group;
  private readonly viewModel: FirstPersonViewModel;
  private readonly handFoodMeshes: THREE.Mesh[] = [];
  private readonly handFoodMats: THREE.MeshStandardMaterial[] = [];
  private readonly handSeedMeshes: THREE.Mesh[] = [];

  private readonly cowRigs: HighlandCowRig[] = [];
  private readonly mowerPool: MowerRig[] = [];
  private readonly farmerRigs: FarmerRig[] = [];
  private readonly gullRigs: GullRig[] = [];
  private readonly foodPool: { group: THREE.Group; base: THREE.Mesh; mat: THREE.MeshStandardMaterial }[] = [];
  private readonly seedPool: THREE.Group[] = [];
  private readonly patchPool: PatchRig[] = [];
  private readonly obstacleMeshes: THREE.Group[] = [];
  private readonly treegenRocks: THREE.Mesh[] = [];
  private treegenRocksReady = false;
  private treegenRocksPromise: Promise<void> | null = null;
  private terrainMesh: THREE.Mesh | null = null;
  private readonly turfMapped: THREE.MeshStandardMaterial[] = [];
  private readonly driftBuoyPool: THREE.Group[] = [];
  private readonly tapeRibbonPool: THREE.Group[] = [];

  private readonly bossRoot: THREE.Group;
  private readonly bossTurret: THREE.Group;
  private readonly bossHatGroup: THREE.Group;
  private readonly bossMonocleGroup: THREE.Group;
  private readonly bossScorecards: { group: THREE.Group; life: number; maxLife: number; velY: number; rotZ: number }[] = [];
  private bossScorecardCursor = 0;
  private bossTrumpetTimer = 2.8;
  private readonly bossSprings: THREE.Mesh[] = [];
  private readonly bossWheels: THREE.Object3D[] = [];
  private readonly bossBrassMat: THREE.MeshStandardMaterial;
  private readonly bossDazzleRing: THREE.Mesh;
  private readonly driftingClouds: DriftingCloudEntry[] = [];
  private readonly teacupLighthouse: TeacupLighthouseHandle;
  private readonly stoneEyelids: THREE.Mesh[] = [];
  private stoneBlinkTimer = 0;
  private nextAmbientBlink = 5.5;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pickNdc = new THREE.Vector2();
  private readonly baseFogColor = new THREE.Color(0xcfdad6);
  private readonly tempFogColor = new THREE.Color();
  private qualityFogScale = 1;
  private qualityPostScale = 1;
  private qualityParticleScale = 1;

  private readonly bullDef = RIVAL_BULLS[RIVAL_BULL_KINDS[0]!];
  private readonly bullRoot: THREE.Group;
  private readonly bullHairCoat: HighlandHairCoatHandle;
  private readonly brushTargetRing: THREE.Mesh;
  private readonly brushTargetMat: THREE.MeshBasicMaterial;
  private readonly bullScaleGroup: THREE.Group;
  private readonly bullProceduralGroup: THREE.Group;
  private readonly bullHead: THREE.Group;
  private readonly bullLegs: THREE.Group[] = [];
  private bullGlbPivot: THREE.Group | null = null;
  private bullGlbInstance: DioramaGlbInstance | null = null;
  private readonly bullTelegraphGroup: THREE.Group;
  private readonly bullTelegraphDashes: THREE.Mesh[] = [];
  private readonly bullDizzyGroup: THREE.Group;

  private readonly gateBanner: THREE.Sprite;
  private readonly truckGroup: THREE.Group;
  private readonly goldenBell: THREE.Group;
  private readonly guidanceBeacon: THREE.Group;
  private readonly guidanceRingMat: THREE.MeshBasicMaterial;
  private readonly guidanceArrow: THREE.Mesh;
  private readonly guidanceArrowMat: THREE.MeshBasicMaterial;

  constructor(renderer: THREE.WebGLRenderer, layout: CoastLayout) {
    this.renderer = renderer;
    this.scene.background = new THREE.Color(0x9fb8c6);
    this.scene.fog = new THREE.FogExp2(0xcfdad6, 0.0068);
    this.camera.rotation.order = "YXZ";

    // 1. Atmospheric coastal sky dome + PMREM environment map (`org1.jpg` sunlit marine sky!)
    setupCoastalSkyAndEnv(renderer, this.scene, layout.seed, this.owned);

    // 2. Photographic golden-hour coastal directional sunlight (`PCFSoftShadowMap`) + cool marine sky fill + warm wool rim backlight
    this.sunLight = new THREE.DirectionalLight(0xffe4b2, 2.45);
    this.sunLight.position.set(22, 19, -15);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 85;
    this.sunLight.shadow.camera.left = -24;
    this.sunLight.shadow.camera.right = 24;
    this.sunLight.shadow.camera.top = 24;
    this.sunLight.shadow.camera.bottom = -24;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.032;
    this.sunLight.target = this.sunTarget;

    const hemi = new THREE.HemisphereLight(0x82accb, 0x483f2d, 0.94);
    const rim = new THREE.DirectionalLight(0xffd796, 0.92);
    rim.position.set(-20, 11, 24);
    this.scene.add(this.sunLight, this.sunTarget, hemi, rim);

    // 3. Shared handcrafted PBR textures & tangent-space normal/roughness/AO maps
    const turfTex = this.keep(createTurfTexture(PALETTE.turfHex, layout.seed + 11, 7));
    const scarTex = this.keep(createScarredPeatTexture(PALETTE.scarredEarthHex, layout.seed + 41));
    const driftwoodTex = this.keep(createDriftwoodTexture(PALETTE.driftwoodHex, layout.seed + 53));
    const driftwoodNormalTex = this.keep(createDriftwoodNormalTexture(layout.seed + 54));
    const shackWoodTex = this.keep(createDriftwoodTexture(PALETTE.shackWoodHex, layout.seed + 59));
    const shingleTex = this.keep(createShingleTexture(PALETTE.shingleHex, layout.seed + 61));
    const shingleNormalTex = this.keep(createShingleNormalTexture(layout.seed + 62));
    const knitOatTex = this.keep(createKnitTexture(PALETTE.knitOatHex, layout.seed + 67));
    const tinTex = this.keep(createTinTexture(PALETTE.mowerTinHex, layout.seed + 71));
    const heavyTinTex = this.keep(createTinTexture(PALETTE.mowerHeavyTinHex, layout.seed + 73));
    const tinNormalTex = this.keep(createTinNormalTexture(layout.seed + 74));
    const tinRoughnessTex = this.keep(createTinRoughnessTexture(layout.seed + 75));
    const woolBumpTex = this.keep(createWoolBumpTexture(layout.seed + 83));
    const woolNormalTex = this.keep(createWoolNormalTexture(layout.seed + 84, 2));
    const contactAoTex = this.keep(createContactAoTexture());

    // 4. Sculpted Contoured Coastal Terrain + Rolling Whitecap Ocean Surf + Misty Coastal Sea-Cliff Headlands
    const terrain = buildDioramaTerrain(layout.seed, this.owned);
    this.terrainMesh = terrain;
    this.scene.add(terrain);

    const headlands = buildCoastalHeadlands(layout.seed, this.owned);
    this.scene.add(headlands);

    this.ocean = buildRollingOcean(this.owned);
    this.scene.add(this.ocean.mesh);

    // 5. Dense Instanced 3D Coastal Foliage (2,800 swaying grass tufts, 240 moss cushions, 320 wildflowers, 440 beach pebbles)
    this.foliage = buildInstancedCoastalFoliage(this.scene, layout.seed, this.owned);

    // 5b. Surreal drifting 3D needle-felted wool clouds & floating giant wool teacup lighthouse buoy!
    this.driftingClouds = buildDriftingWoolClouds(this.scene, layout.seed, this.owned);
    this.teacupLighthouse = buildFloatingTeacupLighthouse(this.scene, layout.seed, this.owned);

    // 6. Central Coastal Pasture Heart (delicate mossy wildflower ring nestled on the sculpted meadow!)
    const heartY = terrainHeight(RULES.centralX, RULES.centralZ);
    const centralGeo = this.keep(new THREE.CylinderGeometry(RULES.centralRadius, RULES.centralRadius + 0.45, 0.14, 24));
    const centralMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: PALETTE.centralHeartHex,
        map: turfTex,
        roughness: 0.94,
        metalness: 0,
      }),
    );
    this.turfMapped.push(centralMat);
    this.centralRing = new THREE.Mesh(centralGeo, centralMat);
    this.centralRing.position.set(RULES.centralX, heartY + 0.02, RULES.centralZ);
    this.centralRing.receiveShadow = true;
    this.scene.add(this.centralRing);

    this.centralFlowers = new THREE.Group();
    this.centralFlowers.position.set(RULES.centralX, heartY + 0.08, RULES.centralZ);
    const petalGeo = this.keep(new THREE.SphereGeometry(0.085, 7, 6));
    const stemGeo = this.keep(new THREE.CylinderGeometry(0.016, 0.022, 0.24, 5));
    const stemMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x456b38, roughness: 0.94, metalness: 0 }));
    const daisyMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xf6f1e2, roughness: 0.9, metalness: 0 }));
    const buttercupMat = this.keep(
      new THREE.MeshStandardMaterial({ color: PALETTE.goldenBellHex, roughness: 0.88, metalness: 0 }),
    );
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + (i % 3) * 0.15;
      const rad = 0.55 + (i % 3) * 0.58;
      const fx = Math.cos(ang) * rad;
      const fz = Math.sin(ang) * rad;
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(fx, 0.1, fz);
      const petal = new THREE.Mesh(petalGeo, i % 2 === 0 ? daisyMat : buttercupMat);
      petal.position.set(fx, 0.23, fz);
      petal.scale.set(1.15, 0.5, 1.15);
      this.centralFlowers.add(stem, petal);
    }
    this.scene.add(this.centralFlowers);

    // 7. Handcrafted Coastal Props (Gabled Shingle Croft Huts, Driftwood Fences, Cairns, Signposts, Standing Stones, Seaside Fair Sign, North Gate & Truck)
    const driftMat = this.keep(
      new THREE.MeshStandardMaterial({
        map: driftwoodTex,
        normalMap: driftwoodNormalTex,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.92,
        metalness: 0,
      }),
    );
    this.driftMatRef = driftMat;
    const shackMat = this.keep(
      new THREE.MeshStandardMaterial({
        map: shackWoodTex,
        normalMap: driftwoodNormalTex,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughness: 0.91,
        metalness: 0,
      }),
    );
    const shingleMat = this.keep(
      new THREE.MeshStandardMaterial({
        map: shingleTex,
        normalMap: shingleNormalTex,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughness: 0.88,
        metalness: 0.04,
      }),
    );
    const stoneMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: PALETTE.mossStoneHex,
        normalMap: woolNormalTex,
        normalScale: new THREE.Vector2(0.7, 0.7),
        bumpMap: woolBumpTex,
        bumpScale: 0.035,
        roughness: 0.92,
        metalness: 0.02,
      }),
    );
    const hayMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: 0xc5a256,
        bumpMap: woolBumpTex,
        bumpScale: 0.055,
        roughness: 0.95,
        metalness: 0,
        sheen: 0.55,
        sheenRoughness: 0.92,
        sheenColor: new THREE.Color(0xe6cb82),
      }),
    );
    const mossCapMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: 0x5d7438,
        roughness: 0.94,
        metalness: 0,
        sheen: 0.68,
        sheenRoughness: 0.9,
        sheenColor: new THREE.Color(0x9ab05e),
      }),
    );

    this.truckGroup = new THREE.Group();
    this.truckGroup.visible = false;
    this.scene.add(this.truckGroup);

    for (const prop of layout.props) {
      const py = terrainHeight(prop.x, prop.z);
      if (prop.kind === "farmBarn") {
        // Handcrafted gabled shingled coastal wooden croft hut (`org1.jpg` panel 4!)
        const container = new THREE.Group();
        container.position.set(prop.x, py - 0.08, prop.z);
        container.rotation.y = prop.rotY;
        const proceduralHut = buildCoastalCroftHut(
          prop.width,
          prop.height,
          prop.depth,
          shackMat,
          shingleMat,
          driftMat,
          stoneMat,
          this.owned,
        );
        container.add(proceduralHut);
        this.scene.add(container);
        this.hutContainers.push({ root: container, procedural: proceduralHut, width: prop.width });
      } else if (prop.kind === "farmFence") {
        // Weathered driftwood post-and-rail pasture fence following the contoured terrain (`org1.jpg` panel 2!)
        const fence = new THREE.Group();
        const alongX = prop.width >= prop.depth;
        const span = alongX ? prop.width : prop.depth;
        const posts = Math.max(2, Math.round(span / 2.1) + 1);
        const postGeo = this.keep(new THREE.CylinderGeometry(0.105, 0.13, prop.height + 0.25, 7));
        const postWoolGeo = this.keep(new THREE.IcosahedronGeometry(0.11, 1));
        const postWoolMat = this.keep(
          new THREE.MeshPhysicalMaterial({
            color: 0xe6d4bc,
            normalMap: woolNormalTex,
            normalScale: new THREE.Vector2(0.85, 0.85),
            roughness: 0.96,
            metalness: 0,
            sheen: 1.0,
            sheenRoughness: 0.78,
            sheenColor: new THREE.Color(0xfff4de),
          }),
        );
        for (let i = 0; i < posts; i++) {
          const offset = -span * 0.5 + (i / (posts - 1)) * span;
          const px = prop.x + (alongX ? offset : 0);
          const pz = prop.z + (alongX ? 0 : offset);
          const postY = terrainHeight(px, pz);
          const post = new THREE.Mesh(postGeo, driftMat);
          post.position.set(px, postY + prop.height * 0.48, pz);
          post.rotation.z = ((i % 3) - 1) * 0.045;
          post.castShadow = true;
          post.receiveShadow = true;
          fence.add(post);
          // Cozy moss caps & snagged Highland wool tufts on every other fence post!
          if (i % 2 === 0) {
            const cap = new THREE.Mesh(postWoolGeo, i % 4 === 0 ? mossCapMat : postWoolMat);
            cap.position.set(px, postY + prop.height + 0.08, pz);
            cap.scale.set(1.18, 0.62, 1.18);
            fence.add(cap);
          }
        }
        const railGeo = this.keep(new THREE.BoxGeometry(alongX ? span : 0.13, 0.12, alongX ? 0.13 : span));
        for (const ry of [0.46, 0.96]) {
          const rail = new THREE.Mesh(railGeo, driftMat);
          rail.position.set(prop.x, py + ry, prop.z);
          rail.castShadow = true;
          rail.receiveShadow = true;
          fence.add(rail);
        }
        this.scene.add(fence);
      } else if (prop.kind === "fairArch") {
        const arch = new THREE.Group();
        arch.position.set(prop.x, py, prop.z);
        arch.rotation.y = prop.rotY;
        const postGeo = this.keep(new THREE.CylinderGeometry(0.16, 0.2, 3.4, 8));
        for (const sx of [-2.35, 2.35]) {
          const post = new THREE.Mesh(postGeo, driftMat);
          post.position.set(sx, 1.7, 0);
          post.castShadow = true;
          arch.add(post);
        }
        const lintel = new THREE.Mesh(this.keep(new THREE.BoxGeometry(5.1, 0.28, 0.32)), driftMat);
        lintel.position.set(0, 3.35, 0);
        lintel.castShadow = true;
        arch.add(lintel);
        const buntingMat = this.keep(
          new THREE.MeshStandardMaterial({ color: 0xc45a3a, roughness: 0.9, metalness: 0 }),
        );
        const buntingAlt = this.keep(
          new THREE.MeshStandardMaterial({ color: 0xe6c25b, roughness: 0.9, metalness: 0 }),
        );
        for (let i = 0; i < 7; i++) {
          const flag = new THREE.Mesh(
            this.keep(new THREE.ConeGeometry(0.16, 0.42, 3)),
            i % 2 === 0 ? buntingMat : buntingAlt,
          );
          flag.position.set(-1.8 + i * 0.6, 3.05, 0.08);
          flag.rotation.x = Math.PI;
          arch.add(flag);
        }
        this.scene.add(arch);
      } else if (prop.kind === "fairSign") {
        const signGroup = new THREE.Group();
        signGroup.position.set(prop.x, py - 0.05, prop.z);
        signGroup.rotation.y = prop.rotY;
        const postGeo = this.keep(new THREE.CylinderGeometry(0.12, 0.14, 2.8, 7));
        for (const sx of [-2.1, 2.1]) {
          const post = new THREE.Mesh(postGeo, driftMat);
          post.position.set(sx, 1.35, 0);
          post.castShadow = true;
          signGroup.add(post);
        }
        const signTex = this.keep(createFairSignTexture());
        const boardMat = this.keep(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.88, metalness: 0 }));
        const board = new THREE.Mesh(this.keep(new THREE.BoxGeometry(prop.width, prop.height * 0.85, 0.18)), boardMat);
        board.position.set(0, 2.0, 0);
        board.castShadow = true;
        signGroup.add(board);
        this.scene.add(signGroup);
      } else if (prop.kind === "gatePost") {
        const post = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.22, 0.28, prop.height, 8)), driftMat);
        post.position.set(prop.x, py + prop.height * 0.48, prop.z);
        post.castShadow = true;
        post.receiveShadow = true;
        this.scene.add(post);
      } else if (prop.kind === "truck") {
        this.truckGroup.position.set(prop.x, py, prop.z);
        this.truckGroup.rotation.y = prop.rotY;
        const cabMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x3b6052, roughness: 0.72, metalness: 0.25 }));
        const bedMat = this.keep(new THREE.MeshStandardMaterial({ map: driftwoodTex, roughness: 0.92, metalness: 0 }));
        const wheelMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x262422, roughness: 0.92, metalness: 0 }));
        const cab = new THREE.Mesh(this.keep(new THREE.BoxGeometry(2.5, 1.9, 2.1)), cabMat);
        cab.position.set(0, 1.35, 1.5);
        cab.castShadow = true;
        const bed = new THREE.Mesh(this.keep(new THREE.BoxGeometry(2.7, 1.2, 3.3)), bedMat);
        bed.position.set(0, 1.0, -1.1);
        bed.castShadow = true;
        this.truckGroup.add(cab, bed);
        const wGeo = this.keep(new THREE.CylinderGeometry(0.5, 0.5, 0.36, 12));
        for (const [wx, wz] of [
          [-1.3, 1.6],
          [1.3, 1.6],
          [-1.3, -1.5],
          [1.3, -1.5],
        ] as const) {
          const w = new THREE.Mesh(wGeo, wheelMat);
          w.rotation.z = Math.PI * 0.5;
          w.position.set(wx, 0.5, wz);
          w.castShadow = true;
          this.truckGroup.add(w);
        }
      } else if (prop.kind === "standingStone") {
        // Giant needle-felted standing stone with SLEEPY FELT EYES that blink in unison when the herd moos!
        const monolithGroup = new THREE.Group();
        monolithGroup.position.set(prop.x, py, prop.z);
        monolithGroup.rotation.set(0.05, prop.rotY, -0.06);
        const monolith = new THREE.Mesh(
          this.keep(new THREE.CylinderGeometry(prop.width * 0.35, prop.width * 0.58, prop.height, 7)),
          stoneMat,
        );
        monolith.position.y = prop.height * 0.44;
        monolith.castShadow = true;
        monolith.receiveShadow = true;
        monolithGroup.add(monolith);

        // Soft mossy felt crown cap
        const cap = new THREE.Mesh(this.keep(new THREE.IcosahedronGeometry(prop.width * 0.42, 1)), mossCapMat);
        cap.scale.set(1.05, 0.52, 0.95);
        cap.position.y = prop.height * 0.92;
        monolithGroup.add(cap);

        // Giant sleepy felt eyes facing the pasture!
        const eyeY = prop.height * 0.62;
        const eyeZ = prop.width * 0.42;
        const stoneWhiteMat = this.keep(new THREE.MeshPhysicalMaterial({ color: 0xf4eee0, roughness: 0.92, sheen: 0.85 }));
        const stonePupilMat = this.keep(new THREE.MeshPhysicalMaterial({ color: 0x1a1715, roughness: 0.2, clearcoat: 0.9 }));
        const lidMat = this.keep(new THREE.MeshPhysicalMaterial({ color: 0x62705a, roughness: 0.96, sheen: 0.9 }));
        const eyeGeo = this.keep(new THREE.SphereGeometry(0.16, 10, 8));
        const pupilGeo = this.keep(new THREE.SphereGeometry(0.075, 8, 7));
        const lidGeo = this.keep(new THREE.SphereGeometry(0.172, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58));
        for (const side of [-1, 1]) {
          const ex = side * 0.22;
          const ew = new THREE.Mesh(eyeGeo, stoneWhiteMat);
          ew.position.set(ex, eyeY, eyeZ);
          ew.scale.set(1.0, 0.85, 0.5);
          const ep = new THREE.Mesh(pupilGeo, stonePupilMat);
          ep.position.set(ex, eyeY - 0.02, eyeZ + 0.075);
          const lid = new THREE.Mesh(lidGeo, lidMat);
          lid.position.set(ex, eyeY + 0.015, eyeZ + 0.012);
          lid.scale.set(1.04, 0.9, 0.62);
          lid.rotation.x = 0.25; // half-closed dreamy gaze
          this.stoneEyelids.push(lid);
          monolithGroup.add(ew, ep, lid);
        }
        this.scene.add(monolithGroup);
      } else if (prop.kind === "hayStack") {
        const bale = new THREE.Mesh(
          this.keep(new THREE.CylinderGeometry(prop.width * 0.48, prop.width * 0.52, prop.height, 10)),
          hayMat,
        );
        bale.position.set(prop.x, py + prop.height * 0.46, prop.z);
        bale.rotation.set(0.04, prop.rotY, 0.04);
        bale.castShadow = true;
        bale.receiveShadow = true;
        this.scene.add(bale);
      } else if (prop.kind === "driftwood") {
        const log = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.2, 0.27, prop.width, 8)), driftMat);
        log.position.set(prop.x, py + 0.18, prop.z);
        log.rotation.set(0.08, prop.rotY, Math.PI * 0.5);
        log.castShadow = true;
        log.receiveShadow = true;
        this.scene.add(log);
      } else if (prop.kind === "cairn") {
        const cairn = new THREE.Group();
        cairn.position.set(prop.x, py - 0.04, prop.z);
        cairn.rotation.y = prop.rotY;
        const tiers: readonly [number, number, number][] = [
          [0.52, 0.34, 0.16],
          [0.39, 0.3, 0.45],
          [0.27, 0.25, 0.72],
          [0.18, 0.2, 0.94],
        ];
        for (let t = 0; t < tiers.length; t++) {
          const [rad, h, y] = tiers[t]!;
          const pebble = new THREE.Mesh(this.keep(new THREE.DodecahedronGeometry(rad, 0)), stoneMat);
          pebble.scale.set(1.15, h / rad, 1.0);
          pebble.position.set((t % 2 === 0 ? 1 : -1) * 0.03 * t, y, 0);
          pebble.rotation.set(0.05 * t, t * 1.1, -0.04 * t);
          pebble.castShadow = true;
          pebble.receiveShadow = true;
          cairn.add(pebble);
        }
        const mossCap = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.14, 7, 6)), mossCapMat);
        mossCap.scale.set(1.2, 0.55, 1.1);
        mossCap.position.set(0.06, 1.08, 0.02);
        cairn.add(mossCap);
        this.scene.add(cairn);
      } else if (prop.kind === "directionSign") {
        const sign = new THREE.Group();
        sign.position.set(prop.x, py - 0.04, prop.z);
        sign.rotation.y = prop.rotY;
        const pole = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.09, 0.12, prop.height, 7)), driftMat);
        pole.position.y = prop.height * 0.5;
        pole.rotation.z = 0.05;
        pole.castShadow = true;
        const plank = new THREE.Mesh(this.keep(new THREE.BoxGeometry(prop.width, 0.34, 0.11)), driftMat);
        plank.position.set(0.22, prop.height * 0.78, 0);
        plank.rotation.z = -0.08;
        plank.castShadow = true;
        const arrowTip = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.19, 0.32, 4)), driftMat);
        arrowTip.rotation.z = -Math.PI * 0.5 - 0.08;
        arrowTip.position.set(0.22 + prop.width * 0.56, prop.height * 0.74, 0);
        sign.add(pole, plank, arrowTip);
        this.scene.add(sign);
      } else {
        const rock = new THREE.Mesh(this.keep(new THREE.DodecahedronGeometry(prop.width * 0.52, 0)), stoneMat);
        rock.position.set(prop.x, py + prop.height * 0.32, prop.z);
        rock.scale.set(1.0, prop.height / prop.width, prop.depth / prop.width);
        rock.rotation.y = prop.rotY;
        rock.castShadow = true;
        rock.receiveShadow = true;
        rock.userData.treegenRock = { width: prop.width, height: prop.height, groundY: py };
        this.treegenRocks.push(rock);
        this.scene.add(rock);
      }
    }

    // North Gate Banner + Golden Bell
    const gateY = terrainHeight(RULES.gateX, RULES.gateZ);
    const gateTex = this.keep(
      createTagTexture("NORTH GATE OPEN!", "LEAD HERD TO FAIR TRUCK", "rgba(38,52,40,0.92)", "#e2be58"),
    );
    const gateMat = this.keep(new THREE.SpriteMaterial({ map: gateTex, transparent: true }));
    this.gateBanner = new THREE.Sprite(gateMat);
    this.gateBanner.position.set(RULES.gateX, gateY + 4.1, RULES.gateZ);
    this.gateBanner.scale.set(4.6, 1.35, 1);
    this.gateBanner.visible = false;
    this.scene.add(this.gateBanner);

    this.goldenBell = new THREE.Group();
    const bellMat = this.keep(
      new THREE.MeshStandardMaterial({ color: PALETTE.goldenBellHex, roughness: 0.36, metalness: 0.65 }),
    );
    const bellBody = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.45, 0.72, 14)), bellMat);
    bellBody.position.y = 3.1;
    bellBody.castShadow = true;
    const bellRim = new THREE.Mesh(this.keep(new THREE.TorusGeometry(0.44, 0.07, 8, 16)), bellMat);
    bellRim.rotation.x = Math.PI * 0.5;
    bellRim.position.y = 2.75;
    this.goldenBell.add(bellBody, bellRim);
    this.goldenBell.position.set(RULES.gateX, gateY, RULES.gateZ);
    this.goldenBell.visible = false;
    this.scene.add(this.goldenBell);

    // 7b. Reusable woolly outline pulse ring & floating felt arrow for @demos/guidance show-how targets
    this.guidanceBeacon = new THREE.Group();
    this.guidanceBeacon.visible = false;
    this.guidanceRingMat = this.keep(
      new THREE.MeshBasicMaterial({
        color: 0xf2c95c,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    const guideRing = new THREE.Mesh(this.keep(new THREE.TorusGeometry(1, 0.085, 8, 28)), this.guidanceRingMat);
    guideRing.rotation.x = Math.PI * 0.5;
    guideRing.position.y = 0.22;
    this.guidanceArrowMat = this.keep(
      new THREE.MeshBasicMaterial({
        color: 0xfff0b8,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    this.guidanceArrow = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.24, 0.55, 6)), this.guidanceArrowMat);
    this.guidanceArrow.rotation.x = Math.PI;
    this.guidanceArrow.position.y = 2.65;
    this.guidanceBeacon.add(guideRing, this.guidanceArrow);
    this.scene.add(this.guidanceBeacon);

    // 8. Build Needle-Felted Highland Cow Rigs (5 base herd + 2 pooled Gen 3 bloom-calf rigs up to RULES.maxHerdSize!)
    const bloomCalfKind = COW_KINDS[COW_KINDS.length - 1]!;
    for (let i = 0; i < RULES.maxHerdSize; i++) {
      const site = layout.farmCows[i];
      const cowKind = site ? site.kind : bloomCalfKind;
      const rig = buildHighlandCowRig(COWS[cowKind], layout.seed + 300 + i * 37, this.owned);
      if (!site) rig.root.visible = false;
      this.scene.add(rig.root);
      this.cowRigs.push(rig);
    }

    // 9. Build Obstacles (Breakable Mulch Crates & Mossy Basalt Stones grounded to terrainHeight)
    const crateMat = this.keep(
      new THREE.MeshStandardMaterial({ map: shackWoodTex, color: PALETTE.crateWoodHex, roughness: 0.92, metalness: 0 }),
    );
    for (const obs of layout.obstacles) {
      const g = new THREE.Group();
      const def = OBSTACLES[obs.kind];
      if (def.breakable) {
        const box = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.35, 1.05, 1.35)), crateMat);
        box.position.y = 0.52;
        box.castShadow = true;
        box.receiveShadow = true;
        const slat = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.42, 0.16, 1.42)), driftMat);
        slat.position.y = 0.85;
        slat.castShadow = true;
        g.add(box, slat);
      } else {
        const rock = new THREE.Mesh(this.keep(new THREE.DodecahedronGeometry(def.radius * 0.92, 0)), stoneMat);
        rock.position.y = 0.58;
        rock.scale.set(1.05, 0.78, 0.95);
        rock.castShadow = true;
        rock.receiveShadow = true;
        rock.userData.treegenRock = { width: def.radius * 1.8, height: def.radius * 1.4, groundY: 0 };
        this.treegenRocks.push(rock);
        g.add(rock);
      }
      g.position.set(obs.x, terrainHeight(obs.x, obs.z) - 0.04, obs.z);
      this.scene.add(g);
      this.obstacleMeshes.push(g);
    }

    // 10. Pre-allocate Scarred / Restored Meadow Patch Pool
    const scarMat = this.keep(new THREE.MeshStandardMaterial({ map: scarTex, roughness: 0.97, metalness: 0 }));
    const lushPatchMat = this.keep(
      new THREE.MeshStandardMaterial({ color: PALETTE.turfLushHex, map: turfTex, roughness: 0.93, metalness: 0 }),
    );
    this.turfMapped.push(lushPatchMat);
    const patchGeo = this.keep(new THREE.CylinderGeometry(1.5, 1.72, 0.08, 16));
    for (let i = 0; i < 14; i++) {
      const root = new THREE.Group();
      root.visible = false;
      const scarMesh = new THREE.Mesh(patchGeo, scarMat);
      scarMesh.position.y = 0.04;
      scarMesh.receiveShadow = true;
      const bloomGroup = new THREE.Group();
      const lush = new THREE.Mesh(patchGeo, lushPatchMat);
      lush.position.y = 0.05;
      lush.receiveShadow = true;
      bloomGroup.add(lush);
      for (let f = 0; f < 8; f++) {
        const ang = (f / 8) * Math.PI * 2;
        const fl = new THREE.Mesh(petalGeo, f % 2 === 0 ? buttercupMat : daisyMat);
        fl.position.set(Math.cos(ang) * 0.88, 0.16, Math.sin(ang) * 0.88);
        bloomGroup.add(fl);
      }
      root.add(scarMesh, bloomGroup);
      this.scene.add(root);
      this.patchPool.push({ root, scarMesh, bloomGroup });
    }

    // 11. Pre-allocate Riveted Weathered-Tin Robotic Mower Pool (normal-mapped rivets/scratches + rust/zinc roughness map — `org1.jpg`!)
    const tinMat = this.keep(
      new THREE.MeshStandardMaterial({
        map: tinTex,
        normalMap: tinNormalTex,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: tinRoughnessTex,
        roughness: 0.92,
        metalness: 0.72,
      }),
    );
    const heavyTinMat = this.keep(
      new THREE.MeshStandardMaterial({
        map: heavyTinTex,
        normalMap: tinNormalTex,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: tinRoughnessTex,
        roughness: 0.9,
        metalness: 0.74,
      }),
    );
    const rustWheelMat = this.keep(
      new THREE.MeshStandardMaterial({ color: PALETTE.mowerWheelRustHex, roughness: 0.68, metalness: 0.42 }),
    );
    const tireMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x262320, roughness: 0.92, metalness: 0 }));
    const ledBezelMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.55, metalness: 0.5 }));
    const ledMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: PALETTE.mowerLedRedHex,
        emissive: 0xff261b,
        emissiveIntensity: 2.3,
        roughness: 0.24,
        metalness: 0.1,
      }),
    );
    const handleMat = this.keep(
      new THREE.MeshStandardMaterial({ color: PALETTE.mowerHandleHex, roughness: 0.58, metalness: 0.68 }),
    );
    const dustMat = this.keep(
      new THREE.MeshStandardMaterial({ color: 0x8b7454, roughness: 0.96, metalness: 0, transparent: true, opacity: 0.62 }),
    );

    const mowerWheelGeo = this.keep(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 12));
    const mowerHubGeo = this.keep(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 10));
    const mowerLedBezelGeo = this.keep(new THREE.CylinderGeometry(0.08, 0.085, 0.04, 10));
    const mowerLedGeo = this.keep(new THREE.SphereGeometry(0.062, 10, 8));
    const mowerHandleBarGeo = this.keep(new THREE.CylinderGeometry(0.032, 0.032, 1.15, 6));
    const mowerBladeGeo = this.keep(new THREE.BoxGeometry(1.15, 0.05, 0.18));
    const dustGeo = this.keep(new THREE.SphereGeometry(0.14, 7, 6));
    const brassContraptionMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0xc89a3c,
        normalMap: tinNormalTex,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.36,
        metalness: 0.78,
      }),
    );
    const copperNozzleMat = this.keep(
      new THREE.MeshStandardMaterial({ color: 0x9b5430, roughness: 0.44, metalness: 0.72 }),
    );
    const windConeMat = this.keep(
      new THREE.MeshBasicMaterial({
        color: 0xd9f2f7,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const shearBladeMat = this.keep(
      new THREE.MeshStandardMaterial({ color: 0xd8dee2, roughness: 0.28, metalness: 0.88 }),
    );
    const shearCrimsonMat = this.keep(
      new THREE.MeshStandardMaterial({ color: 0x9e322a, roughness: 0.55, metalness: 0.35 }),
    );

    for (let i = 0; i < 8; i++) {
      const root = new THREE.Group();
      root.visible = false;
      const proceduralGroup = new THREE.Group();
      root.add(proceduralGroup);

      const bodyMat = i >= 4 ? heavyTinMat.clone() : tinMat.clone();
      this.keep(bodyMat);

      // Quirky riveted wedged galvanized-tin housing (`org1.jpg` panels 1 & 3!)
      const body = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.95, 0.68, 1.18)), bodyMat);
      body.position.set(0, 0.52, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      const hood = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.88, 0.3, 0.72)), bodyMat);
      hood.position.set(0, 0.9, -0.14);
      hood.rotation.x = 0.32;
      hood.castShadow = true;
      proceduralGroup.add(body, hood);

      // Two recessed emissive glowing red LED eyes on the front face!
      for (const side of [-1, 1]) {
        const bezel = new THREE.Mesh(mowerLedBezelGeo, ledBezelMat);
        bezel.rotation.x = Math.PI * 0.5;
        bezel.position.set(side * 0.22, 0.66, 0.59);
        const led = new THREE.Mesh(mowerLedGeo, ledMat);
        led.position.set(side * 0.22, 0.66, 0.61);
        proceduralGroup.add(bezel, led);
      }

      // Top status beacon (visible on heavy Mega-Mulcher)
      const beacon = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.12, 0.15, 0.22, 8)), ledMat);
      beacon.position.set(0, 1.14, -0.15);
      proceduralGroup.add(beacon);

      // Four rust-orange hubbed wheels with dark rubber treads
      const wheels: THREE.Mesh[] = [];
      for (const [wx, wz] of [
        [-0.54, 0.36],
        [0.54, 0.36],
        [-0.54, -0.36],
        [0.54, -0.36],
      ] as const) {
        const wheelGroup = new THREE.Mesh(mowerWheelGeo, tireMat);
        wheelGroup.rotation.z = Math.PI * 0.5;
        wheelGroup.position.set(wx, 0.24, wz);
        wheelGroup.castShadow = true;
        const hub = new THREE.Mesh(mowerHubGeo, rustWheelMat);
        wheelGroup.add(hub);
        proceduralGroup.add(wheelGroup);
        wheels.push(wheelGroup);
      }

      // Spindly dark-iron push handle sticking up at the back (`org1.jpg`!)
      for (const side of [-1, 1]) {
        const rod = new THREE.Mesh(mowerHandleBarGeo, handleMat);
        rod.position.set(side * 0.34, 1.02, -0.82);
        rod.rotation.x = -0.58;
        rod.castShadow = true;
        proceduralGroup.add(rod);
      }
      const grip = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.036, 0.036, 0.72, 6)), handleMat);
      grip.rotation.z = Math.PI * 0.5;
      grip.position.set(0, 1.5, -1.14);
      proceduralGroup.add(grip);

      // Spinning cutter underneath
      const blade = new THREE.Mesh(mowerBladeGeo, handleMat);
      blade.position.set(0, 0.14, 0.06);
      proceduralGroup.add(blade);

      // Charging / rolling dirt dust puffs
      const dustPuffs: THREE.Mesh[] = [];
      for (let d = 0; d < 2; d++) {
        const p = new THREE.Mesh(dustGeo, dustMat);
        p.position.set(d === 0 ? -0.32 : 0.32, 0.16, -0.72);
        proceduralGroup.add(p);
        dustPuffs.push(p);
      }

      // --- WEIRD ARCHETYPE B: ROGUE BRASS LEAF-BLOWER BUGGY (Stage 2+) ---
      const leafBlowerGroup = new THREE.Group();
      leafBlowerGroup.visible = false;
      const blowerDrum = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.46, 0.48, 0.85, 14)), brassContraptionMat);
      blowerDrum.rotation.z = Math.PI * 0.5;
      blowerDrum.position.set(0, 0.68, -0.05);
      blowerDrum.castShadow = true;
      const blowerNozzle = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.32, 0.18, 0.92, 12)), copperNozzleMat);
      blowerNozzle.rotation.x = Math.PI * 0.5;
      blowerNozzle.position.set(0, 0.72, 0.66);
      blowerNozzle.castShadow = true;
      const blowerStack = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.11, 0.15, 0.55, 8)), brassContraptionMat);
      blowerStack.position.set(0, 1.24, -0.2);
      blowerStack.castShadow = true;
      const leafWindCone = new THREE.Mesh(this.keep(new THREE.ConeGeometry(1.15, 3.6, 14, 1, true)), windConeMat);
      leafWindCone.rotation.x = -Math.PI * 0.5;
      leafWindCone.position.set(0, 0.72, 2.85);
      leafBlowerGroup.add(blowerDrum, blowerNozzle, blowerStack, leafWindCone);
      for (const [wx, wz] of [
        [-0.56, 0.34],
        [0.56, 0.34],
        [-0.56, -0.34],
        [0.56, -0.34],
      ] as const) {
        const bw = new THREE.Mesh(mowerWheelGeo, tireMat);
        bw.rotation.z = Math.PI * 0.5;
        bw.position.set(wx, 0.24, wz);
        bw.castShadow = true;
        leafBlowerGroup.add(bw);
      }
      root.add(leafBlowerGroup);

      // --- WEIRD ARCHETYPE C: OVER-ENGINEERED HEDGE-SHEARS (Stage 2+) ---
      const hedgeShearsGroup = new THREE.Group();
      hedgeShearsGroup.visible = false;
      const shearChassis = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.82, 0.58, 0.96)), shearCrimsonMat);
      shearChassis.position.set(0, 0.5, -0.14);
      shearChassis.castShadow = true;
      const shearGear = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 10)), brassContraptionMat);
      shearGear.position.set(0, 0.86, -0.12);
      shearGear.castShadow = true;
      const shearBladeGeo = this.keep(new THREE.BoxGeometry(0.14, 0.08, 1.38));
      shearBladeGeo.translate(0, 0, 0.56);
      const shearLeftBlade = new THREE.Mesh(shearBladeGeo, shearBladeMat);
      shearLeftBlade.position.set(-0.18, 0.62, 0.26);
      shearLeftBlade.castShadow = true;
      const shearRightBlade = new THREE.Mesh(shearBladeGeo, shearBladeMat);
      shearRightBlade.position.set(0.18, 0.62, 0.26);
      shearRightBlade.castShadow = true;
      const shearEye = new THREE.Mesh(mowerLedGeo, ledMat);
      shearEye.position.set(0, 0.72, 0.36);
      hedgeShearsGroup.add(shearChassis, shearGear, shearLeftBlade, shearRightBlade, shearEye);
      for (const [wx, wz] of [
        [-0.48, 0.24],
        [0.48, 0.24],
        [-0.48, -0.44],
        [0.48, -0.44],
      ] as const) {
        const sw = new THREE.Mesh(mowerWheelGeo, tireMat);
        sw.rotation.z = Math.PI * 0.5;
        sw.position.set(wx, 0.24, wz);
        sw.castShadow = true;
        hedgeShearsGroup.add(sw);
      }
      root.add(hedgeShearsGroup);

      const mowerShadow = new THREE.Mesh(
        this.keep(new THREE.PlaneGeometry(1.85, 2.05)),
        this.keep(new THREE.MeshBasicMaterial({ map: contactAoTex, transparent: true, opacity: 0.85, depthWrite: false })),
      );
      mowerShadow.rotation.x = -Math.PI * 0.5;
      mowerShadow.position.y = 0.032;
      root.add(mowerShadow);

      this.scene.add(root);
      this.mowerPool.push({
        root,
        proceduralGroup,
        leafBlowerGroup,
        leafWindCone,
        hedgeShearsGroup,
        shearLeftBlade,
        shearRightBlade,
        body,
        bodyMat,
        blade,
        wheels,
        dustPuffs,
        beacon,
        glbInstance: null,
      });
    }

    // 12. Build Handcrafted Knit-Sweater / Felt Rival Farmers (`Jed` & `Mae`)
    const skinMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: PALETTE.rivalSkinHex,
        bumpMap: woolBumpTex,
        bumpScale: 0.015,
        roughness: 0.9,
        metalness: 0,
        sheen: 0.35,
        sheenRoughness: 0.92,
        sheenColor: new THREE.Color(0xf7d8c4),
      }),
    );
    const trouserMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: 0x384354,
        bumpMap: woolBumpTex,
        bumpScale: 0.035,
        roughness: 0.94,
        metalness: 0,
        sheen: 0.72,
        sheenRoughness: 0.88,
        sheenColor: new THREE.Color(0x6d7c94),
      }),
    );
    const bootMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x3b261a, roughness: 0.85, metalness: 0.04 }));
    const eyeWhiteMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: PALETTE.eyeWhiteHex,
        roughness: 0.14,
        metalness: 0,
        clearcoat: 0.85,
      }),
    );
    const pupilMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: PALETTE.eyePupilHex,
        roughness: 0.1,
        metalness: 0,
        clearcoat: 0.9,
      }),
    );

    for (const r of layout.rivalFarmers) {
      const def = RIVAL_FARMERS[r.kind];
      const root = new THREE.Group();
      root.visible = false;
      const farmerShadow = new THREE.Mesh(
        this.keep(new THREE.PlaneGeometry(1.3, 1.3)),
        this.keep(new THREE.MeshBasicMaterial({ map: contactAoTex, transparent: true, opacity: 0.8, depthWrite: false })),
      );
      farmerShadow.rotation.x = -Math.PI * 0.5;
      farmerShadow.position.y = 0.032;
      root.add(farmerShadow);
      const bodyGroup = new THREE.Group();
      root.add(bodyGroup);
      const proceduralGroup = new THREE.Group();
      bodyGroup.add(proceduralGroup);

      const sweaterMat = this.keep(
        new THREE.MeshPhysicalMaterial({
          map: knitOatTex,
          color: def.coatHex,
          roughness: 0.93,
          metalness: 0,
          sheen: 0.82,
          sheenRoughness: 0.88,
          sheenColor: new THREE.Color(def.coatHex).lerp(new THREE.Color(0xf2e4cc), 0.45),
        }),
      );
      const hatMat = this.keep(
        new THREE.MeshPhysicalMaterial({
          color: def.hatHex,
          bumpMap: woolBumpTex,
          bumpScale: 0.035,
          roughness: 0.94,
          metalness: 0,
          sheen: 0.78,
          sheenRoughness: 0.9,
        }),
      );

      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.12, 0.11, 0.65, 8)), trouserMat);
        leg.position.set(side * 0.17, 0.44, 0);
        leg.castShadow = true;
        const boot = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.22, 0.18, 0.34)), bootMat);
        boot.position.set(side * 0.17, 0.09, 0.06);
        boot.castShadow = true;
        proceduralGroup.add(leg, boot);
      }

      const torso = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.28, 0.32, 0.78, 10)), sweaterMat);
      torso.position.y = 1.08;
      torso.castShadow = true;
      proceduralGroup.add(torso);

      const head = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.26, 12, 10)), skinMat);
      head.position.set(0, 1.68, 0);
      head.castShadow = true;
      const nose = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.065, 8, 7)), skinMat);
      nose.position.set(0, 1.66, 0.25);
      for (const side of [-1, 1]) {
        const e = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.048, 8, 7)), eyeWhiteMat);
        e.position.set(side * 0.09, 1.72, 0.21);
        const pu = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.024, 7, 6)), pupilMat);
        pu.position.set(side * 0.092, 1.72, 0.25);
        proceduralGroup.add(e, pu);
      }
      const capCrown = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.29, 10, 8)), hatMat);
      capCrown.scale.set(1.06, 0.56, 1.18);
      capCrown.position.set(0, 1.88, 0.02);
      capCrown.castShadow = true;
      const capBrim = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.38, 0.05, 0.24)), hatMat);
      capBrim.position.set(0, 1.82, 0.26);
      proceduralGroup.add(head, nose, capCrown, capBrim);

      const gunBarrel = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.042, 0.048, 1.05, 7)), handleMat);
      gunBarrel.rotation.x = Math.PI * 0.5;
      gunBarrel.position.set(0.34, 1.16, 0.44);
      gunBarrel.castShadow = true;
      const gunStock = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.11, 0.16, 0.4)), shackMat);
      gunStock.position.set(0.34, 1.12, -0.05);
      proceduralGroup.add(gunBarrel, gunStock);

      // Ground telegraph warning cone + floating SHOTGUN badge
      const coneGroup = new THREE.Group();
      coneGroup.visible = false;
      const coneRadius = Math.tan(def.shotHalfAngle) * def.shotRange;
      const coneGeo = this.keep(
        new THREE.CircleGeometry(def.shotRange, 18, Math.PI * 0.5 - def.shotHalfAngle, def.shotHalfAngle * 2),
      );
      const coneMat = this.keep(
        new THREE.MeshBasicMaterial({
          color: PALETTE.shotgunConeHex,
          transparent: true,
          opacity: 0.36,
          side: THREE.DoubleSide,
        }),
      );
      const coneMesh = new THREE.Mesh(coneGeo, coneMat);
      coneMesh.rotation.x = -Math.PI * 0.5;
      coneMesh.position.y = 0.14;
      coneGroup.add(coneMesh);
      root.add(coneGroup);

      const blastGroup = new THREE.Group();
      blastGroup.visible = false;
      const puffMat = this.keep(new THREE.MeshBasicMaterial({ color: 0xf4eee0, transparent: true, opacity: 0.8 }));
      const puff = new THREE.Mesh(this.keep(new THREE.SphereGeometry(Math.min(1.1, coneRadius * 0.35), 9, 8)), puffMat);
      puff.position.set(0, 1.18, 1.4);
      blastGroup.add(puff);
      root.add(blastGroup);

      const warnTex = this.keep(createTagTexture("SHOTGUN!", def.name, "rgba(150,34,26,0.92)", "#f2d688"));
      const warnSprite = new THREE.Sprite(this.keep(new THREE.SpriteMaterial({ map: warnTex, transparent: true })));
      warnSprite.position.set(0, 2.55, 0);
      warnSprite.scale.set(1.7, 0.5, 1);
      warnSprite.visible = false;
      root.add(warnSprite);

      this.scene.add(root);
      this.farmerRigs.push({
        root,
        bodyGroup,
        proceduralGroup,
        coneGroup,
        coneMat,
        blastGroup,
        warnSprite,
        glbInstance: null,
      });
    }

    // 13. Build Grumpy Wool-Felt Rival Bull (`Barnacle`) + Bright Red Dashed Charge Lane
    // Uses the exact same photorealistic TRELLIS.2 wool-felt `highland-cow.glb` when loaded
    // (larger, broader dark-peat/russet bull with wider horn span) plus a natural dark-peat fallback.
    const bullDef = this.bullDef;
    const bullWoolTex = this.keep(createWoolTexture(bullDef.coatHex, bullDef.woolAccentHex, layout.seed + 511));
    const bullMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        map: bullWoolTex,
        normalMap: woolNormalTex,
        normalScale: new THREE.Vector2(0.88, 0.88),
        bumpMap: woolBumpTex,
        bumpScale: 0.048,
        roughness: 0.95,
        metalness: 0,
        sheen: 0.88,
        sheenRoughness: 0.84,
        sheenColor: new THREE.Color(0x9c6a4e),
      }),
    );
    const bullHornMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.hornBaseHex, roughness: 0.74, metalness: 0.03 }));
    this.bullRoot = new THREE.Group();
    this.bullRoot.visible = false;

    const bullShadow = new THREE.Mesh(
      this.keep(new THREE.PlaneGeometry(2.25 * bullDef.scale, 2.85 * bullDef.scale)),
      this.keep(new THREE.MeshBasicMaterial({ map: contactAoTex, transparent: true, opacity: 0.88, depthWrite: false })),
    );
    bullShadow.rotation.x = -Math.PI * 0.5;
    bullShadow.position.y = 0.034;
    this.bullRoot.add(bullShadow);

    this.bullScaleGroup = new THREE.Group();
    this.bullScaleGroup.scale.setScalar(bullDef.scale);
    this.bullRoot.add(this.bullScaleGroup);

    this.bullProceduralGroup = new THREE.Group();
    this.bullScaleGroup.add(this.bullProceduralGroup);

    const bullTorso = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.6, 16, 12)), bullMat);
    bullTorso.position.set(0, 0.84, 0);
    bullTorso.scale.set(1.06, 0.94, 1.42);
    bullTorso.castShadow = true;
    bullTorso.receiveShadow = true;
    this.bullProceduralGroup.add(bullTorso);

    this.bullHead = new THREE.Group();
    this.bullHead.position.set(0, 0.98, 0.76);
    const bCranium = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.37, 12, 10)), bullMat);
    bCranium.castShadow = true;
    const bMuzzle = new THREE.Mesh(
      this.keep(new THREE.SphereGeometry(0.22, 10, 8)),
      this.keep(new THREE.MeshPhysicalMaterial({ color: 0xb68b78, roughness: 0.9, metalness: 0, sheen: 0.42 })),
    );
    bMuzzle.position.set(0, -0.12, 0.3);
    const bullEyeWhiteMat = this.keep(
      new THREE.MeshPhysicalMaterial({ color: 0xfbfaf6, roughness: 0.08, metalness: 0, clearcoat: 1.0 }),
    );
    const bullPupilMat = this.keep(
      new THREE.MeshPhysicalMaterial({ color: 0x0b0b0d, roughness: 0.06, metalness: 0, clearcoat: 1.0 }),
    );
    for (const side of [-1, 1]) {
      const e = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.075, 10, 8)), bullEyeWhiteMat);
      e.position.set(side * 0.16, 0.05, 0.3);
      const pu = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.04, 9, 8)), bullPupilMat);
      pu.position.set(side * 0.165, 0.05, 0.365);
      const horn = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.07, 0.56, 8)), bullHornMat);
      horn.position.set(side * 0.34, 0.2, 0.16);
      horn.rotation.set(0.65, 0, -side * 0.95);
      horn.castShadow = true;
      this.bullHead.add(e, pu, horn);
    }
    this.bullHead.add(bCranium, bMuzzle);
    this.bullProceduralGroup.add(this.bullHead);

    const bullLegGeo = this.keep(new THREE.CylinderGeometry(0.14, 0.12, 0.56, 8));
    for (const [lx, lz] of [
      [-0.32, 0.42],
      [0.32, 0.42],
      [-0.32, -0.42],
      [0.32, -0.42],
    ] as const) {
      const lp = new THREE.Group();
      lp.position.set(lx, 0.52, lz);
      const m = new THREE.Mesh(bullLegGeo, bullMat);
      m.position.y = -0.24;
      m.castShadow = true;
      lp.add(m);
      this.bullProceduralGroup.add(lp);
      this.bullLegs.push(lp);
    }

    this.bullDizzyGroup = new THREE.Group();
    this.bullDizzyGroup.position.set(0, 1.72 * bullDef.scale + 0.12, 0.38);
    this.bullDizzyGroup.visible = false;
    const starGeo = this.keep(new THREE.OctahedronGeometry(0.12, 0));
    const starMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: PALETTE.goldenBellHex,
        emissive: 0x6b4b0e,
        emissiveIntensity: 0.45,
        roughness: 0.42,
        metalness: 0.65,
      }),
    );
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2;
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55);
      this.bullDizzyGroup.add(star);
    }
    // Attach lifelike dark-peat & mahogany shaggy Highland hair cards onto Rival Bull Barnacle!
    this.bullHairCoat = buildHighlandHairCoat(0x38241c, 0x6e4732, layout.seed + 991, this.owned, 1.14);
    this.bullScaleGroup.add(this.bullHairCoat.group);

    // Diegetic golden brush-target ring on the turf under the nearest brushable cow (clear visual gameplay cue!)
    this.brushTargetMat = this.keep(
      new THREE.MeshBasicMaterial({
        color: 0xffe07d,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    this.brushTargetRing = new THREE.Mesh(
      this.keep(new THREE.RingGeometry(0.95, 1.18, 28)),
      this.brushTargetMat,
    );
    this.brushTargetRing.rotation.x = -Math.PI * 0.5;
    this.brushTargetRing.visible = false;
    this.scene.add(this.brushTargetRing);

    this.bullRoot.add(this.bullDizzyGroup);
    this.scene.add(this.bullRoot);

    this.bullTelegraphGroup = new THREE.Group();
    this.bullTelegraphGroup.visible = false;
    const dashGeo = this.keep(new THREE.BoxGeometry(0.62, 0.06, 0.85));
    const dashMat = this.keep(
      new THREE.MeshBasicMaterial({ color: PALETTE.telegraphRedHex, transparent: true, opacity: 0.82 }),
    );
    for (let i = 0; i < 10; i++) {
      const d = new THREE.Mesh(dashGeo, dashMat);
      d.position.set(0, 0.14, (i + 1) * 1.25);
      this.bullTelegraphGroup.add(d);
      this.bullTelegraphDashes.push(d);
    }
    this.scene.add(this.bullTelegraphGroup);

    // 14. White Handcrafted Seagulls (`org1.jpg` panel 4!)
    const gullBodyMat = this.keep(
      new THREE.MeshPhysicalMaterial({ color: PALETTE.gullWhiteHex, roughness: 0.88, metalness: 0, sheen: 0.5 }),
    );
    const gullWingMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.gullWingHex, roughness: 0.88, metalness: 0 }));
    const beakMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.gullBeakHex, roughness: 0.78, metalness: 0 }));
    const tuftMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x6f9646, roughness: 0.94, metalness: 0 }));

    for (let i = 0; i < 8; i++) {
      const root = new THREE.Group();
      root.visible = i < RULES.gullCount;
      const proceduralGroup = new THREE.Group();
      root.add(proceduralGroup);
      const body = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.24, 9, 8)), gullBodyMat);
      body.scale.set(0.85, 0.72, 1.5);
      body.castShadow = true;
      const beak = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.055, 0.24, 6)), beakMat);
      beak.rotation.x = Math.PI * 0.5;
      beak.position.set(0, -0.02, 0.44);
      const wingGeo = this.keep(new THREE.BoxGeometry(0.78, 0.05, 0.28));
      const leftWing = new THREE.Mesh(wingGeo, gullWingMat);
      leftWing.position.set(-0.44, 0.05, 0);
      leftWing.castShadow = true;
      const rightWing = new THREE.Mesh(wingGeo, gullWingMat);
      rightWing.position.set(0.44, 0.05, 0);
      rightWing.castShadow = true;
      const grassTuft = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.12, 0.34, 5)), tuftMat);
      grassTuft.rotation.z = Math.PI * 0.4;
      grassTuft.position.set(0, -0.08, 0.54);
      grassTuft.visible = false;
      proceduralGroup.add(body, beak, leftWing, rightWing);
      root.add(grassTuft);
      this.scene.add(root);
      this.gullRigs.push({ root, proceduralGroup, leftWing, rightWing, grassTuft, glbInstance: null });
    }

    // 14b. Rolling Coastal Drift-Buoy Pool (Stage 3 Weird Tide Events & Endless)
    const buoyRedMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xc94232, roughness: 0.52, metalness: 0.14 }));
    const buoyCreamMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xf4ead4, roughness: 0.62, metalness: 0.05 }));
    const buoySphereGeo = this.keep(new THREE.SphereGeometry(0.62, 12, 10));
    const buoyStripeGeo = this.keep(new THREE.TorusGeometry(0.61, 0.085, 8, 18));
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const core = new THREE.Mesh(buoySphereGeo, buoyRedMat);
      core.castShadow = true;
      const stripe = new THREE.Mesh(buoyStripeGeo, buoyCreamMat);
      stripe.rotation.x = Math.PI * 0.5;
      const ring = new THREE.Mesh(this.keep(new THREE.TorusGeometry(0.22, 0.04, 6, 12)), brassContraptionMat);
      ring.position.y = 0.66;
      g.add(core, stripe, ring);
      this.scene.add(g);
      this.driftBuoyPool.push(g);
    }

    // 14c. Red Tape-Measure Disqualification Ribbon Pool (Stage 4 Judge-o-Matic Boss!)
    const ribbonRedMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0xd92c28,
        emissive: 0x6b0d0b,
        emissiveIntensity: 0.55,
        roughness: 0.48,
        metalness: 0.1,
      }),
    );
    const ribbonTickMat = this.keep(new THREE.MeshBasicMaterial({ color: 0xffe488 }));
    const ribbonGeo = this.keep(new THREE.BoxGeometry(0.42, 0.12, 1.8));
    const tickGeo = this.keep(new THREE.BoxGeometry(0.46, 0.14, 0.12));
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const strip = new THREE.Mesh(ribbonGeo, ribbonRedMat);
      strip.castShadow = true;
      g.add(strip);
      for (const tz of [-0.6, 0, 0.6]) {
        const tick = new THREE.Mesh(tickGeo, ribbonTickMat);
        tick.position.z = tz;
        g.add(tick);
      }
      this.scene.add(g);
      this.tapeRibbonPool.push(g);
    }

    // 14d. LORD ARCHIBALD'S JUDGE-O-MATIC CARRIAGE (Stage 4 Boss: rich brushed-brass & woven wool tartan contraption!)
    this.bossRoot = new THREE.Group();
    this.bossRoot.visible = false;
    const bossTartanTex = this.keep(createTartanFabricTexture(layout.seed + 611));
    const bossBrassTex = this.keep(createBrushedBrassTexture(layout.seed + 613));
    const bossBrassRoughTex = this.keep(createBrushedBrassRoughnessTexture(layout.seed + 617));
    this.bossBrassMat = this.keep(
      new THREE.MeshStandardMaterial({
        map: bossBrassTex,
        normalMap: tinNormalTex,
        normalScale: new THREE.Vector2(0.92, 0.92),
        roughnessMap: bossBrassRoughTex,
        roughness: 0.72,
        metalness: 0.84,
      }),
    );
    const bossDarkBrassMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0x8e6b2a,
        map: bossBrassTex,
        normalMap: tinNormalTex,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: bossBrassRoughTex,
        roughness: 0.78,
        metalness: 0.76,
      }),
    );
    const bossTartanMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        map: bossTartanTex,
        normalMap: woolNormalTex,
        normalScale: new THREE.Vector2(0.88, 0.88),
        bumpMap: woolBumpTex,
        bumpScale: 0.036,
        roughness: 0.93,
        metalness: 0.0,
        sheen: 0.88,
        sheenRoughness: 0.82,
        sheenColor: new THREE.Color(0xd48e66),
      }),
    );
    const bossHatMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: 0x20232a,
        normalMap: woolNormalTex,
        normalScale: new THREE.Vector2(0.58, 0.58),
        bumpMap: woolBumpTex,
        bumpScale: 0.025,
        roughness: 0.82,
        metalness: 0.04,
        sheen: 0.86,
        sheenRoughness: 0.72,
        sheenColor: new THREE.Color(0x626a7c),
      }),
    );
    const bossShadow = new THREE.Mesh(
      this.keep(new THREE.PlaneGeometry(5.8, 6.2)),
      this.keep(new THREE.MeshBasicMaterial({ map: contactAoTex, transparent: true, opacity: 0.86, depthWrite: false })),
    );
    bossShadow.rotation.x = -Math.PI * 0.5;
    bossShadow.position.y = 0.036;
    this.bossRoot.add(bossShadow);

    // Carriage deck, riveted brass corner posts & woven wool tartan pavilion body
    const deck = new THREE.Mesh(this.keep(new THREE.BoxGeometry(3.4, 0.42, 4.0)), this.bossBrassMat);
    deck.position.set(0, 0.95, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    const cabin = new THREE.Mesh(this.keep(new THREE.BoxGeometry(2.75, 2.05, 2.95)), bossTartanMat);
    cabin.position.set(0, 2.18, -0.15);
    cabin.castShadow = true;
    cabin.receiveShadow = true;
    const roofTrim = new THREE.Mesh(this.keep(new THREE.BoxGeometry(3.05, 0.24, 3.25)), this.bossBrassMat);
    roofTrim.position.set(0, 3.28, -0.15);
    roofTrim.castShadow = true;
    this.bossRoot.add(deck, cabin, roofTrim);

    const pillarGeo = this.keep(new THREE.CylinderGeometry(0.11, 0.13, 2.1, 8));
    for (const [px, pz] of [
      [-1.38, 1.32],
      [1.38, 1.32],
      [-1.38, -1.62],
      [1.38, -1.62],
    ] as const) {
      const pillar = new THREE.Mesh(pillarGeo, bossDarkBrassMat);
      pillar.position.set(px, 2.18, pz);
      pillar.castShadow = true;
      this.bossRoot.add(pillar);
    }

    // Lord Archibald's spring-bouncing velvet Top Hat on a real coiled brass spring!
    this.bossHatGroup = new THREE.Group();
    this.bossHatGroup.position.set(0, 3.48, -0.1);
    const hatSpring = new THREE.Mesh(
      this.keep(new THREE.TorusGeometry(0.28, 0.045, 7, 16)),
      this.bossBrassMat,
    );
    hatSpring.rotation.x = Math.PI * 0.5 + 0.2;
    hatSpring.position.y = -0.08;
    const hatBrim = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(1.18, 1.2, 0.14, 18)), bossHatMat);
    const hatCrown = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.78, 0.68, 1.24, 18)), bossHatMat);
    hatCrown.position.y = 0.62;
    hatCrown.castShadow = true;
    const hatRibbon = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.71, 0.71, 0.22, 18)), ribbonRedMat);
    hatRibbon.position.y = 0.16;
    const hatFeather = new THREE.Mesh(
      this.keep(new THREE.ConeGeometry(0.11, 0.72, 6)),
      this.keep(new THREE.MeshPhysicalMaterial({ color: 0xf7e7be, roughness: 0.94, sheen: 1.0 })),
    );
    hatFeather.position.set(0.68, 0.72, 0.2);
    hatFeather.rotation.z = -0.45;
    this.bossHatGroup.add(hatSpring, hatBrim, hatCrown, hatRibbon, hatFeather);
    this.bossRoot.add(this.bossHatGroup);

    // Sculpted curled handlebar wool moustache (`TubeGeometry` with jaunty curled tips!)
    const stacheMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: 0xf5efe2,
        normalMap: woolNormalTex,
        normalScale: new THREE.Vector2(0.92, 0.92),
        bumpMap: woolBumpTex,
        bumpScale: 0.055,
        roughness: 0.96,
        metalness: 0,
        sheen: 1.0,
        sheenRoughness: 0.74,
        sheenColor: new THREE.Color(0xfffaf0),
      }),
    );
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.05, 2.04, 1.44),
        new THREE.Vector3(side * 0.42, 1.92, 1.56),
        new THREE.Vector3(side * 0.78, 1.96, 1.48),
        new THREE.Vector3(side * 0.96, 2.22, 1.38),
        new THREE.Vector3(side * 0.82, 2.34, 1.36),
      ]);
      const curl = new THREE.Mesh(this.keep(new THREE.TubeGeometry(curve, 16, 0.135, 8, false)), stacheMat);
      curl.castShadow = true;
      this.bossRoot.add(curl);
    }

    // Dual flared brass flank trumpets that puff wool-smoke rings!
    for (const side of [-1, 1]) {
      const trumpet = new THREE.Group();
      trumpet.position.set(side * 1.62, 2.68, 0.72);
      trumpet.rotation.set(0.28, side * 0.35, side * -0.18);
      const tube = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.08, 0.06, 0.85, 10)), this.bossBrassMat);
      tube.rotation.x = Math.PI * 0.5;
      const bell = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.28, 0.09, 0.36, 14, 1, true)), this.bossBrassMat);
      bell.rotation.x = -Math.PI * 0.5;
      bell.position.z = 0.52;
      trumpet.add(tube, bell);
      this.bossRoot.add(trumpet);
    }

    // Popping 3D Stop-Motion Judging Scorecards (`11/10`, `TOO FLUFFY!`, `ILLEGALLY WOOLEY!`)
    const cardSpecs: readonly [string, string, string][] = [
      ["11/10", "TOO FLUFFY!", "#c94232"],
      ["TOO", "FLUFFY!", "#2a6f8a"],
      ["ILLEGALLY", "WOOLEY!", "#8c3c94"],
      ["OH MY", "WOOLNESS!", "#b87a1c"],
    ];
    const paddleStickGeo = this.keep(new THREE.CylinderGeometry(0.045, 0.05, 0.9, 6));
    const paddleStickMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.9 }));
    const cardGeo = this.keep(new THREE.BoxGeometry(2.15, 1.48, 0.08));
    for (let i = 0; i < cardSpecs.length; i++) {
      const [head, sub, hex] = cardSpecs[i]!;
      const grp = new THREE.Group();
      const stick = new THREE.Mesh(paddleStickGeo, paddleStickMat);
      stick.position.y = -0.78;
      const tex = this.keep(createScorecardTexture(head, sub, hex));
      const cardMat = this.keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 }));
      const card = new THREE.Mesh(cardGeo, cardMat);
      grp.add(stick, card);
      grp.visible = false;
      this.bossRoot.add(grp);
      this.bossScorecards.push({ group: grp, life: 0, maxLife: 2.2, velY: 0, rotZ: 0 });
    }

    // 4 Giant Spoked Brushed-Brass Carriage Wheels
    const wheelRimGeo = this.keep(new THREE.TorusGeometry(0.78, 0.11, 10, 22));
    const wheelHubGeo = this.keep(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12));
    const wheelSpokeGeo = this.keep(new THREE.CylinderGeometry(0.042, 0.042, 1.48, 6));
    for (const [wx, wz] of [
      [-1.82, 1.28],
      [1.82, 1.28],
      [-1.82, -1.28],
      [1.82, -1.28],
    ] as const) {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(wx, 0.86, wz);
      const rim = new THREE.Mesh(wheelRimGeo, this.bossBrassMat);
      rim.rotation.y = Math.PI * 0.5;
      rim.castShadow = true;
      const hub = new THREE.Mesh(wheelHubGeo, bossDarkBrassMat);
      hub.rotation.z = Math.PI * 0.5;
      hub.castShadow = true;
      wheelGroup.add(rim, hub);
      for (let s = 0; s < 4; s++) {
        const spoke = new THREE.Mesh(wheelSpokeGeo, bossDarkBrassMat);
        spoke.rotation.x = (s / 4) * Math.PI;
        spoke.castShadow = true;
        wheelGroup.add(spoke);
      }
      this.bossRoot.add(wheelGroup);
      this.bossWheels.push(wheelGroup);
    }

    // 6 Breakable Glowing Antique-Brass Coil Springs mounted around the lower carriage chassis!
    const springGeo = this.keep(new THREE.TorusGeometry(0.24, 0.085, 8, 18));
    const springMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0xffd54f,
        map: bossBrassTex,
        normalMap: tinNormalTex,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: bossBrassRoughTex,
        emissive: 0x9c6210,
        emissiveIntensity: 0.58,
        roughness: 0.55,
        metalness: 0.88,
      }),
    );
    const springCoords: readonly [number, number, number][] = [
      [-1.45, 0.72, 1.88],
      [0.0, 0.72, 2.05],
      [1.45, 0.72, 1.88],
      [-1.68, 1.22, 0.0],
      [1.68, 1.22, 0.0],
      [0.0, 0.72, -2.02],
    ];
    for (const [sx, sy, sz] of springCoords) {
      const sp = new THREE.Mesh(springGeo, springMat);
      sp.position.set(sx, sy, sz);
      sp.rotation.x = Math.PI * 0.5;
      sp.castShadow = true;
      this.bossRoot.add(sp);
      this.bossSprings.push(sp);
    }

    // Sweeping Spring-Bouncing Oversized Golden Monocle Spotlight Turret + Eyebrow!
    this.bossTurret = new THREE.Group();
    this.bossTurret.position.set(0, 2.55, 1.38);
    this.bossMonocleGroup = new THREE.Group();
    const monocleRim = new THREE.Mesh(this.keep(new THREE.TorusGeometry(0.52, 0.082, 8, 20)), this.bossBrassMat);
    const monocleLens = new THREE.Mesh(
      this.keep(new THREE.CircleGeometry(0.46, 18)),
      this.keep(new THREE.MeshBasicMaterial({ color: 0xfff5c0, side: THREE.DoubleSide, transparent: true, opacity: 0.86 })),
    );
    const monocleBrow = new THREE.Mesh(this.keep(new THREE.CapsuleGeometry(0.11, 0.65, 5, 8)), stacheMat);
    monocleBrow.rotation.z = Math.PI * 0.5 - 0.16;
    monocleBrow.position.set(0, 0.64, 0.08);
    const monocleChain = new THREE.Mesh(this.keep(new THREE.TorusGeometry(0.32, 0.022, 6, 16, Math.PI)), this.bossBrassMat);
    monocleChain.position.set(0.58, -0.22, 0);
    monocleChain.rotation.z = Math.PI * 0.88;
    this.bossMonocleGroup.add(monocleRim, monocleLens, monocleBrow, monocleChain);
    const spotCone = new THREE.Mesh(
      this.keep(new THREE.ConeGeometry(2.6, JUDGE_BOSS.spotlightRange, 16, 1, true)),
      this.keep(
        new THREE.MeshBasicMaterial({
          color: 0xffe488,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    spotCone.rotation.x = -Math.PI * 0.5;
    spotCone.position.set(0, -0.5, JUDGE_BOSS.spotlightRange * 0.52);
    this.bossTurret.add(this.bossMonocleGroup, spotCone);
    this.bossRoot.add(this.bossTurret);

    // Dazzle Ring shown when Braided Show-Bangs cows dazzle Lord Archibald!
    this.bossDazzleRing = new THREE.Mesh(
      this.keep(new THREE.TorusGeometry(2.35, 0.09, 8, 28)),
      this.keep(new THREE.MeshBasicMaterial({ color: 0xffdf78, transparent: true, opacity: 0.78, depthWrite: false })),
    );
    this.bossDazzleRing.rotation.x = Math.PI * 0.5;
    this.bossDazzleRing.position.set(0, 3.65, 0);
    this.bossDazzleRing.visible = false;
    this.bossRoot.add(this.bossDazzleRing);

    const bossTagTex = this.keep(
      createTagTexture("JUDGE-O-MATIC CARRIAGE", "LORD ARCHIBALD · SMASH BRASS SPRINGS!", "rgba(96,24,28,0.92)", "#f6d46b"),
    );
    const bossTag = new THREE.Sprite(this.keep(new THREE.SpriteMaterial({ map: bossTagTex, transparent: true })));
    bossTag.position.set(0, 5.25, 0);
    bossTag.scale.set(4.6, 1.35, 1);
    this.bossRoot.add(bossTag);
    this.scene.add(this.bossRoot);

    // 15. Forage Food Pool & Golden Seed Pod Pool
    const foodGeo = this.keep(new THREE.DodecahedronGeometry(0.32, 0));
    for (let i = 0; i < 14; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const mat = this.keep(
        new THREE.MeshStandardMaterial({
          color: 0xc29e53,
          bumpMap: woolBumpTex,
          bumpScale: 0.04,
          roughness: 0.94,
          metalness: 0,
        }),
      );
      const base = new THREE.Mesh(foodGeo, mat);
      base.scale.set(1.2, 0.72, 1.1);
      base.position.y = 0.24;
      base.castShadow = true;
      group.add(base);
      this.scene.add(group);
      this.foodPool.push({ group, base, mat });
    }

    const seedCoreGeo = this.keep(new THREE.SphereGeometry(0.24, 10, 8));
    const seedCoreMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: PALETTE.seedGoldHex,
        roughness: 0.52,
        metalness: 0.24,
        emissive: 0x6b4f12,
        emissiveIntensity: 0.42,
      }),
    );
    const seedRingGeo = this.keep(new THREE.TorusGeometry(0.36, 0.035, 6, 16));
    const seedRingMat = this.keep(new THREE.MeshBasicMaterial({ color: PALETTE.seedGlowHex }));
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const core = new THREE.Mesh(seedCoreGeo, seedCoreMat);
      core.position.y = 0.34;
      core.scale.set(0.9, 1.15, 0.9);
      core.castShadow = true;
      const ring = new THREE.Mesh(seedRingGeo, seedRingMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = 0.1;
      g.add(core, ring);
      this.scene.add(g);
      this.seedPool.push(g);
    }

    // 16. First-Person Knit-Sweater Hands + Carved Wooden Bristle Brush (`org1.jpg` panel 2!)
    this.handsGroup = new THREE.Group();
    this.camera.add(this.handsGroup);
    this.scene.add(this.camera);

    const sleeveMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        map: knitOatTex,
        bumpMap: woolBumpTex,
        bumpScale: 0.035,
        roughness: 0.93,
        metalness: 0,
        sheen: 0.85,
        sheenRoughness: 0.88,
        sheenColor: new THREE.Color(0xf0e4cc),
      }),
    );
    const brushWoodMat = this.keep(
      new THREE.MeshStandardMaterial({
        map: driftwoodTex,
        normalMap: driftwoodNormalTex,
        normalScale: new THREE.Vector2(0.85, 0.85),
        color: PALETTE.brushWoodHex,
        roughness: 0.72,
        metalness: 0.03,
      }),
    );
    const leatherStrapMat = this.keep(
      new THREE.MeshStandardMaterial({ color: 0x4b2a17, roughness: 0.68, metalness: 0.06 }),
    );
    const bristleMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: PALETTE.brushBristleHex,
        normalMap: woolNormalTex,
        normalScale: new THREE.Vector2(0.95, 0.95),
        bumpMap: woolBumpTex,
        bumpScale: 0.055,
        roughness: 0.95,
        metalness: 0,
        sheen: 0.75,
        sheenRoughness: 0.85,
        sheenColor: new THREE.Color(0xf6e2bc),
      }),
    );

    const leftSleeve = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.065, 0.078, 0.34, 8)), sleeveMat);
    leftSleeve.rotation.x = Math.PI * 0.44;
    leftSleeve.position.set(-0.34, -0.34, -0.44);
    const leftPalm = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.068, 8, 7)), skinMat);
    leftPalm.position.set(-0.31, -0.28, -0.58);
    this.handsGroup.add(leftSleeve, leftPalm);

    for (let i = 0; i < RULES.maxCarryFood; i++) {
      const mat = this.keep(new THREE.MeshStandardMaterial({ color: 0xc29e53, roughness: 0.94, metalness: 0 }));
      const m = new THREE.Mesh(this.keep(new THREE.DodecahedronGeometry(0.085, 0)), mat);
      m.position.set(-0.34 + i * 0.075, -0.21 + (i % 2) * 0.04, -0.62);
      m.visible = false;
      this.handsGroup.add(m);
      this.handFoodMeshes.push(m);
      this.handFoodMats.push(mat);
    }
    for (let i = 0; i < RULES.maxCarrySeeds; i++) {
      const s = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.052, 8, 7)), seedCoreMat);
      s.position.set(-0.18 + i * 0.058, -0.27, -0.58);
      s.visible = false;
      this.handsGroup.add(s);
      this.handSeedMeshes.push(s);
    }

    this.brushPivot = new THREE.Group();
    this.brushPivot.position.set(0.35, -0.3, -0.46);
    const rightSleeve = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.065, 0.078, 0.34, 8)), sleeveMat);
    rightSleeve.rotation.x = Math.PI * 0.45;
    rightSleeve.position.set(0.02, -0.04, 0.08);
    const rightHand = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.066, 8, 7)), skinMat);
    rightHand.position.set(0, 0.0, -0.08);

    this.brushMeshGroup = new THREE.Group();
    this.brushMeshGroup.position.set(-0.02, 0.03, -0.14);
    this.brushMeshGroup.rotation.set(0.35, 0.28, 0.15);
    const brushHandle = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.018, 0.025, 0.24, 12)), brushWoodMat);
    brushHandle.rotation.x = Math.PI * 0.5;
    brushHandle.position.set(0, 0, -0.05);
    const brushFerrule = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.024, 0.024, 0.032, 10)), leatherStrapMat);
    brushFerrule.rotation.x = Math.PI * 0.5;
    brushFerrule.position.set(0, 0.003, -0.13);
    const brushHead = new THREE.Mesh(this.keep(new THREE.CapsuleGeometry(0.044, 0.075, 6, 12)), brushWoodMat);
    brushHead.rotation.x = Math.PI * 0.5;
    brushHead.scale.set(1.12, 1.0, 0.56);
    brushHead.position.set(0, 0.012, -0.205);
    const bristleBed = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.084, 0.045, 0.115)), bristleMat);
    bristleBed.position.set(0, -0.028, -0.205);
    this.brushMeshGroup.add(brushHandle, brushFerrule, brushHead, bristleBed);
    // Individual tactile boar-bristle tuft clusters along the brush bottom for macro close-up craft!
    const bristleTuftGeo = this.keep(new THREE.CylinderGeometry(0.009, 0.013, 0.048, 6));
    for (let bx = -1; bx <= 1; bx++) {
      for (let bz = -2; bz <= 2; bz++) {
        const tuft = new THREE.Mesh(bristleTuftGeo, bristleMat);
        tuft.position.set(bx * 0.026, -0.048, -0.205 + bz * 0.023);
        tuft.rotation.z = bx * 0.09;
        this.brushMeshGroup.add(tuft);
      }
    }

    // Swappable Brush [2]: AMBER STATIC COMB (translucent golden-amber teeth + blue-gold static coil!)
    this.brushStaticGroup = new THREE.Group();
    this.brushStaticGroup.position.set(-0.02, 0.03, -0.14);
    this.brushStaticGroup.rotation.set(0.35, 0.28, 0.15);
    this.brushStaticGroup.visible = false;
    const amberMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: 0xe6a12c,
        emissive: 0x6b3a08,
        emissiveIntensity: 0.42,
        roughness: 0.22,
        metalness: 0.08,
        clearcoat: 0.9,
      }),
    );
    const staticCoilMat = this.keep(
      new THREE.MeshBasicMaterial({ color: 0x74c6ff }),
    );
    const combSpine = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.032, 0.034, 0.26)), amberMat);
    combSpine.position.set(0, 0.015, -0.13);
    const combCoil = new THREE.Mesh(this.keep(new THREE.TorusGeometry(0.024, 0.006, 6, 14)), staticCoilMat);
    combCoil.position.set(0, 0.015, -0.06);
    this.brushStaticGroup.add(combSpine, combCoil);
    const toothGeo = this.keep(new THREE.CylinderGeometry(0.004, 0.006, 0.068, 6));
    for (let t = 0; t < 8; t++) {
      const tooth = new THREE.Mesh(toothGeo, amberMat);
      tooth.position.set(0, -0.028, -0.23 + t * 0.024);
      this.brushStaticGroup.add(tooth);
    }

    // Swappable Brush [3]: DRIFTWOOD KELP-WHISK (pale bleached driftwood + emerald sea-kelp whisk strands!)
    this.brushKelpGroup = new THREE.Group();
    this.brushKelpGroup.position.set(-0.02, 0.03, -0.14);
    this.brushKelpGroup.rotation.set(0.35, 0.28, 0.15);
    this.brushKelpGroup.visible = false;
    const whiskHandle = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.016, 0.023, 0.22, 10)), driftMat);
    whiskHandle.rotation.x = Math.PI * 0.5;
    whiskHandle.position.set(0, 0, -0.05);
    const kelpWhiskMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0x2ba16a,
        emissive: 0x0e462d,
        emissiveIntensity: 0.48,
        roughness: 0.7,
        metalness: 0.05,
      }),
    );
    const whiskPearl = new THREE.Mesh(
      this.keep(new THREE.SphereGeometry(0.026, 8, 7)),
      this.keep(new THREE.MeshBasicMaterial({ color: 0x8ef5cf })),
    );
    whiskPearl.position.set(0, 0.004, -0.14);
    this.brushKelpGroup.add(whiskHandle, whiskPearl);
    const strandGeo = this.keep(new THREE.ConeGeometry(0.016, 0.14, 6));
    strandGeo.rotateX(-Math.PI * 0.5);
    for (let s = 0; s < 7; s++) {
      const ang = (s / 7) * Math.PI * 2;
      const strand = new THREE.Mesh(strandGeo, kelpWhiskMat);
      strand.position.set(Math.cos(ang) * 0.032, Math.sin(ang) * 0.028, -0.21);
      strand.rotation.set(Math.sin(ang) * 0.26, -Math.cos(ang) * 0.26, 0);
      this.brushKelpGroup.add(strand);
    }

    this.brushPivot.add(rightSleeve, rightHand, this.brushMeshGroup, this.brushStaticGroup, this.brushKelpGroup);
    this.handsGroup.add(this.brushPivot);

    this.viewModel = new FirstPersonViewModel(this.scene.environment);
    this.owned.push(this.viewModel);

    // 17. Pre-allocated 96-slot Stop-Motion Particle Pool:
    // Soft rounded woolly tufts for wool/dust/petals/feathers + compact shards for bolts/splinters.
    this.particleWoolGeo = this.keep(new THREE.SphereGeometry(0.044, 12, 10));
    this.particleShardGeo = this.keep(new THREE.IcosahedronGeometry(0.052, 0));
    for (let i = 0; i < 96; i++) {
      const mat = this.keep(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.96,
          metalness: 0.0,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(this.particleWoolGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        mat,
        active: false,
        kind: "wool",
        vx: 0,
        vy: 0,
        vz: 0,
        spinX: 0,
        spinZ: 0,
        gravity: 6,
        drag: 2.2,
        life: 0,
        maxLife: 0.45,
        baseScale: 1,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        maxOpacity: 0.85,
      });
    }

    // 17b. Pooled 60 fps Hyper-Detail Micro-Motion System (sunlit dust motes, sea-spray mist,
    // fine brushing wool-fluff fibers & warm sheen glints, and Rage Charge sparks/gears/shockwaves)
    this.microDetail = this.keep(new MicroDetailSystem(this.scene, layout.seed + 511));

    // 18. Miniature Diorama Tilt-Shift Depth-of-Field Pass (graceful fallback if unsupported)
    let tiltShift: MiniatureTiltShiftPass | null = null;
    try {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      tiltShift = new MiniatureTiltShiftPass(size.x || 1280, size.y || 720);
      this.owned.push(tiltShift);
    } catch {
      tiltShift = null;
    }
    this.tiltShift = tiltShift;
    void this.dressTreegenRocks();
  }

  async warmup(): Promise<void> {
    await Promise.all([this.dressTreegenRocks(), this.dressLandMaps()]);
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((object) => {
      if (!object.visible) {
        hidden.push(object);
        object.visible = true;
      }
    });
    await warmupRenderer(this.renderer, this.scene, this.camera);
    for (const object of hidden) object.visible = false;
  }

  private async dressLandMaps(): Promise<void> {
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 500;
    try {
      const maps = await loadHighlandLandMaps(this.renderer, mobile);
      this.keep(maps.turf);
      this.keep(maps.detail);
      this.keep(maps.normal);
      const terrainMat = this.terrainMesh?.material;
      if (terrainMat instanceof THREE.MeshPhysicalMaterial) {
        terrainMat.map = maps.detail;
        terrainMat.normalMap = maps.normal;
        terrainMat.needsUpdate = true;
      }
      for (const mat of this.turfMapped) {
        mat.map = maps.turf;
        mat.needsUpdate = true;
      }
    } catch {
      // Canvas turf and terrain maps stay in place if the compressed set is unavailable.
    }
  }

  private dressTreegenRocks(): Promise<void> {
    if (!this.treegenRocksPromise) this.treegenRocksPromise = this.loadTreegenRocks();
    return this.treegenRocksPromise;
  }

  private async loadTreegenRocks(): Promise<void> {
    if (this.treegenRocksReady || !this.treegenRocks.length) return;
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 500;
    const kit = await loadHighlandRock(this.renderer, mobile ? "mobile" : "game");
    this.keep(kit.geometry);
    this.keep(kit.material);
    for (const rock of this.treegenRocks) {
      const spec = rock.userData.treegenRock as { width: number; height: number; groundY: number };
      rock.geometry = kit.geometry;
      rock.material = kit.material;
      rock.scale.set(spec.width, spec.height, spec.width);
      // Sink the base into the wool so the boulder meets the turf instead of resting on it.
      rock.position.y = spec.groundY - spec.height * 0.08;
    }
    this.treegenRocksReady = true;
  }

  compileNow(): void {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((object) => {
      if (!object.visible) {
        hidden.push(object);
        object.visible = true;
      }
    });
    this.renderer.compile(this.scene, this.camera);
    for (const object of hidden) object.visible = false;
  }

  /**
   * Optional runtime asset hook: applies loaded TRELLIS.2 + Blender 5.2.1 + SkinTokens diorama GLBs
   * (`highland-cow.glb`, `farmer.glb`, `robo-mower.glb`, `seagull.glb`, `coastal-hut.glb`, `farmer-brush.glb`)
   * and ComfyUI matte PBR textures from `public/assets/manifest.json` while keeping procedural fallbacks intact.
   */
  applyOptionalAssets(loaded: LoadedOptionalAssets): void {
    if (this.optionalAssetsRef === loaded) return;
    this.optionalAssetsRef = loaded;

    const woolAlbedo = loaded.textures.get("woolFeltAlbedo");
    const woolBump = loaded.textures.get("woolFeltBump");
    if (woolAlbedo || woolBump) {
      for (const rig of this.cowRigs) {
        if (woolAlbedo) {
          rig.woolMat.map = woolAlbedo;
          rig.woolMat.needsUpdate = true;
        }
        if (woolBump) {
          rig.woolMat.bumpMap = woolBump;
          rig.fringeMat.bumpMap = woolBump;
          rig.woolMat.needsUpdate = true;
          rig.fringeMat.needsUpdate = true;
        }
      }
    }

    const driftAlbedo = loaded.textures.get("driftwoodAlbedo");
    if (driftAlbedo && this.driftMatRef) {
      this.driftMatRef.map = driftAlbedo;
      this.driftMatRef.needsUpdate = true;
    }

    const tinAlbedo = loaded.textures.get("galvanizedTinAlbedo");
    if (tinAlbedo) {
      for (const m of this.mowerPool) {
        m.bodyMat.map = tinAlbedo;
        m.bodyMat.needsUpdate = true;
      }
    }

    // 1. Highland Cow rigged GLB (`highland-cow.glb` or `cowAdult`/`cowCalf`) for ALL herd cows, calves, AND Rival Bull Barnacle!
    const unifiedCow = loaded.models.get("highlandCow");
    const adultGlb = loaded.models.get("cowAdult") ?? unifiedCow;
    const calfGlb = loaded.models.get("cowCalf") ?? unifiedCow;
    if (adultGlb || calfGlb) {
      for (const rig of this.cowRigs) {
        const isAdult = rig.scaleGroup.scale.x >= 0.95;
        const tpl = isAdult ? adultGlb : calfGlb;
        if (tpl) {
          attachOptionalCowGlb(rig, tpl, this.owned);
          if (rig.glbInstance) this.glbInstances.push(rig.glbInstance);
        }
      }
      const bullTpl = adultGlb ?? unifiedCow;
      if (bullTpl) {
        if (this.bullGlbInstance) {
          this.bullGlbInstance.dispose();
          if (this.bullGlbPivot) this.bullScaleGroup.remove(this.bullGlbPivot);
          this.bullGlbPivot = null;
          this.bullGlbInstance = null;
        }
        this.bullProceduralGroup.visible = false;
        const bullInst = instantiateDioramaGlb(bullTpl, "highlandBull", this.owned, {
          sheenHex: 0x9c6a4e,
          coatTintRgb: this.bullDef.glbCoatTint,
          cloneMaterials: true,
        });
        bullInst.root.name = "optional-hero-bull-glb";
        bullInst.root.rotation.y = Math.PI * 0.5;
        const bullPivot = new THREE.Group();
        bullPivot.name = "optional-hero-bull-pivot";
        bullPivot.scale.set(
          this.bullDef.glbProportion[0],
          this.bullDef.glbProportion[1],
          this.bullDef.glbProportion[2],
        );
        bullPivot.add(bullInst.root);
        this.bullScaleGroup.add(bullPivot);
        this.bullGlbPivot = bullPivot;
        this.bullGlbInstance = bullInst;
        this.glbInstances.push(bullInst);
      }
    }

    // 2. Rival Farmer rigged GLB (`farmer.glb` or `rivalFarmer`)
    const farmerGlb = loaded.models.get("farmer") ?? loaded.models.get("rivalFarmer");
    if (farmerGlb) {
      for (const f of this.farmerRigs) {
        f.proceduralGroup.visible = false;
        const inst = instantiateDioramaGlb(farmerGlb, "farmer", this.owned);
        f.bodyGroup.add(inst.root);
        f.glbInstance = inst;
        this.glbInstances.push(inst);
      }
    }

    // 3. Weathered-tin Robotic Mower GLB (`robo-mower.glb` or `mowerTrimmer`/`mowerMulcher`)
    const unifiedMower = loaded.models.get("roboMower");
    const trimmerGlb = loaded.models.get("mowerTrimmer") ?? unifiedMower;
    const mulcherGlb = loaded.models.get("mowerMulcher") ?? unifiedMower;
    if (trimmerGlb || mulcherGlb) {
      for (let i = 0; i < this.mowerPool.length; i++) {
        const m = this.mowerPool[i]!;
        const tpl = i >= 4 ? mulcherGlb : trimmerGlb;
        if (!tpl) continue;
        m.proceduralGroup.visible = false;
        const inst = instantiateDioramaGlb(tpl, "roboMower", this.owned);
        m.root.add(inst.root);
        m.glbInstance = inst;
        this.glbInstances.push(inst);
      }
    }

    // 4. Seagull rigged GLB (`seagull.glb`)
    const gullGlb = loaded.models.get("seagull");
    if (gullGlb) {
      for (const g of this.gullRigs) {
        g.proceduralGroup.visible = false;
        const inst = instantiateDioramaGlb(gullGlb, "seagull", this.owned);
        g.root.add(inst.root);
        g.glbInstance = inst;
        this.glbInstances.push(inst);
      }
    }

    // 5. Coastal Croft Hut GLB (`coastal-hut.glb`)
    const hutGlb = loaded.models.get("coastalHut");
    if (hutGlb) {
      for (const h of this.hutContainers) {
        h.procedural.visible = false;
        const inst = instantiateDioramaGlb(hutGlb, "coastalHut", this.owned);
        const s = h.width / 4.2;
        inst.root.scale.setScalar(s);
        h.root.add(inst.root);
        this.glbInstances.push(inst);
      }
    }

    // 6. Legacy First-Person Wooden Brush GLB (`farmer-brush.glb`) skipped when hero ViewModel is mounted
    const brushGlb = loaded.models.get("farmerBrush");
    if (brushGlb && !this.viewModel.isReady) {
      for (const child of [...this.brushMeshGroup.children]) {
        child.visible = false;
      }
      const inst = instantiateDioramaGlb(brushGlb, "farmerBrush", this.owned);
      this.brushMeshGroup.add(inst.root);
      this.glbInstances.push(inst);
    }
  }

  /** Spawns a stop-motion tactile burst (soft woolly tufts, mower bolts/sparks, hoof dust, gull feathers, splinters, petals). */
  spawnBurst(kind: BurstKind, x: number, y: number, z: number, colorHex?: number): void {
    // Keep bursts from spawning inside or directly on top of the camera lens.
    const camDx = x - this.camera.position.x;
    const camDz = z - this.camera.position.z;
    const camHorizDist = Math.hypot(camDx, camDz);
    if (kind === "wool" && camHorizDist < 1.35) {
      const forwardX = Math.sin(this.camera.rotation.y - Math.PI);
      const forwardZ = Math.cos(this.camera.rotation.y - Math.PI);
      const nx = camHorizDist > 0.05 ? camDx / camHorizDist : forwardX;
      const nz = camHorizDist > 0.05 ? camDz / camHorizDist : forwardZ;
      x = this.camera.position.x + nx * 1.45;
      z = this.camera.position.z + nz * 1.45;
    }

    const baseY = terrainHeight(x, z) + y;
    const isSoft = kind === "wool" || kind === "dust" || kind === "feathers" || kind === "petals";
    const rawCount =
      kind === "bolts" ? 12 : kind === "wool" ? 8 : kind === "feathers" ? 8 : kind === "dust" ? 7 : 8;
    const count = Math.max(2, Math.round(rawCount * this.qualityParticleScale));
    const tmpColor = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor]!;
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;

      const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.41;
      const spread = kind === "bolts" ? 3.8 : kind === "wool" ? 1.25 : kind === "feathers" ? 1.9 : 2.1;
      const speed = spread * (0.55 + ((i * 37) % 10) * 0.05);

      slot.active = true;
      slot.kind = kind;
      slot.mesh.geometry = isSoft ? this.particleWoolGeo : this.particleShardGeo;
      slot.mat.depthWrite = !isSoft;
      slot.mat.roughness = isSoft ? 0.96 : 0.45;
      slot.mat.metalness = isSoft ? 0.0 : 0.55;
      slot.mesh.visible = true;
      slot.mesh.position.set(x + Math.cos(ang) * 0.16, baseY + (i % 3) * 0.07, z + Math.sin(ang) * 0.16);
      slot.vx = Math.cos(ang) * speed;
      slot.vz = Math.sin(ang) * speed;

      if (kind === "wool") {
        slot.vy = 1.05 + (i % 3) * 0.28;
        slot.gravity = 2.1;
        slot.drag = 4.2;
        slot.maxLife = 0.44 + (i % 2) * 0.08;
        slot.baseScale = 0.72 + (i % 3) * 0.15;
        slot.scaleX = slot.baseScale * 1.15;
        slot.scaleY = slot.baseScale * 0.88;
        slot.scaleZ = slot.baseScale * 1.05;
        slot.maxOpacity = 0.82;
        tmpColor.setHex(colorHex ?? PALETTE.coatGingerHex).lerp(new THREE.Color(0xfaeed6), 0.32 + (i % 3) * 0.1);
        slot.mat.color.copy(tmpColor);
      } else if (kind === "bolts") {
        slot.vy = 2.8 + (i % 4) * 0.65;
        slot.gravity = 11.5;
        slot.drag = 1.2;
        slot.maxLife = 0.58;
        slot.baseScale = i % 3 === 0 ? 0.58 : 0.82;
        slot.scaleX = slot.baseScale;
        slot.scaleY = slot.baseScale * 0.68;
        slot.scaleZ = slot.baseScale * 1.35;
        slot.maxOpacity = 0.94;
        slot.mat.color.setHex(
          i % 3 === 0 ? PALETTE.goldenBellHex : i % 2 === 0 ? PALETTE.mowerWheelRustHex : 0x454b4f,
        );
      } else if (kind === "feathers") {
        slot.vy = 1.25 + (i % 3) * 0.32;
        slot.gravity = 1.4;
        slot.drag = 4.4;
        slot.maxLife = 0.78;
        slot.baseScale = 0.85;
        slot.scaleX = 1.35;
        slot.scaleY = 0.32;
        slot.scaleZ = 0.72;
        slot.maxOpacity = 0.86;
        slot.mat.color.setHex(PALETTE.gullWhiteHex);
      } else if (kind === "dust") {
        slot.vy = 0.75 + (i % 3) * 0.25;
        slot.gravity = 1.3;
        slot.drag = 3.8;
        slot.maxLife = 0.44;
        slot.baseScale = 0.92 + (i % 3) * 0.18;
        slot.scaleX = slot.baseScale;
        slot.scaleY = slot.baseScale * 0.8;
        slot.scaleZ = slot.baseScale;
        slot.maxOpacity = 0.55;
        slot.mat.color.setHex(colorHex ?? PALETTE.drySandHex);
      } else if (kind === "splinters") {
        slot.vy = 2.4 + (i % 4) * 0.45;
        slot.gravity = 10.2;
        slot.drag = 1.6;
        slot.maxLife = 0.6;
        slot.baseScale = 0.95;
        slot.scaleX = 0.42;
        slot.scaleY = 0.34;
        slot.scaleZ = 1.55;
        slot.maxOpacity = 0.92;
        slot.mat.color.setHex(PALETTE.driftwoodHex);
      } else {
        slot.vy = 1.65 + (i % 3) * 0.35;
        slot.gravity = 3.1;
        slot.drag = 3.2;
        slot.maxLife = 0.58;
        slot.baseScale = 0.78;
        slot.scaleX = 1.05;
        slot.scaleY = 0.48;
        slot.scaleZ = 1.05;
        slot.maxOpacity = 0.86;
        slot.mat.color.setHex(colorHex ?? (i % 2 === 0 ? PALETTE.goldenBellHex : 0xf4efe0));
      }
      slot.life = slot.maxLife;
      slot.spinX = (i % 2 === 0 ? 1 : -1) * (isSoft ? 2.4 : 5.2);
      slot.spinZ = (i % 3 === 0 ? 1 : -1) * (isSoft ? 2.1 : 4.4);
      const camD = this.camera.position.distanceTo(slot.mesh.position);
      const nearFade = camD < 0.95 ? 0 : Math.min(1, (camD - 0.95) / 1.05);
      slot.mesh.visible = camD >= 0.95;
      slot.mesh.scale.set(slot.scaleX * 0.65, slot.scaleY * 0.65, slot.scaleZ * 0.65);
      slot.mat.opacity = slot.maxOpacity * nearFade;
    }
  }

  /** Emits fine 60 fps floating wool-fluff micro-fibers, curled fleece locks & dandelion puffs when brushing a cow up close. */
  spawnBrushMicroFibers(x: number, yOffset: number, z: number, coatHex: number, count = 36, combo = 1): void {
    this.microDetail.spawnBrushMicroFibers(x, yOffset, z, coatHex, count, combo);
  }

  /** Emits a high-fps microsecond-feel Rage Charge impact burst (stretched sparks, tumbling tin bolts/gears, wool shockwave ring). */
  spawnRageImpactMicroBurst(x: number, yOffset: number, z: number, heavy = false): void {
    this.microDetail.spawnRageImpactMicroBurst(x, yOffset, z, heavy);
    if (heavy) this.triggerScorecardPop();
  }

  /** Emits a crackling 60 fps blue-gold Static Puffball wool-lightning zap arc between a cow and a threat! */
  spawnStaticZapArc(fromX: number, fromZ: number, toX: number, toZ: number): void {
    this.microDetail.spawnStaticZapArc(fromX, fromZ, toX, toZ);
  }

  /** Emits a 3-ring golden harmonic Synchronized Herd Moo Shockwave burst + pom-pom rain + standing-stone unison blink! */
  spawnMooShockwaveBurst(x: number, z: number, cowCount: number): void {
    this.microDetail.spawnMooShockwaveBurst(x, z, cowCount);
    this.stoneBlinkTimer = 0.72;
    this.triggerScorecardPop();
  }

  /** Pops one of Lord Archibald's absurd stop-motion judging scorecards into the air! */
  triggerScorecardPop(): void {
    if (this.bossScorecards.length === 0) return;
    const sc = this.bossScorecards[this.bossScorecardCursor]!;
    this.bossScorecardCursor = (this.bossScorecardCursor + 1) % this.bossScorecards.length;
    sc.life = sc.maxLife;
    sc.velY = 3.2;
    sc.rotZ = (this.bossScorecardCursor % 2 === 0 ? 1 : -1) * 0.24;
    sc.group.visible = true;
    sc.group.position.set((this.bossScorecardCursor % 2 === 0 ? 1 : -1) * 2.7, 2.55, 1.35);
    sc.group.rotation.set(0, 0, sc.rotZ);
  }

  /** Raycasts from normalized device coordinates (`[-1, 1]`) onto live cows for mobile direct touch-brushing! */
  pickCowAtNdc(ndcX: number, ndcY: number, cows: readonly { readonly id: number }[]): number | null {
    this.pickNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pickNdc, this.camera);
    const activeTargets: THREE.Object3D[] = [];
    for (let i = 0; i < cows.length; i++) {
      const rig = this.cowRigs[i];
      if (rig?.root.visible) activeTargets.push(rig.root);
    }
    if (activeTargets.length === 0) return null;
    const hits = this.raycaster.intersectObjects(activeTargets, true);
    if (hits.length === 0) return null;
    let obj: THREE.Object3D | null = hits[0]!.object;
    while (obj) {
      const idx = this.cowRigs.findIndex((r) => r.root === obj);
      if (idx >= 0 && cows[idx]) return cows[idx]!.id;
      obj = obj.parent;
    }
    return null;
  }

  /** Steps the pooled 60 fps coastal atmosphere & micro-detail buffers (separating real-time wind from slow-mo impacts). */
  stepMicroDetail(realDt: number, effectDt: number, elapsed: number, reducedMotion: boolean): void {
    this.microDetail.step(realDt, effectDt, elapsed, reducedMotion);
  }

  /** Advances pooled particle bursts with soft shrink easing and near-camera fade/cull. */
  stepParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.z += p.vz * dt;
      const floorY = terrainHeight(p.mesh.position.x, p.mesh.position.z) + 0.05;
      p.mesh.position.y = Math.max(floorY, p.mesh.position.y + p.vy * dt);
      p.mesh.rotation.x += p.spinX * dt;
      p.mesh.rotation.z += p.spinZ * dt;

      const frac = Math.max(0, p.life / p.maxLife);
      const age = 1 - frac;
      // Pop gently in on spawn, then shrink softly down as the tuft dissipates.
      const scaleCurve = age < 0.16 ? 0.65 + (age / 0.16) * 0.35 : Math.max(0.12, frac / 0.84);
      p.mesh.scale.set(p.scaleX * scaleCurve, p.scaleY * scaleCurve, p.scaleZ * scaleCurve);

      // Cull and fade particles approaching the camera near-plane so they never block the view.
      const camD = this.camera.position.distanceTo(p.mesh.position);
      if (camD < 0.95) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.visible = true;
      const nearFade = Math.min(1, (camD - 0.95) / 1.05);
      p.mat.opacity = Math.min(p.maxOpacity, frac * 1.45 * p.maxOpacity) * nearFade;
    }
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.tiltShift?.resize(buf.x || width, buf.y || height);
    this.viewModel.resize(width, height);
  }

  /** Applies adaptive quality: pixel ratio, draw distance, fog, shadows, post, and particles. */
  applyQuality(opts: {
    readonly pixelRatio: number;
    readonly farScale: number;
    readonly fogScale: number;
    readonly shadowScale: number;
    readonly postScale: number;
    readonly particleScale: number;
    readonly shadowMapSize: number;
    readonly lite?: boolean;
  }): void {
    this.tiltShift?.setLite(opts.lite === true);
    syncTiltShiftToDrawingBuffer(this.renderer, this.tiltShift, opts.pixelRatio);
    this.qualityFogScale = opts.fogScale;
    this.qualityPostScale = opts.postScale;
    this.qualityParticleScale = opts.particleScale;
    this.camera.far = Math.max(72, 260 * opts.farScale);
    this.camera.updateProjectionMatrix();
    const shadowSize = Math.max(256, Math.round(opts.shadowMapSize * Math.max(0.35, opts.shadowScale)));
    if (this.sunLight.shadow.mapSize.x !== shadowSize) {
      this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.sunLight.castShadow = opts.shadowScale > 0.2;
  }

  render(snap: StageSnapshot): void {
    const p = snap.player;
    const motion = snap.reducedMotion ? 0.18 : 1.0;
    const renderTime = snap.renderTime;
    const dt = Math.max(0, Math.min(0.1, renderTime - this.lastRenderElapsed));
    this.lastRenderElapsed = renderTime;
    this.lastSlowMoScale = snap.slowMoTimeScale;

    // Detect close-up cow proximity (for crisp macro portrait focus on wet eyes & brushable wool fringe)
    // and nearest forward subject distance (to dial up miniature tilt-shift on wide coastal vistas!).
    const lookX = Math.sin(p.yaw);
    const lookZ = Math.cos(p.yaw);
    let cowMacroTarget = 0;
    let nearestForwardSubjectDist = 14.0;
    for (const cow of snap.cows) {
      if (cow.state === "lost" || cow.state === "departed") continue;
      const dx = cow.x - p.x;
      const dz = cow.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        const facing = (dx * lookX + dz * lookZ) / dist;
        if (facing > 0.34 && dist < nearestForwardSubjectDist) {
          nearestForwardSubjectDist = dist;
        }
        if (dist < 4.2 && facing > 0.45) {
          const proximity = 1 - Math.min(1, (dist - 1.1) / 3.1);
          const brushBoost = p.brushSwingTimer > 0 ? 0.35 : 0;
          cowMacroTarget = Math.max(cowMacroTarget, Math.min(1, proximity * 0.85 + brushBoost));
        }
      }
    }
    for (const m of snap.mowers) {
      const dx = m.x - p.x;
      const dz = m.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        const facing = (dx * lookX + dz * lookZ) / dist;
        if (facing > 0.38 && dist < nearestForwardSubjectDist) {
          nearestForwardSubjectDist = dist;
        }
      }
    }
    for (const f of snap.rivalFarmers) {
      if (f.state === "hidden") continue;
      const dx = f.x - p.x;
      const dz = f.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        const facing = (dx * lookX + dz * lookZ) / dist;
        if (facing > 0.38 && dist < nearestForwardSubjectDist) {
          nearestForwardSubjectDist = dist;
        }
      }
    }
    if (snap.rivalBull.state !== "hidden") {
      const dx = snap.rivalBull.x - p.x;
      const dz = snap.rivalBull.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        const facing = (dx * lookX + dz * lookZ) / dist;
        if (facing > 0.38 && dist < nearestForwardSubjectDist) {
          nearestForwardSubjectDist = dist;
        }
      }
    }
    if (snap.judgeBoss.active) {
      const dx = snap.judgeBoss.x - p.x;
      const dz = snap.judgeBoss.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        const facing = (dx * lookX + dz * lookZ) / dist;
        if (facing > 0.34 && dist < nearestForwardSubjectDist) {
          nearestForwardSubjectDist = dist;
        }
      }
    }

    // Slow-mo Rage Charge macro lean-in toward the smashed tin mower / rival crash!
    const slowMoFocus = !snap.reducedMotion ? snap.slowMoFocus : null;
    const slowMoIntensity = slowMoFocus ? Math.max(0, Math.min(1, slowMoFocus.intensity)) : 0;
    const macroTarget = Math.max(cowMacroTarget, slowMoIntensity);
    if (dt > 0) {
      this.macroFocusStrength += (macroTarget - this.macroFocusStrength) * Math.min(1, dt * 8.5);
    } else {
      this.macroFocusStrength = macroTarget;
    }

    // Silky 60 fps first-person camera grounded to sculpted coastal terrain height (`terrainHeight`)
    const groundY = terrainHeight(p.x, p.z);
    const walkBob = Math.sin(p.hopPhase) * 0.045 * motion;
    const rageShake = p.rageTimer > 0 ? Math.sin(renderTime * 44) * 0.055 * motion : 0;
    const impactShakeX = snap.reducedMotion ? 0 : Math.sin(renderTime * 95) * snap.shakeIntensity;
    const impactShakeY = snap.reducedMotion ? 0 : Math.cos(renderTime * 82) * snap.shakeIntensity * 0.7;

    let leanX = 0;
    let leanY = 0;
    let leanZ = 0;
    if (slowMoFocus && slowMoIntensity > 0.01) {
      const lx = slowMoFocus.x - p.x;
      const lz = slowMoFocus.z - p.z;
      const dist = Math.hypot(lx, lz);
      if (dist > 0.4) {
        const pull = Math.min(0.62, dist * 0.22) * slowMoIntensity;
        leanX = (lx / dist) * pull;
        leanZ = (lz / dist) * pull;
        leanY = -0.09 * slowMoIntensity;
      }
    } else if (cowMacroTarget > 0.05 && p.brushSwingTimer > 0 && !snap.reducedMotion) {
      const brushLean = Math.sin((p.brushSwingTimer / 0.42) * Math.PI) * 0.14 * cowMacroTarget;
      leanX = lookX * brushLean;
      leanZ = lookZ * brushLean;
      leanY = -0.04 * cowMacroTarget;
    }

    this.camera.position.set(
      p.x + leanX + rageShake + impactShakeX,
      groundY + RULES.eyeHeight + walkBob + leanY + impactShakeY,
      p.z + leanZ,
    );
    this.camera.rotation.y = p.yaw + Math.PI;
    this.camera.rotation.x = p.pitch;
    this.camera.rotation.z =
      (p.rageTimer > 0 ? Math.sin(renderTime * 22) * 0.028 * motion : 0) +
      (slowMoIntensity > 0 ? Math.sin(renderTime * 16) * 0.022 * slowMoIntensity : 0);

    // Keep shadow frustum centered around the active player region so golden-hour raking shadows stay crisp!
    this.sunTarget.position.set(p.x, groundY, p.z + 4);
    this.sunLight.position.set(p.x + 22, groundY + 19, p.z - 15);
    this.sunTarget.updateMatrixWorld();

    // Dynamic 60 fps FOV punch during Highland Rage Charge + macro tighten during slow-mo impact / close brushing!
    const baseFov = p.rageTimer > 0 ? 66 + 8 * motion : p.calm ? 64 : 66;
    const macroFovPull = slowMoIntensity * 7.5 + cowMacroTarget * 3.2;
    const targetFov = Math.max(54, baseFov - macroFovPull * motion);
    if (Math.abs(this.camera.fov - targetFov) > 0.12) {
      this.camera.fov += (targetFov - this.camera.fov) * (dt > 0 ? Math.min(1, dt * 11) : 1);
      this.camera.updateProjectionMatrix();
    }

    // Track 60 fps camera sweep (yaw/pitch pan & fast dolly) and zoom energy (FOV sweeps, Rage punch, slow-mo zoom)
    // so MiniatureTiltShiftPass dials up strongly on wide coastal vistas, sweeps, and zooms while keeping cow close-ups crisp!
    let instantSweep = 0;
    let instantZoom = Math.max(slowMoIntensity * 0.95, p.rageTimer > 0 ? 0.72 : 0);
    if (this.hasCamHistory && dt > 0.0005) {
      const dYaw = Math.atan2(Math.sin(p.yaw - this.lastCamYaw), Math.cos(p.yaw - this.lastCamYaw));
      const angRate = (Math.abs(dYaw) + Math.abs(p.pitch - this.lastCamPitch)) / dt;
      const moveSpeed = Math.hypot(p.x - this.lastCamX, p.z - this.lastCamZ) / dt;
      const panSig = Math.max(0, Math.min(1, (angRate - 0.36) / 1.4));
      const dollySig = Math.max(0, Math.min(1, (moveSpeed - 5.2) / 4.8));
      instantSweep = Math.max(panSig, dollySig * 0.75);

      const fovRate = Math.abs(this.camera.fov - this.lastCamFov) / dt;
      const fovDelta = Math.abs(this.camera.fov - 66);
      const fovZoomSig = Math.max(
        Math.max(0, Math.min(1, (fovRate - 2.0) / 14.0)),
        cowMacroTarget < 0.25 ? Math.max(0, Math.min(1, (fovDelta - 1.2) / 6.5)) : 0,
      );
      instantZoom = Math.max(instantZoom, fovZoomSig);
    }
    if (dt > 0) {
      const sweepRate = instantSweep > this.sweepEnergy ? 11.0 : 3.6;
      const zoomRate = instantZoom > this.zoomEnergy ? 11.0 : 3.6;
      this.sweepEnergy += (instantSweep - this.sweepEnergy) * Math.min(1, dt * sweepRate);
      this.zoomEnergy += (instantZoom - this.zoomEnergy) * Math.min(1, dt * zoomRate);
    } else {
      this.sweepEnergy = instantSweep;
      this.zoomEnergy = instantZoom;
    }
    this.lastCamX = p.x;
    this.lastCamZ = p.z;
    this.lastCamYaw = p.yaw;
    this.lastCamPitch = p.pitch;
    this.lastCamFov = this.camera.fov;
    this.hasCamHistory = true;

    const tiltProfile = computeTiltShiftProfile({
      nearestForwardSubjectDist,
      cowCloseUp: cowMacroTarget,
      sweepEnergy: this.sweepEnergy,
      zoomEnergy: this.zoomEnergy,
      pitchRad: p.pitch,
    });
    if (dt > 0) {
      const blend = Math.min(1, dt * 7.5);
      this.tiltShiftFocusY += (tiltProfile.focusY - this.tiltShiftFocusY) * blend;
      this.tiltShiftStrength += (tiltProfile.blurStrength - this.tiltShiftStrength) * blend;
      this.tiltShiftBandHalfWidth += (tiltProfile.bandHalfWidth - this.tiltShiftBandHalfWidth) * blend;
    } else {
      this.tiltShiftFocusY = tiltProfile.focusY;
      this.tiltShiftStrength = tiltProfile.blurStrength;
      this.tiltShiftBandHalfWidth = tiltProfile.bandHalfWidth;
    }

    // Silky 60 fps spring-damped first-person wooden bristle brush stroke & carried items
    const targetSwing = p.brushSwingTimer > 0 ? Math.sin((p.brushSwingTimer / 0.42) * Math.PI) : 0;
    if (dt > 0) {
      const spring = stepDampedSpring(this.brushSpringPos, this.brushSpringVel, targetSwing, 130, 14, dt);
      this.brushSpringPos = spring.pos;
      this.brushSpringVel = spring.vel;
    } else {
      this.brushSpringPos = targetSwing;
      this.brushSpringVel = 0;
    }
    const swing = this.brushSpringPos;
    const idleBreath = Math.sin(renderTime * 2.4) * 0.009 * motion;
    this.brushPivot.position.set(
      0.36 - swing * 0.25,
      -0.3 + swing * 0.12 + idleBreath,
      -0.46 - swing * 0.2,
    );
    this.brushPivot.rotation.set(swing * 0.44, swing * 0.58, swing * 0.36 + idleBreath * 1.4);

    // Toggle active swappable tactile brush strictly via table fields (`1` Oak Boar, `2` Amber Static, `3` Kelp-Whisk)
    const brushDef = BRUSHES[snap.activeBrush];
    const isStaticBrush = brushDef.staticChargeBoost > 0;
    const isKelpBrush = brushDef.wideSweepRadius > 0;
    this.brushMeshGroup.visible = !isStaticBrush && !isKelpBrush;
    this.brushStaticGroup.visible = isStaticBrush;
    this.brushKelpGroup.visible = isKelpBrush;

    // Subtle atmospheric fog tint during Weird Coastal Anomalies (Bioluminescent Kelp Surge, Static Wool Fog, etc.)
    if (this.scene.fog instanceof THREE.FogExp2) {
      if (snap.activeAnomaly) {
        this.tempFogColor.setHex(WEIRD_ANOMALIES[snap.activeAnomaly].tintHex);
        this.scene.fog.color.copy(this.baseFogColor).lerp(this.tempFogColor, 0.26);
        this.scene.fog.density = 0.0086 * this.qualityFogScale;
      } else {
        this.scene.fog.color.copy(this.baseFogColor);
        this.scene.fog.density = 0.0068 * this.qualityFogScale;
      }
    }

    for (let i = 0; i < this.handFoodMeshes.length; i++) {
      const m = this.handFoodMeshes[i]!;
      const kind = p.carryingFood[i];
      m.visible = Boolean(kind);
      if (kind) this.handFoodMats[i]!.color.setHex(FOODS[kind].baseHex);
    }
    for (let i = 0; i < this.handSeedMeshes.length; i++) {
      this.handSeedMeshes[i]!.visible = i < p.carryingSeeds;
    }

    // Silky 60 fps rolling whitecap coastal ocean surf & instanced coastal grass wind sway!
    this.ocean.uniforms.uTime.value = renderTime;
    this.ocean.uniforms.uTideZ.value = snap.tideZ;
    this.ocean.uniforms.uMotion.value = motion;
    this.ocean.mesh.position.z = snap.tideZ + 41;
    this.foliage.windUniforms.uWindTime.value = renderTime;
    this.foliage.windUniforms.uWindAmp.value = motion;

    // Central Coastal Pasture vitality
    const hpScale = Math.max(0.2, snap.centralHp / RULES.centralMaxHp);
    this.centralFlowers.scale.setScalar(0.55 + hpScale * 0.45);

    // Drifting 3D needle-felted wool clouds overhead
    for (const c of this.driftingClouds) {
      let cx = c.baseX + ((renderTime * c.speed + 48) % 96) - 48;
      if (cx > 48) cx -= 96;
      c.group.position.set(
        cx,
        c.baseY + Math.sin(renderTime * 0.65 + c.phase) * 0.35 * motion,
        c.baseZ,
      );
    }

    // Floating giant wool teacup / lighthouse buoy bobbing in the misty sea!
    this.teacupLighthouse.root.position.y = Math.sin(renderTime * 1.15) * 0.22 * motion + 0.08;
    this.teacupLighthouse.root.rotation.z = Math.sin(renderTime * 0.85) * 0.055 * motion;
    this.teacupLighthouse.root.rotation.x = Math.cos(renderTime * 0.7) * 0.035 * motion;
    this.teacupLighthouse.beamPivot.rotation.y = renderTime * 0.65;
    for (let i = 0; i < this.teacupLighthouse.steamPuffs.length; i++) {
      const sp = this.teacupLighthouse.steamPuffs[i]!;
      const t = (renderTime * 0.42 + i * 0.25) % 1;
      sp.position.set(
        Math.cos(renderTime * 0.9 + i * 1.7) * (0.45 + t * 0.85),
        2.35 + t * 2.4,
        Math.sin(renderTime * 0.9 + i * 1.7) * (0.45 + t * 0.85),
      );
      sp.scale.setScalar(0.55 + Math.sin(t * Math.PI) * 0.85);
    }

    // Sleepy standing-stone eyelids blinking in unison (on Herd Moo Shockwaves & gentle dreamy intervals!)
    this.nextAmbientBlink -= dt;
    if (this.nextAmbientBlink <= 0) {
      this.stoneBlinkTimer = 0.52;
      this.nextAmbientBlink = 8.5;
    }
    if (this.stoneBlinkTimer > 0) this.stoneBlinkTimer = Math.max(0, this.stoneBlinkTimer - dt);
    const blinkAmt = this.stoneBlinkTimer > 0 ? Math.sin((this.stoneBlinkTimer / 0.52) * Math.PI) : 0;
    const lidPitch = 0.28 + blinkAmt * 0.95;
    for (const lid of this.stoneEyelids) {
      lid.rotation.x = lidPitch;
    }

    // North Gate Banner, Fair Truck & Golden Bell (stepped 12 Hz prop swing!)
    this.gateBanner.visible = snap.gateOpen;
    this.truckGroup.visible = snap.gateOpen || snap.chapter === "ending";
    this.goldenBell.visible = snap.gateOpen || snap.chapter === "ending";
    if (this.goldenBell.visible) {
      const bellT = quantizeStopMotion(snap.elapsed, STOP_MOTION.cowHz);
      this.goldenBell.rotation.z = Math.sin(bellT * 3.8) * 0.14 * motion;
    }

    // Update @demos/guidance woolly outline pulse ring & floating felt arrow
    const gt = snap.guidanceTarget;
    if (gt) {
      this.guidanceBeacon.visible = true;
      const gy = terrainHeight(gt.x, gt.z);
      const baseR = gt.radius ?? 1.45;
      const pulse = snap.reducedMotion ? 1.0 : 1.0 + Math.sin(renderTime * 4.4) * 0.09;
      this.guidanceBeacon.position.set(gt.x, gy, gt.z);
      const ring = this.guidanceBeacon.children[0]!;
      ring.scale.set(baseR * pulse, baseR * pulse, 1);
      const color = gt.color ?? 0xf2c95c;
      this.guidanceRingMat.color.setHex(color);
      this.guidanceRingMat.opacity = snap.reducedMotion ? 0.72 : 0.56 + Math.sin(renderTime * 4.4) * 0.24;
      this.guidanceArrowMat.color.setHex(color);
      this.guidanceArrow.position.y =
        Math.max(2.35, baseR * 0.9 + 1.55) + (snap.reducedMotion ? 0 : Math.sin(renderTime * 3.8) * 0.22);
      this.guidanceArrow.rotation.y = snap.reducedMotion ? 0 : renderTime * 1.1;
    } else {
      this.guidanceBeacon.visible = false;
    }

    // Update Highland Cows (12 Hz stepped stop-motion puppet poses + 60 fps layered shaggy hair coat + weird mutations!)
    let bestTargetCow: { x: number; z: number; groomed: number } | null = null;
    let bestTargetDist = RULES.brushRange * 2.1;
    for (let i = 0; i < this.cowRigs.length; i++) {
      const cow = snap.cows[i];
      const rig = this.cowRigs[i];
      if (!rig) continue;
      if (!cow) {
        rig.root.visible = false;
        continue;
      }
      updateHighlandCowRig(
        rig,
        COWS[cow.kind],
        cow,
        this.camera.position,
        snap.elapsed,
        this.owned,
        snap.reducedMotion,
        renderTime,
      );
      if (cow.state !== "lost" && cow.state !== "departed") {
        const d = Math.hypot(cow.x - p.x, cow.z - p.z);
        if (d < bestTargetDist) {
          bestTargetDist = d;
          bestTargetCow = cow;
        }
      }
    }
    if (bestTargetCow) {
      this.brushTargetRing.visible = true;
      const pulse = 0.94 + Math.sin(renderTime * 5.2) * 0.08 * motion;
      this.brushTargetRing.position.set(
        bestTargetCow.x,
        terrainHeight(bestTargetCow.x, bestTargetCow.z) + 0.055,
        bestTargetCow.z,
      );
      this.brushTargetRing.scale.setScalar(pulse);
      this.brushTargetMat.color.setHex(bestTargetCow.groomed >= 0.85 ? 0x7df0c4 : 0xffe07d);
      this.brushTargetMat.opacity = 0.35 + (bestTargetDist <= RULES.brushRange ? 0.45 : 0.16);
    } else {
      this.brushTargetRing.visible = false;
    }

    // Update Obstacles
    for (let i = 0; i < this.obstacleMeshes.length; i++) {
      const obs = snap.obstacles[i];
      this.obstacleMeshes[i]!.visible = Boolean(obs && !obs.broken);
    }

    // Update Meadow Patches (grounded cleanly to terrainHeight)
    for (let i = 0; i < this.patchPool.length; i++) {
      const rig = this.patchPool[i]!;
      const pt = snap.patches[i];
      if (!pt) {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;
      rig.root.position.set(pt.x, terrainHeight(pt.x, pt.z), pt.z);
      rig.scarMesh.visible = pt.state === "damaged";
      rig.bloomGroup.visible = pt.state === "restored";
      if (pt.state === "restored") {
        const s = 0.25 + pt.bloom * 0.75;
        rig.bloomGroup.scale.set(s, s, s);
      }
    }

    // Update Forage Food & Glowing Weird Coastal Treats
    for (let i = 0; i < this.foodPool.length; i++) {
      const slot = this.foodPool[i]!;
      const f = snap.foods[i];
      if (!f) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;
      const foodDef = FOODS[f.kind];
      const propT = quantizeStopMotion(snap.elapsed, STOP_MOTION.cowHz, f.id * 0.09);
      slot.group.position.set(f.x, terrainHeight(f.x, f.z) + Math.sin(propT * 2.5 + f.id) * 0.04 * motion, f.z);
      slot.mat.color.setHex(foodDef.baseHex);
      if (foodDef.glowing) {
        slot.mat.emissive.setHex(foodDef.accentHex);
        slot.mat.emissiveIntensity = 0.52 + Math.sin(renderTime * 4.5 + f.id) * 0.22;
      } else {
        slot.mat.emissive.setHex(0x000000);
        slot.mat.emissiveIntensity = 0;
      }
    }
    for (let i = 0; i < this.seedPool.length; i++) {
      const g = this.seedPool[i]!;
      const s = snap.seeds[i];
      if (!s) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      const seedT = quantizeStopMotion(snap.elapsed, STOP_MOTION.mowerHz, s.id * 0.07);
      g.position.set(s.x, terrainHeight(s.x, s.z) + Math.sin(seedT * 3.2 + s.id) * 0.08 * motion, s.z);
      g.rotation.y = seedT * 1.6 + s.id;
    }

    // Update Contraption Pool: Tin Mowers, Rogue Brass Leaf-Blower Buggies & Over-Engineered Hedge-Shears!
    for (let i = 0; i < this.mowerPool.length; i++) {
      const rig = this.mowerPool[i]!;
      const m = snap.mowers[i];
      if (!m) {
        rig.root.visible = false;
        continue;
      }
      const def = MOWERS[m.kind];
      rig.root.visible = true;
      const steppedSpin = quantizePhase(m.spinPhase, 2.3, i * 0.13);
      const bounce = Math.abs(Math.sin(steppedSpin * 0.45)) * 0.045 * motion;
      rig.root.position.set(m.x, terrainHeight(m.x, m.z) + bounce, m.z);
      rig.root.rotation.y = quantizeAngle(m.yaw + (m.knockTimer > 0 ? m.knockTimer * 18 : 0), 0.08);
      rig.root.scale.setScalar(def.isHeavy ? 1.38 : 1.0);

      const isBlower = def.windPushRadius > 0;
      const isShears = def.huntsBangs;
      const isClassicMower = !isBlower && !isShears;
      rig.leafBlowerGroup.visible = isBlower;
      rig.hedgeShearsGroup.visible = isShears;
      if (rig.glbInstance) {
        rig.glbInstance.root.visible = isClassicMower;
        rig.proceduralGroup.visible = false;
        if (isClassicMower) {
          rig.glbInstance.playClip(def.isHeavy ? "charge" : "walk", 1.15);
          rig.glbInstance.updateStepped(dt, STOP_MOTION.mowerHz);
        }
      } else {
        rig.proceduralGroup.visible = isClassicMower;
        if (isClassicMower) {
          rig.bodyMat.color.setHex(def.bodyHex);
          rig.beacon.visible = def.isHeavy;
          rig.proceduralGroup.rotation.z = Math.sin(steppedSpin * 0.65) * 0.048 * motion;
          rig.proceduralGroup.rotation.x = Math.cos(steppedSpin * 0.5) * 0.025 * motion;
          rig.blade.rotation.y = steppedSpin;
          for (const w of rig.wheels) w.rotation.x = steppedSpin * 0.6;
          for (let d = 0; d < rig.dustPuffs.length; d++) {
            const puff = rig.dustPuffs[d]!;
            const s = 0.55 + Math.abs(Math.sin(steppedSpin * 0.4 + d * 2)) * 0.65;
            puff.scale.setScalar(s);
          }
        }
      }

      if (isBlower) {
        rig.leafBlowerGroup.rotation.z = Math.sin(steppedSpin * 0.8) * 0.06 * motion;
        rig.leafWindCone.rotation.y = renderTime * 9.5;
        const windPulse = 0.92 + Math.sin(renderTime * 16 + i) * 0.14;
        rig.leafWindCone.scale.set(windPulse, 1, windPulse);
      } else if (isShears) {
        // Clacking mechanical scissor pincers at 14 Hz stepped cadence!
        const snip = Math.abs(Math.sin(steppedSpin * 1.4 + m.actionTimer * 6)) * 0.48;
        rig.shearLeftBlade.rotation.y = 0.16 - snip;
        rig.shearRightBlade.rotation.y = -0.16 + snip;
      }
    }

    // Update Rolling Coastal Drift-Buoys (Stage 3 Weird Tide Events & Endless)
    for (let i = 0; i < this.driftBuoyPool.length; i++) {
      const g = this.driftBuoyPool[i]!;
      const db = snap.driftBuoys[i];
      if (!db) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.position.set(db.x, terrainHeight(db.x, db.z) + 0.62, db.z);
      g.rotation.z = -db.rollPhase;
    }

    // Update Red Tape-Measure Disqualification Ribbons (Stage 4 Judge-o-Matic Boss!)
    for (let i = 0; i < this.tapeRibbonPool.length; i++) {
      const g = this.tapeRibbonPool[i]!;
      const rb = snap.tapeRibbons[i];
      if (!rb) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.position.set(rb.x, terrainHeight(rb.x, rb.z) + 0.85, rb.z);
      g.rotation.y = rb.yaw;
      g.scale.z = 1.0;
    }

    // Update Lord Archibald's Judge-o-Matic Carriage (Stage 4 Boss!)
    const boss = snap.judgeBoss;
    this.bossRoot.visible = boss.active;
    if (boss.active) {
      const bossY = terrainHeight(boss.x, boss.z);
      const steppedBossBob = quantizePhase(boss.orbitPhase * 4.5, 2.4, 0.11);
      this.bossRoot.position.set(boss.x, bossY + Math.abs(Math.sin(steppedBossBob)) * 0.08 * motion, boss.z);
      this.bossRoot.rotation.y = quantizeAngle(boss.yaw, 0.06);
      this.bossTurret.rotation.y = boss.spotlightYaw - boss.yaw;
      // Spring-bouncing velvet top-hat & oversized monocle!
      this.bossHatGroup.position.y = 3.48 + Math.abs(Math.sin(renderTime * 5.2)) * 0.22 * motion;
      this.bossHatGroup.rotation.z = Math.sin(renderTime * 3.8) * 0.14 * motion;
      this.bossMonocleGroup.position.y = Math.sin(renderTime * 6.4) * 0.08 * motion;
      this.bossMonocleGroup.rotation.z = Math.cos(renderTime * 4.1) * 0.11 * motion;

      // Flank brass trumpets periodically puff cozy white wool-smoke rings!
      this.bossTrumpetTimer -= dt;
      if (this.bossTrumpetTimer <= 0) {
        this.bossTrumpetTimer = 3.1;
        const fx = Math.sin(boss.yaw);
        const fz = Math.cos(boss.yaw);
        const rx = Math.cos(boss.yaw);
        const rz = -Math.sin(boss.yaw);
        for (const side of [-1, 1]) {
          this.microDetail.spawnWoolSmokeRing(
            boss.x + fx * 1.1 + rx * side * 1.85,
            bossY + 2.85,
            boss.z + fz * 1.1 + rz * side * 1.85,
            rx * side * 0.65 + fx * 0.75,
            rz * side * 0.65 + fz * 0.75,
          );
        }
      }

      // Animate popping 3D stop-motion judging scorecards!
      for (const sc of this.bossScorecards) {
        if (sc.life <= 0) continue;
        sc.life -= dt;
        if (sc.life <= 0) {
          sc.group.visible = false;
          continue;
        }
        sc.velY -= 4.2 * dt;
        sc.group.position.y += sc.velY * dt;
        sc.group.rotation.z = sc.rotZ + Math.sin(renderTime * 9) * 0.08;
        sc.group.lookAt(this.camera.position);
      }
      for (const w of this.bossWheels) {
        w.rotation.x = steppedBossBob * 0.7;
      }
      for (let i = 0; i < this.bossSprings.length; i++) {
        const sp = this.bossSprings[i]!;
        sp.visible = i < boss.springs;
        if (sp.visible) {
          sp.scale.setScalar(1 + Math.sin(renderTime * 8 + i) * 0.12);
        }
      }
      this.bossDazzleRing.visible = boss.dazzledTimer > 0;
      if (this.bossDazzleRing.visible) {
        this.bossDazzleRing.rotation.z = renderTime * 4.5;
      }
      if (boss.hitFlashTimer > 0) {
        this.bossBrassMat.emissive.setHex(0xff5226);
        this.bossBrassMat.emissiveIntensity = Math.min(1, boss.hitFlashTimer * 2.4);
      } else {
        this.bossBrassMat.emissive.setHex(0x000000);
        this.bossBrassMat.emissiveIntensity = 0;
      }
    }

    // Update Handcrafted Competing Farmers (`Jed` & `Mae` — 12 Hz stepped stop-motion puppet poses!)
    for (let i = 0; i < this.farmerRigs.length; i++) {
      const rig = this.farmerRigs[i]!;
      const f = snap.rivalFarmers[i];
      if (!f || f.state === "hidden") {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;
      const steppedBob = quantizePhase(f.bobPhase, 2.5, i * 0.21);
      rig.root.position.set(f.x, terrainHeight(f.x, f.z) + Math.abs(Math.sin(steppedBob)) * 0.055 * motion, f.z);
      rig.bodyGroup.rotation.y = quantizeAngle(f.yaw, 0.085);
      rig.proceduralGroup.rotation.z = Math.sin(steppedBob) * 0.055 * motion;
      if (rig.glbInstance) {
        rig.glbInstance.playClip(f.state === "forage" ? "walk" : "idle", 1.0);
        rig.glbInstance.updateStepped(dt, STOP_MOTION.farmerHz);
      }

      const aiming = f.state === "aim";
      rig.coneGroup.visible = aiming;
      rig.warnSprite.visible = aiming;
      if (aiming) {
        rig.coneGroup.rotation.y = f.aimYaw;
        rig.coneMat.opacity = f.aimLocked ? 0.52 : 0.28 + Math.abs(Math.sin(snap.elapsed * 14)) * 0.16;
      }
      rig.blastGroup.visible = f.blastFlashTimer > 0;
      if (rig.blastGroup.visible) rig.blastGroup.rotation.y = f.blastYaw;
    }

    // Update Grumpy Rival Bull (`Barnacle` — HQ wool-felt GLB with 12 Hz stepped stop-motion puppet poses!) & Red Dashed Charge Lane
    const b = snap.rivalBull;
    if (b.state === "hidden") {
      this.bullRoot.visible = false;
      this.bullTelegraphGroup.visible = false;
    } else {
      const bullY = terrainHeight(b.x, b.z);
      const steppedBullBob = quantizePhase(b.bobPhase, 2.5, 0.07);
      const steppedBullT = quantizeStopMotion(snap.elapsed, STOP_MOTION.bullHz, 0.05);
      this.bullRoot.visible = true;
      this.bullRoot.position.set(b.x, bullY + Math.abs(Math.sin(steppedBullBob)) * 0.075 * motion, b.z);
      this.bullRoot.rotation.y = quantizeAngle(b.yaw, 0.08);
      if (this.bullGlbInstance && this.bullGlbPivot) {
        const bullClip =
          b.state === "charge" || b.state === "telegraph" ? "charge" : b.state === "prowl" ? "walk" : "idle";
        this.bullGlbInstance.playClip(bullClip, b.state === "charge" ? 1.4 : 1.0);
        this.bullGlbInstance.updateStepped(dt, STOP_MOTION.bullHz);
        const chargePitch = b.state === "charge" ? 0.24 : b.state === "telegraph" ? 0.18 : Math.sin(steppedBullT * 2.0) * 0.03 * motion;
        const bullRoll =
          b.state === "dizzy"
            ? Math.sin(steppedBullT * 6.0) * 0.15 * motion
            : Math.sin(steppedBullBob) * (b.state === "charge" ? 0.095 : 0.055) * motion;
        this.bullGlbPivot.rotation.set(chargePitch, 0, bullRoll);
      } else {
        this.bullHead.rotation.x =
          b.state === "telegraph" || b.state === "charge" ? 0.38 : Math.sin(steppedBullT * 2.0) * 0.05 * motion;
        const stride = Math.sin(steppedBullBob) * 0.48 * motion;
        this.bullLegs[0]!.rotation.x = stride;
        this.bullLegs[1]!.rotation.x = -stride;
        this.bullLegs[2]!.rotation.x = -stride;
        this.bullLegs[3]!.rotation.x = stride;
      }
      this.bullDizzyGroup.visible = b.state === "dizzy";
      if (this.bullDizzyGroup.visible) this.bullDizzyGroup.rotation.y = steppedBullT * 5.5;

      const showLane = b.state === "telegraph" || b.state === "charge";
      this.bullTelegraphGroup.visible = showLane;
      this.bullHairCoat.uniforms.uTime.value = renderTime;
      this.bullHairCoat.uniforms.uWindAmp.value = b.state === "charge" ? 1.8 : 1.0;
      this.bullHairCoat.uniforms.uFluff.value = b.state === "telegraph" ? 0.55 : 0.25;
      if (showLane) {
        this.bullTelegraphGroup.position.set(b.x, bullY, b.z);
        this.bullTelegraphGroup.rotation.y = b.yaw;
        const pulse = 0.75 + Math.abs(Math.sin(snap.elapsed * 14)) * 0.35;
        for (const d of this.bullTelegraphDashes) d.scale.x = pulse;
      }
    }

    // Update White Seagulls (14 Hz stepped stop-motion wing flaps & optional rigged GLB `flap` animation!)
    for (let i = 0; i < this.gullRigs.length; i++) {
      const rig = this.gullRigs[i]!;
      const g = snap.seagulls[i];
      if (!g) {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;
      const steppedWing = quantizePhase(g.wingPhase, 2.2, i * 0.17);
      rig.root.position.set(g.x, terrainHeight(g.x, g.z) + g.y, g.z);
      rig.root.rotation.y = quantizeAngle(g.yaw, 0.09);
      if (rig.glbInstance) {
        rig.glbInstance.playClip("flap", g.state === "flee" ? 1.4 : 1.0);
        rig.glbInstance.updateStepped(dt, STOP_MOTION.gullHz);
      } else {
        const flap = Math.sin(steppedWing) * 0.56 * motion;
        rig.leftWing.rotation.z = flap;
        rig.rightWing.rotation.z = -flap;
      }
      rig.grassTuft.visible = Boolean(g.carriedFood);
    }

    // Hide legacy procedural hands once the hero GLB viewmodel layer is ready
    this.handsGroup.visible = !this.viewModel.isReady;
    this.viewModel.update({
      dt,
      renderTime,
      playerX: p.x,
      playerZ: p.z,
      playerYaw: p.yaw,
      playerPitch: p.pitch,
      brushSwingTimer: p.brushSwingTimer,
      activeBrush: snap.activeBrush,
      carryingFood: p.carryingFood,
      carryingSeeds: p.carryingSeeds,
      reducedMotion: snap.reducedMotion,
      anomalyTintHex: snap.activeAnomaly ? WEIRD_ANOMALIES[snap.activeAnomaly].tintHex : null,
      anomalyStrength: snap.activeAnomaly ? 1 : 0,
    });

    // Render with dynamic miniature diorama tilt-shift DOF pass (strong on wide shots, sweeps & zooms;
    // razor-crisp on hero Highland cow close-ups; bypassed under reducedMotion)
    if (this.tiltShift && this.qualityPostScale >= 0.45) {
      this.lastSceneCalls = this.tiltShift.render(
        this.renderer,
        this.scene,
        this.camera,
        !snap.reducedMotion,
        this.tiltShiftFocusY,
        this.tiltShiftStrength * this.qualityPostScale,
        this.tiltShiftBandHalfWidth,
      );
    } else {
      this.renderer.render(this.scene, this.camera);
      this.lastSceneCalls = this.renderer.info.render.calls;
    }
    this.viewModel.render(this.renderer);
  }

  getDiagnostics(): {
    calls: number;
    geometries: number;
    textures: number;
    stopMotionHz: number;
    slowMoTimeScale: number;
    macroFocus: number;
    tiltShiftStrength: number;
    microParticles: number;
    cowRigCount: number;
    cowsUsingGlb: number;
    bullUsingGlb: boolean;
  } {
    let cowsUsingGlb = 0;
    for (const rig of this.cowRigs) {
      if (rig.glbInstance) cowsUsingGlb++;
    }
    return {
      calls: this.lastSceneCalls || this.renderer.info.render.calls,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      stopMotionHz: STOP_MOTION.cowHz,
      slowMoTimeScale: Number(this.lastSlowMoScale.toFixed(2)),
      macroFocus: Number(this.macroFocusStrength.toFixed(2)),
      tiltShiftStrength: Number(this.tiltShiftStrength.toFixed(2)),
      microParticles: this.microDetail.activeCount,
      cowRigCount: this.cowRigs.length,
      cowsUsingGlb,
      bullUsingGlb: Boolean(this.bullGlbInstance),
    };
  }

  dispose(): void {
    for (const inst of this.glbInstances) {
      try {
        inst.dispose();
      } catch {
        // Ignore already-disposed mixer.
      }
    }
    this.glbInstances.length = 0;
    this.bullGlbInstance = null;
    this.bullGlbPivot = null;
    // Note: `LoadedOptionalAssets` is cached and owned by `HighlandFuryApp` across stage restarts.
    this.optionalAssetsRef = null;
    const seen = new Set<{ dispose(): void }>();
    for (const item of this.owned) {
      if (seen.has(item)) continue;
      seen.add(item);
      try {
        item.dispose();
      } catch {
        // Ignore already-disposed GPU resource.
      }
    }
    this.owned.length = 0;
    this.scene.environment = null;
    this.scene.clear();
  }

  private keep<T extends { dispose(): void }>(item: T): T {
    this.owned.push(item);
    return item;
  }
}
