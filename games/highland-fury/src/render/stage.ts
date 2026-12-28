import * as THREE from "three";
import { COWS, type CowKind } from "../content/cows.ts";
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
import type { CoastLayout } from "../world/coast.ts";
import {
  attachOptionalCowGlb,
  buildHighlandCowRig,
  updateHighlandCowRig,
  type HighlandCowRig,
} from "./highland-cow.ts";
import type { LoadedOptionalAssets } from "./optional-assets.ts";
import {
  createDriftwoodTexture,
  createFairSignTexture,
  createKnitTexture,
  createSandTexture,
  createScarredPeatTexture,
  createShingleTexture,
  createTagTexture,
  createTinTexture,
  createTurfTexture,
  createWoolBumpTexture,
  createWoolTexture,
} from "./textures.ts";

export type BurstKind = "wool" | "bolts" | "dust" | "feathers" | "splinters" | "petals";

/** Read-only frame snapshot rendered by the wool-felt / stop-motion 3D stage. */
export interface StageSnapshot {
  readonly elapsed: number;
  readonly chapter: Chapter;
  readonly gateOpen: boolean;
  readonly tideZ: number;
  readonly tideRising: boolean;
  readonly centralHp: number;
  readonly reducedMotion: boolean;
  /** Damped micro-shake amplitude (metres) triggered on heavy impacts; ignored when reducedMotion is true. */
  readonly shakeIntensity: number;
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
  }[];
  readonly seagulls: readonly {
    readonly id: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
    readonly state: "patrol" | "swoop" | "flee";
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
}

interface MowerRig {
  readonly root: THREE.Group;
  readonly body: THREE.Mesh;
  readonly bodyMat: THREE.MeshStandardMaterial;
  readonly blade: THREE.Mesh;
  readonly wheels: readonly THREE.Mesh[];
  readonly dustPuffs: readonly THREE.Mesh[];
  readonly beacon: THREE.Mesh;
}

interface FarmerRig {
  readonly root: THREE.Group;
  readonly bodyGroup: THREE.Group;
  readonly coneGroup: THREE.Group;
  readonly coneMat: THREE.MeshBasicMaterial;
  readonly blastGroup: THREE.Group;
  readonly warnSprite: THREE.Sprite;
}

interface GullRig {
  readonly root: THREE.Group;
  readonly leftWing: THREE.Mesh;
  readonly rightWing: THREE.Mesh;
  readonly grassTuft: THREE.Mesh;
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
}

/**
 * Handcrafted wool-felt / stop-motion coastal 3D stage for Highland Fury (`org1.jpg` aesthetic).
 * Every geometry, material, and procedural texture is tracked in `owned` and freed in `dispose()`.
 */
export class HighlandStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, 220);
  private readonly owned: { dispose(): void }[] = [];

  private readonly water: THREE.Mesh;
  private readonly foam: THREE.Mesh;
  private readonly foamCrest: THREE.Mesh;
  private readonly seaGrassBlades: { mesh: THREE.Mesh; baseRotX: number; baseRotZ: number; phase: number }[] = [];
  private readonly particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private driftMatRef: THREE.MeshStandardMaterial | null = null;
  private optionalAssetsRef: LoadedOptionalAssets | null = null;
  private readonly centralRing: THREE.Mesh;
  private readonly centralFlowers: THREE.Group;
  private readonly handsGroup: THREE.Group;
  private readonly brushPivot: THREE.Group;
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

  private readonly bullRoot: THREE.Group;
  private readonly bullHead: THREE.Group;
  private readonly bullLegs: THREE.Group[] = [];
  private readonly bullTelegraphGroup: THREE.Group;
  private readonly bullTelegraphDashes: THREE.Mesh[] = [];
  private readonly bullDizzyGroup: THREE.Group;

  private readonly gateBanner: THREE.Sprite;
  private readonly truckGroup: THREE.Group;
  private readonly goldenBell: THREE.Group;

  constructor(renderer: THREE.WebGLRenderer, layout: CoastLayout) {
    this.renderer = renderer;
    this.scene.background = new THREE.Color(PALETTE.skyHex);
    this.scene.fog = new THREE.FogExp2(PALETTE.fogHex, 0.0155);
    this.camera.rotation.order = "YXZ";

    // Soft overcast-coastal daylight + warm subtle rim light (zero harsh glossy glare)
    const sun = new THREE.DirectionalLight(PALETTE.sunHex, 1.45);
    sun.position.set(16, 28, -10);
    const hemi = new THREE.HemisphereLight(PALETTE.hemiSkyHex, PALETTE.hemiGroundHex, 1.25);
    const rim = new THREE.DirectionalLight(PALETTE.rimLightHex, 0.55);
    rim.position.set(-14, 12, 26);
    this.scene.add(sun, hemi, rim);

    // Build shared procedural matte textures
    const turfTex = this.keep(createTurfTexture(PALETTE.turfHex, layout.seed + 11, 7));
    const sandTex = this.keep(createSandTexture(PALETTE.drySandHex, layout.seed + 23, 6));
    const wetSandTex = this.keep(createSandTexture(PALETTE.wetSandHex, layout.seed + 29, 5));
    const farmDirtTex = this.keep(createScarredPeatTexture(PALETTE.farmDirtHex, layout.seed + 37));
    const scarTex = this.keep(createScarredPeatTexture(PALETTE.scarredEarthHex, layout.seed + 41));
    const driftwoodTex = this.keep(createDriftwoodTexture(PALETTE.driftwoodHex, layout.seed + 53));
    const shackWoodTex = this.keep(createDriftwoodTexture(PALETTE.shackWoodHex, layout.seed + 59));
    const shingleTex = this.keep(createShingleTexture(PALETTE.shingleHex, layout.seed + 61));
    const knitOatTex = this.keep(createKnitTexture(PALETTE.knitOatHex, layout.seed + 67));
    const tinTex = this.keep(createTinTexture(PALETTE.mowerTinHex, layout.seed + 71));
    const heavyTinTex = this.keep(createTinTexture(PALETTE.mowerHeavyTinHex, layout.seed + 73));
    const woolBumpTex = this.keep(createWoolBumpTexture(layout.seed + 83));

    // --- Coastal Terrain Layers ---
    const addPlane = (
      w: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
    ): THREE.Mesh => {
      const geo = this.keep(new THREE.PlaneGeometry(w, d));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI * 0.5;
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      return mesh;
    };

    const farmMat = this.keep(new THREE.MeshStandardMaterial({ map: farmDirtTex, roughness: 0.96, metalness: 0 }));
    const pathMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.pathStoneHex, map: sandTex, roughness: 0.94, metalness: 0 }));
    const turfMat = this.keep(new THREE.MeshStandardMaterial({ map: turfTex, roughness: 0.95, metalness: 0 }));
    const sandMat = this.keep(new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.92, metalness: 0 }));
    const wetSandMat = this.keep(new THREE.MeshStandardMaterial({ map: wetSandTex, roughness: 0.78, metalness: 0.04 }));

    // Croft farmyard, coastal path, coastal meadow pasture, golden sand, damp tide strip
    addPlane(34, 15, 0, 0, -34.5, farmMat);
    addPlane(15, 16, 0, -0.01, -21.2, pathMat);
    addPlane(46, 19.5, 0, 0, -5.2, turfMat);
    addPlane(48, 8.5, 0, -0.01, 6.8, sandMat);
    addPlane(52, 9.5, 0, -0.02, 13.5, wetSandMat);

    // Distant overcast slate-blue coastal headlands flanking the horizon
    const cliffMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x4d5b54, roughness: 0.95, metalness: 0 }));
    const cliffGeo = this.keep(new THREE.ConeGeometry(18, 12, 7));
    for (const [cx, cz, sx] of [
      [-34, -18, 1.4],
      [36, -16, 1.3],
      [-42, 6, 1.2],
      [44, 8, 1.1],
    ] as const) {
      const cliff = new THREE.Mesh(cliffGeo, cliffMat);
      cliff.position.set(cx, 4.5, cz);
      cliff.scale.set(sx, 0.9, 1.2);
      this.scene.add(cliff);
    }

    // Muted slate-blue ocean & layered foamy surf band that visibly surges with the tide timer
    const oceanMat = this.keep(
      new THREE.MeshStandardMaterial({ color: PALETTE.oceanHex, roughness: 0.68, metalness: 0.04, transparent: true, opacity: 0.9 }),
    );
    this.water = addPlane(140, 64, 0, 0.06, 44, oceanMat);
    const foamMat = this.keep(
      new THREE.MeshStandardMaterial({ color: PALETTE.foamHex, roughness: 0.92, metalness: 0, transparent: true, opacity: 0.78 }),
    );
    this.foam = addPlane(74, 1.55, 0, 0.08, RULES.tideLowZ, foamMat);
    const crestMat = this.keep(
      new THREE.MeshStandardMaterial({ color: 0xf4f0e4, roughness: 0.94, metalness: 0, transparent: true, opacity: 0.55 }),
    );
    this.foamCrest = addPlane(70, 0.55, 0, 0.09, RULES.tideLowZ - 0.85, crestMat);

    // Central Coastal Pasture Heart (lush wildflower sanctuary circle)
    const centralGeo = this.keep(new THREE.CylinderGeometry(RULES.centralRadius, RULES.centralRadius + 0.35, 0.14, 24));
    const centralMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.centralHeartHex, map: turfTex, roughness: 0.92, metalness: 0 }));
    this.centralRing = new THREE.Mesh(centralGeo, centralMat);
    this.centralRing.position.set(RULES.centralX, 0.04, RULES.centralZ);
    this.scene.add(this.centralRing);

    this.centralFlowers = new THREE.Group();
    this.centralFlowers.position.set(RULES.centralX, 0.12, RULES.centralZ);
    const petalGeo = this.keep(new THREE.SphereGeometry(0.14, 7, 6));
    const stemGeo = this.keep(new THREE.CylinderGeometry(0.025, 0.03, 0.32, 5));
    const stemMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x456b38, roughness: 0.94, metalness: 0 }));
    const daisyMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xf4efe0, roughness: 0.9, metalness: 0 }));
    const buttercupMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.goldenBellHex, roughness: 0.88, metalness: 0 }));
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const rad = 0.65 + (i % 3) * 0.55;
      const fx = Math.cos(ang) * rad;
      const fz = Math.sin(ang) * rad;
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(fx, 0.14, fz);
      const petal = new THREE.Mesh(petalGeo, i % 2 === 0 ? daisyMat : buttercupMat);
      petal.position.set(fx, 0.32, fz);
      petal.scale.set(1.1, 0.55, 1.1);
      this.centralFlowers.add(stem, petal);
    }
    this.scene.add(this.centralFlowers);

    // Scatter windswept swaying coastal sea-grass & dune reed tufts across pasture, dunes, and path!
    const tuftBladeGeo = this.keep(new THREE.ConeGeometry(0.085, 0.46, 5));
    const grassMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x6c7c44, roughness: 0.95, metalness: 0 }));
    const reedMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x9b8c58, roughness: 0.94, metalness: 0 }));
    for (let i = 0; i < 64; i++) {
      const isDune = i >= 44;
      const gx = isDune ? -17 + ((i * 5.9) % 34) : -16 + ((i * 7.3) % 32);
      const gz = isDune ? 3.2 + ((i * 2.1) % 5.2) : -13.5 + ((i * 4.7) % 17);
      if (Math.hypot(gx - RULES.centralX, gz - RULES.centralZ) < RULES.centralRadius + 0.85) continue;
      const blade = new THREE.Mesh(tuftBladeGeo, isDune || i % 3 === 0 ? reedMat : grassMat);
      blade.position.set(gx, isDune ? 0.22 : 0.17, gz);
      const baseRotX = 0.12 * Math.sin(i);
      const baseRotZ = 0.14 * Math.cos(i);
      blade.rotation.set(baseRotX, i * 1.1, baseRotZ);
      this.scene.add(blade);
      this.seaGrassBlades.push({ mesh: blade, baseRotX, baseRotZ, phase: i * 0.73 });
    }

    // --- Handcrafted Coastal Props (Shingle Shacks, Driftwood Fences, Cairns, Signposts, Standing Stones, Seaside Fair Sign, North Gate & Truck) ---
    const driftMat = this.keep(new THREE.MeshStandardMaterial({ map: driftwoodTex, roughness: 0.94, metalness: 0 }));
    this.driftMatRef = driftMat;
    const shackMat = this.keep(new THREE.MeshStandardMaterial({ map: shackWoodTex, roughness: 0.93, metalness: 0 }));
    const shingleMat = this.keep(new THREE.MeshStandardMaterial({ map: shingleTex, roughness: 0.92, metalness: 0 }));
    const stoneMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.mossStoneHex, bumpMap: woolBumpTex, bumpScale: 0.04, roughness: 0.95, metalness: 0 }));
    const hayMat = this.keep(new THREE.MeshStandardMaterial({ color: 0xc5a256, bumpMap: woolBumpTex, bumpScale: 0.05, roughness: 0.96, metalness: 0 }));
    const doorMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x26201c, roughness: 0.96, metalness: 0 }));

    this.truckGroup = new THREE.Group();
    this.truckGroup.visible = false;
    this.scene.add(this.truckGroup);

    for (const prop of layout.props) {
      if (prop.kind === "farmBarn") {
        // Handcrafted shingle-roofed coastal wooden shack (matching org1.jpg panel 4!)
        const shack = new THREE.Group();
        shack.position.set(prop.x, 0, prop.z);
        shack.rotation.y = prop.rotY;
        const walls = new THREE.Mesh(this.keep(new THREE.BoxGeometry(prop.width, prop.height * 0.68, prop.depth)), shackMat);
        walls.position.y = prop.height * 0.34;
        const roof = new THREE.Mesh(this.keep(new THREE.ConeGeometry(Math.max(prop.width, prop.depth) * 0.78, prop.height * 0.56, 4)), shingleMat);
        roof.position.y = prop.height * 0.68 + prop.height * 0.25;
        roof.rotation.y = Math.PI * 0.25;
        const door = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.15, 1.8, 0.14)), doorMat);
        door.position.set(0, 0.9, prop.depth * 0.5 + 0.04);
        shack.add(walls, roof, door);
        this.scene.add(shack);
      } else if (prop.kind === "farmFence") {
        // Weathered driftwood post-and-rail fence (matching org1.jpg panel 2!)
        const fence = new THREE.Group();
        fence.position.set(prop.x, 0, prop.z);
        const alongX = prop.width >= prop.depth;
        const span = alongX ? prop.width : prop.depth;
        const posts = Math.max(2, Math.round(span / 2.2) + 1);
        const postGeo = this.keep(new THREE.CylinderGeometry(0.11, 0.13, prop.height, 7));
        for (let i = 0; i < posts; i++) {
          const offset = -span * 0.5 + (i / (posts - 1)) * span;
          const post = new THREE.Mesh(postGeo, driftMat);
          post.position.set(alongX ? offset : 0, prop.height * 0.5, alongX ? 0 : offset);
          post.rotation.z = ((i % 3) - 1) * 0.04;
          fence.add(post);
        }
        const railGeo = this.keep(new THREE.BoxGeometry(alongX ? span : 0.14, 0.13, alongX ? 0.14 : span));
        for (const ry of [0.45, 0.95]) {
          const rail = new THREE.Mesh(railGeo, driftMat);
          rail.position.y = ry;
          fence.add(rail);
        }
        this.scene.add(fence);
      } else if (prop.kind === "fairSign") {
        const signGroup = new THREE.Group();
        signGroup.position.set(prop.x, 0, prop.z);
        signGroup.rotation.y = prop.rotY;
        const postGeo = this.keep(new THREE.CylinderGeometry(0.12, 0.14, 2.7, 7));
        for (const sx of [-2.1, 2.1]) {
          const post = new THREE.Mesh(postGeo, driftMat);
          post.position.set(sx, 1.35, 0);
          signGroup.add(post);
        }
        const signTex = this.keep(createFairSignTexture());
        const boardMat = this.keep(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.88, metalness: 0 }));
        const board = new THREE.Mesh(this.keep(new THREE.BoxGeometry(prop.width, prop.height * 0.85, 0.18)), boardMat);
        board.position.set(0, 2.0, 0);
        signGroup.add(board);
        this.scene.add(signGroup);
      } else if (prop.kind === "gatePost") {
        const post = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.22, 0.28, prop.height, 8)), driftMat);
        post.position.set(prop.x, prop.height * 0.5, prop.z);
        this.scene.add(post);
      } else if (prop.kind === "truck") {
        this.truckGroup.position.set(prop.x, 0, prop.z);
        this.truckGroup.rotation.y = prop.rotY;
        const cabMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x3b6052, roughness: 0.84, metalness: 0.1 }));
        const bedMat = this.keep(new THREE.MeshStandardMaterial({ map: driftwoodTex, roughness: 0.92, metalness: 0 }));
        const wheelMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x262422, roughness: 0.92, metalness: 0 }));
        const cab = new THREE.Mesh(this.keep(new THREE.BoxGeometry(2.5, 1.9, 2.1)), cabMat);
        cab.position.set(0, 1.35, 1.5);
        const bed = new THREE.Mesh(this.keep(new THREE.BoxGeometry(2.7, 1.2, 3.3)), bedMat);
        bed.position.set(0, 1.0, -1.1);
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
          this.truckGroup.add(w);
        }
      } else if (prop.kind === "standingStone") {
        const monolith = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(prop.width * 0.35, prop.width * 0.58, prop.height, 6)), stoneMat);
        monolith.position.set(prop.x, prop.height * 0.46, prop.z);
        monolith.rotation.set(0.06, prop.rotY, -0.08);
        this.scene.add(monolith);
      } else if (prop.kind === "hayStack") {
        const bale = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(prop.width * 0.48, prop.width * 0.52, prop.height, 10)), hayMat);
        bale.position.set(prop.x, prop.height * 0.48, prop.z);
        bale.rotation.set(0.04, prop.rotY, 0.04);
        this.scene.add(bale);
      } else if (prop.kind === "driftwood") {
        const log = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.22, 0.28, prop.width, 8)), driftMat);
        log.position.set(prop.x, 0.22, prop.z);
        log.rotation.set(0.08, prop.rotY, Math.PI * 0.5);
        this.scene.add(log);
      } else if (prop.kind === "cairn") {
        // Hand-stacked coastal basalt cairn with a tiny moss tuft!
        const cairn = new THREE.Group();
        cairn.position.set(prop.x, 0, prop.z);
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
          cairn.add(pebble);
        }
        const mossCap = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.14, 7, 6)), grassMat);
        mossCap.scale.set(1.2, 0.55, 1.1);
        mossCap.position.set(0.06, 1.08, 0.02);
        cairn.add(mossCap);
        this.scene.add(cairn);
      } else if (prop.kind === "directionSign") {
        // Crooked weathered driftwood direction signpost!
        const sign = new THREE.Group();
        sign.position.set(prop.x, 0, prop.z);
        sign.rotation.y = prop.rotY;
        const pole = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.09, 0.12, prop.height, 7)), driftMat);
        pole.position.y = prop.height * 0.5;
        pole.rotation.z = 0.05;
        const plank = new THREE.Mesh(this.keep(new THREE.BoxGeometry(prop.width, 0.34, 0.11)), driftMat);
        plank.position.set(0.22, prop.height * 0.78, 0);
        plank.rotation.z = -0.08;
        const arrowTip = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.19, 0.32, 4)), driftMat);
        arrowTip.rotation.z = -Math.PI * 0.5 - 0.08;
        arrowTip.position.set(0.22 + prop.width * 0.56, prop.height * 0.74, 0);
        sign.add(pole, plank, arrowTip);
        this.scene.add(sign);
      } else {
        // Mossy coastal path boulder
        const rock = new THREE.Mesh(this.keep(new THREE.DodecahedronGeometry(prop.width * 0.52, 0)), stoneMat);
        rock.position.set(prop.x, prop.height * 0.38, prop.z);
        rock.scale.set(1.0, prop.height / prop.width, prop.depth / prop.width);
        rock.rotation.y = prop.rotY;
        this.scene.add(rock);
      }
    }

    // North Gate Banner + Golden Bell (lit up when gate opens!)
    const gateTex = this.keep(createTagTexture("NORTH GATE OPEN!", "LEAD HERD TO FAIR TRUCK", "rgba(38,52,40,0.92)", "#e2be58"));
    const gateMat = this.keep(new THREE.SpriteMaterial({ map: gateTex, transparent: true }));
    this.gateBanner = new THREE.Sprite(gateMat);
    this.gateBanner.position.set(RULES.gateX, 4.1, RULES.gateZ);
    this.gateBanner.scale.set(4.6, 1.35, 1);
    this.gateBanner.visible = false;
    this.scene.add(this.gateBanner);

    this.goldenBell = new THREE.Group();
    const bellMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.goldenBellHex, roughness: 0.42, metalness: 0.45 }));
    const bellBody = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.45, 0.72, 14)), bellMat);
    bellBody.position.y = 3.1;
    const bellRim = new THREE.Mesh(this.keep(new THREE.TorusGeometry(0.44, 0.07, 8, 16)), bellMat);
    bellRim.rotation.x = Math.PI * 0.5;
    bellRim.position.y = 2.75;
    this.goldenBell.add(bellBody, bellRim);
    this.goldenBell.position.set(RULES.gateX, 0, RULES.gateZ);
    this.goldenBell.visible = false;
    this.scene.add(this.goldenBell);

    // --- Build Highland Cow Rigs (all adults & calves with curved horns + brushable eye fringe!) ---
    for (let i = 0; i < layout.farmCows.length; i++) {
      const site = layout.farmCows[i]!;
      const rig = buildHighlandCowRig(COWS[site.kind], layout.seed + 300 + i * 37, this.owned);
      this.scene.add(rig.root);
      this.cowRigs.push(rig);
    }

    // --- Build Obstacles (Breakable Mulch Crates & Mossy Basalt Stones) ---
    const crateMat = this.keep(new THREE.MeshStandardMaterial({ map: shackWoodTex, color: PALETTE.crateWoodHex, roughness: 0.92, metalness: 0 }));
    for (const obs of layout.obstacles) {
      const g = new THREE.Group();
      const def = OBSTACLES[obs.kind];
      if (def.breakable) {
        const box = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.35, 1.05, 1.35)), crateMat);
        box.position.y = 0.52;
        const slat = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.42, 0.16, 1.42)), driftMat);
        slat.position.y = 0.85;
        g.add(box, slat);
      } else {
        const rock = new THREE.Mesh(this.keep(new THREE.DodecahedronGeometry(def.radius * 0.92, 0)), stoneMat);
        rock.position.y = 0.62;
        rock.scale.set(1.05, 0.78, 0.95);
        g.add(rock);
      }
      g.position.set(obs.x, 0, obs.z);
      this.scene.add(g);
      this.obstacleMeshes.push(g);
    }

    // --- Pre-allocate Scarred / Restored Meadow Patch Pool ---
    const scarMat = this.keep(new THREE.MeshStandardMaterial({ map: scarTex, roughness: 0.97, metalness: 0 }));
    const lushPatchMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.turfLushHex, map: turfTex, roughness: 0.93, metalness: 0 }));
    const patchGeo = this.keep(new THREE.CylinderGeometry(1.55, 1.72, 0.08, 16));
    for (let i = 0; i < 14; i++) {
      const root = new THREE.Group();
      root.visible = false;
      const scarMesh = new THREE.Mesh(patchGeo, scarMat);
      scarMesh.position.y = 0.03;
      const bloomGroup = new THREE.Group();
      const lush = new THREE.Mesh(patchGeo, lushPatchMat);
      lush.position.y = 0.05;
      bloomGroup.add(lush);
      for (let f = 0; f < 6; f++) {
        const ang = (f / 6) * Math.PI * 2;
        const fl = new THREE.Mesh(petalGeo, f % 2 === 0 ? buttercupMat : daisyMat);
        fl.position.set(Math.cos(ang) * 0.85, 0.22, Math.sin(ang) * 0.85);
        bloomGroup.add(fl);
      }
      root.add(scarMesh, bloomGroup);
      this.scene.add(root);
      this.patchPool.push({ root, scarMesh, bloomGroup });
    }

    // --- Pre-allocate Scrappy Weathered-Tin Robotic Mower Pool (org1.jpg panels 1 & 3!) ---
    const tinMat = this.keep(new THREE.MeshStandardMaterial({ map: tinTex, roughness: 0.82, metalness: 0.08 }));
    const heavyTinMat = this.keep(new THREE.MeshStandardMaterial({ map: heavyTinTex, roughness: 0.84, metalness: 0.08 }));
    const rustWheelMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.mowerWheelRustHex, roughness: 0.84, metalness: 0.08 }));
    const tireMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x2a2623, roughness: 0.94, metalness: 0 }));
    const ledMat = this.keep(new THREE.MeshBasicMaterial({ color: PALETTE.mowerLedRedHex }));
    const handleMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.mowerHandleHex, roughness: 0.82, metalness: 0.14 }));
    const dustMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x8b7454, roughness: 0.96, metalness: 0, transparent: true, opacity: 0.65 }));

    const mowerWheelGeo = this.keep(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 10));
    const mowerHubGeo = this.keep(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 8));
    const mowerLedGeo = this.keep(new THREE.SphereGeometry(0.065, 8, 7));
    const mowerHandleBarGeo = this.keep(new THREE.CylinderGeometry(0.032, 0.032, 1.15, 6));
    const mowerBladeGeo = this.keep(new THREE.BoxGeometry(1.15, 0.05, 0.18));
    const dustGeo = this.keep(new THREE.SphereGeometry(0.14, 7, 6));

    for (let i = 0; i < 6; i++) {
      const root = new THREE.Group();
      root.visible = false;
      const bodyMat = i >= 4 ? heavyTinMat.clone() : tinMat.clone();
      this.keep(bodyMat);

      // Quirky wedged galvanized-tin housing
      const body = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.95, 0.68, 1.18)), bodyMat);
      body.position.set(0, 0.52, 0);
      const hood = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.88, 0.28, 0.66)), bodyMat);
      hood.position.set(0, 0.92, -0.18);
      hood.rotation.x = 0.28;
      root.add(body, hood);

      // Two glowing red LED eyes on the front face!
      for (const side of [-1, 1]) {
        const led = new THREE.Mesh(mowerLedGeo, ledMat);
        led.position.set(side * 0.22, 0.66, 0.6);
        root.add(led);
      }

      // Top status beacon (visible on heavy Mega-Mulcher)
      const beacon = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.12, 0.15, 0.22, 8)), ledMat);
      beacon.position.set(0, 1.14, -0.15);
      root.add(beacon);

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
        const hub = new THREE.Mesh(mowerHubGeo, rustWheelMat);
        wheelGroup.add(hub);
        root.add(wheelGroup);
        wheels.push(wheelGroup);
      }

      // Spindly dark-iron push handle sticking up at the back (org1.jpg!)
      for (const side of [-1, 1]) {
        const rod = new THREE.Mesh(mowerHandleBarGeo, handleMat);
        rod.position.set(side * 0.34, 1.02, -0.82);
        rod.rotation.x = -0.58;
        root.add(rod);
      }
      const grip = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.036, 0.036, 0.72, 6)), handleMat);
      grip.rotation.z = Math.PI * 0.5;
      grip.position.set(0, 1.5, -1.14);
      root.add(grip);

      // Spinning cutter underneath
      const blade = new THREE.Mesh(mowerBladeGeo, handleMat);
      blade.position.set(0, 0.14, 0.06);
      root.add(blade);

      // Charging / rolling dirt dust puffs
      const dustPuffs: THREE.Mesh[] = [];
      for (let d = 0; d < 2; d++) {
        const p = new THREE.Mesh(dustGeo, dustMat);
        p.position.set((d === 0 ? -0.32 : 0.32), 0.16, -0.72);
        root.add(p);
        dustPuffs.push(p);
      }

      // Soft contact shadow under each robotic mower
      const mowerShadow = new THREE.Mesh(
        this.keep(new THREE.CircleGeometry(0.76, 14)),
        this.keep(new THREE.MeshBasicMaterial({ color: 0x181c18, transparent: true, opacity: 0.3, depthWrite: false })),
      );
      mowerShadow.rotation.x = -Math.PI * 0.5;
      mowerShadow.position.y = 0.025;
      root.add(mowerShadow);

      this.scene.add(root);
      this.mowerPool.push({ root, body, bodyMat, blade, wheels, dustPuffs, beacon });
    }

    // --- Build Handcrafted Knit-Sweater / Felt Rival Farmers (`Jed` & `Mae`) ---
    const skinMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.rivalSkinHex, bumpMap: woolBumpTex, bumpScale: 0.015, roughness: 0.9, metalness: 0 }));
    const trouserMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x384354, bumpMap: woolBumpTex, bumpScale: 0.03, roughness: 0.94, metalness: 0 }));
    const bootMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x3b261a, roughness: 0.88, metalness: 0 }));
    const eyeWhiteMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.eyeWhiteHex, roughness: 0.7, metalness: 0 }));
    const pupilMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.eyePupilHex, roughness: 0.5, metalness: 0 }));

    for (const r of layout.rivalFarmers) {
      const def = RIVAL_FARMERS[r.kind];
      const root = new THREE.Group();
      root.visible = false;
      const farmerShadow = new THREE.Mesh(
        this.keep(new THREE.CircleGeometry(0.46, 12)),
        this.keep(new THREE.MeshBasicMaterial({ color: 0x181c18, transparent: true, opacity: 0.28, depthWrite: false })),
      );
      farmerShadow.rotation.x = -Math.PI * 0.5;
      farmerShadow.position.y = 0.025;
      root.add(farmerShadow);
      const bodyGroup = new THREE.Group();
      root.add(bodyGroup);

      const sweaterMat = this.keep(new THREE.MeshStandardMaterial({ map: knitOatTex, color: def.coatHex, roughness: 0.95, metalness: 0 }));
      const hatMat = this.keep(new THREE.MeshStandardMaterial({ color: def.hatHex, bumpMap: woolBumpTex, bumpScale: 0.03, roughness: 0.94, metalness: 0 }));

      // Legs & chunky boots
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.12, 0.11, 0.65, 8)), trouserMat);
        leg.position.set(side * 0.17, 0.44, 0);
        const boot = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.22, 0.18, 0.34)), bootMat);
        boot.position.set(side * 0.17, 0.09, 0.06);
        bodyGroup.add(leg, boot);
      }

      // Knit sweater torso + tweed vest
      const torso = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.28, 0.32, 0.78, 10)), sweaterMat);
      torso.position.y = 1.08;
      bodyGroup.add(torso);

      // Sculpted felt head, rosy nose, wide stop-motion eyes, flat cap!
      const head = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.26, 12, 10)), skinMat);
      head.position.set(0, 1.68, 0);
      const nose = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.065, 8, 7)), skinMat);
      nose.position.set(0, 1.66, 0.25);
      for (const side of [-1, 1]) {
        const e = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.048, 8, 7)), eyeWhiteMat);
        e.position.set(side * 0.09, 1.72, 0.21);
        const pu = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.024, 7, 6)), pupilMat);
        pu.position.set(side * 0.092, 1.72, 0.25);
        bodyGroup.add(e, pu);
      }
      const capCrown = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.29, 10, 8)), hatMat);
      capCrown.scale.set(1.06, 0.56, 1.18);
      capCrown.position.set(0, 1.88, 0.02);
      const capBrim = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.38, 0.05, 0.24)), hatMat);
      capBrim.position.set(0, 1.82, 0.26);
      bodyGroup.add(head, nose, capCrown, capBrim);

      // Stylized wooden/tin non-graphic shotgun
      const gunBarrel = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.042, 0.048, 1.05, 7)), handleMat);
      gunBarrel.rotation.x = Math.PI * 0.5;
      gunBarrel.position.set(0.34, 1.16, 0.44);
      const gunStock = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.11, 0.16, 0.4)), shackMat);
      gunStock.position.set(0.34, 1.12, -0.05);
      bodyGroup.add(gunBarrel, gunStock);

      // Ground telegraph warning cone + floating SHOTGUN badge
      const coneGroup = new THREE.Group();
      coneGroup.visible = false;
      const coneRadius = Math.tan(def.shotHalfAngle) * def.shotRange;
      const coneGeo = this.keep(new THREE.CircleGeometry(def.shotRange, 18, Math.PI * 0.5 - def.shotHalfAngle, def.shotHalfAngle * 2));
      const coneMat = this.keep(
        new THREE.MeshBasicMaterial({ color: PALETTE.shotgunConeHex, transparent: true, opacity: 0.36, side: THREE.DoubleSide }),
      );
      const coneMesh = new THREE.Mesh(coneGeo, coneMat);
      coneMesh.rotation.x = -Math.PI * 0.5;
      coneMesh.position.y = 0.09;
      coneGroup.add(coneMesh);
      root.add(coneGroup);

      // Brief cartoonish smoke puff on blast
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
      this.farmerRigs.push({ root, bodyGroup, coneGroup, coneMat, blastGroup, warnSprite });
    }

    // --- Build Grumpy Wool-Felt Rival Bull + Bright Red Dashed Charge Lane ---
    const bullDef = RIVAL_BULLS[RIVAL_BULL_KINDS[0]!];
    const bullWoolTex = this.keep(createWoolTexture(bullDef.coatHex, 0x422434, layout.seed + 511));
    const bullMat = this.keep(new THREE.MeshStandardMaterial({ map: bullWoolTex, bumpMap: woolBumpTex, bumpScale: 0.05, roughness: 0.94, metalness: 0 }));
    const bullHornMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.hornBaseHex, roughness: 0.82, metalness: 0 }));
    this.bullRoot = new THREE.Group();
    this.bullRoot.visible = false;

    const bullShadow = new THREE.Mesh(
      this.keep(new THREE.CircleGeometry(0.92, 16)),
      this.keep(new THREE.MeshBasicMaterial({ color: 0x181c18, transparent: true, opacity: 0.3, depthWrite: false })),
    );
    bullShadow.rotation.x = -Math.PI * 0.5;
    bullShadow.scale.set(0.9, 1.25, 1);
    bullShadow.position.y = 0.025;
    this.bullRoot.add(bullShadow);

    const bullTorso = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.68, 14, 10)), bullMat);
    bullTorso.position.set(0, 0.96, 0);
    bullTorso.scale.set(1.06, 0.96, 1.38);
    this.bullRoot.add(bullTorso);

    this.bullHead = new THREE.Group();
    this.bullHead.position.set(0, 1.1, 0.82);
    const bCranium = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.42, 12, 10)), bullMat);
    const bMuzzle = new THREE.Mesh(
      this.keep(new THREE.SphereGeometry(0.24, 10, 8)),
      this.keep(new THREE.MeshStandardMaterial({ color: 0xc29a8a, roughness: 0.92, metalness: 0 })),
    );
    bMuzzle.position.set(0, -0.14, 0.34);
    for (const side of [-1, 1]) {
      const e = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.085, 9, 8)), eyeWhiteMat);
      e.position.set(side * 0.18, 0.06, 0.34);
      const pu = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.044, 8, 7)), pupilMat);
      pu.position.set(side * 0.185, 0.06, 0.415);
      const horn = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.08, 0.62, 8)), bullHornMat);
      horn.position.set(side * 0.38, 0.22, 0.18);
      horn.rotation.set(0.65, 0, -side * 0.95);
      this.bullHead.add(e, pu, horn);
    }
    this.bullHead.add(bCranium, bMuzzle);
    this.bullRoot.add(this.bullHead);

    const bullLegGeo = this.keep(new THREE.CylinderGeometry(0.15, 0.13, 0.62, 8));
    for (const [lx, lz] of [
      [-0.36, 0.45],
      [0.36, 0.45],
      [-0.36, -0.45],
      [0.36, -0.45],
    ] as const) {
      const lp = new THREE.Group();
      lp.position.set(lx, 0.56, lz);
      const m = new THREE.Mesh(bullLegGeo, bullMat);
      m.position.y = -0.26;
      lp.add(m);
      this.bullRoot.add(lp);
      this.bullLegs.push(lp);
    }

    // Spinning dizzy stars when Barnacle crashes into a mower!
    this.bullDizzyGroup = new THREE.Group();
    this.bullDizzyGroup.position.set(0, 1.95, 0.5);
    this.bullDizzyGroup.visible = false;
    const starGeo = this.keep(new THREE.OctahedronGeometry(0.12, 0));
    const starMat = this.keep(new THREE.MeshBasicMaterial({ color: PALETTE.goldenBellHex }));
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2;
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55);
      this.bullDizzyGroup.add(star);
    }
    this.bullRoot.add(this.bullDizzyGroup);
    this.scene.add(this.bullRoot);

    // Bright red dashed ground charge lane for Barnacle telegraph!
    this.bullTelegraphGroup = new THREE.Group();
    this.bullTelegraphGroup.visible = false;
    const dashGeo = this.keep(new THREE.BoxGeometry(0.62, 0.06, 0.85));
    const dashMat = this.keep(new THREE.MeshBasicMaterial({ color: PALETTE.telegraphRedHex, transparent: true, opacity: 0.82 }));
    for (let i = 0; i < 10; i++) {
      const d = new THREE.Mesh(dashGeo, dashMat);
      d.position.set(0, 0.1, (i + 1) * 1.25);
      this.bullTelegraphGroup.add(d);
      this.bullTelegraphDashes.push(d);
    }
    this.scene.add(this.bullTelegraphGroup);

    // --- White Handcrafted Seagulls (with grass/hay tuft in beak when stealing — org1.jpg panel 4!) ---
    const gullBodyMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.gullWhiteHex, roughness: 0.9, metalness: 0 }));
    const gullWingMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.gullWingHex, roughness: 0.9, metalness: 0 }));
    const beakMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.gullBeakHex, roughness: 0.82, metalness: 0 }));
    const tuftMat = this.keep(new THREE.MeshStandardMaterial({ color: 0x6f9646, roughness: 0.94, metalness: 0 }));

    for (let i = 0; i < RULES.gullCount; i++) {
      const root = new THREE.Group();
      const body = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.24, 9, 8)), gullBodyMat);
      body.scale.set(0.85, 0.72, 1.5);
      const beak = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.055, 0.24, 6)), beakMat);
      beak.rotation.x = Math.PI * 0.5;
      beak.position.set(0, -0.02, 0.44);
      const wingGeo = this.keep(new THREE.BoxGeometry(0.75, 0.05, 0.28));
      const leftWing = new THREE.Mesh(wingGeo, gullWingMat);
      leftWing.position.set(-0.44, 0.05, 0);
      const rightWing = new THREE.Mesh(wingGeo, gullWingMat);
      rightWing.position.set(0.44, 0.05, 0);
      const grassTuft = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.12, 0.34, 5)), tuftMat);
      grassTuft.rotation.z = Math.PI * 0.4;
      grassTuft.position.set(0, -0.08, 0.54);
      grassTuft.visible = false;
      root.add(body, beak, leftWing, rightWing, grassTuft);
      this.scene.add(root);
      this.gullRigs.push({ root, leftWing, rightWing, grassTuft });
    }

    // --- Forage Food Pool & Golden Seed Pod Pool ---
    const foodGeo = this.keep(new THREE.DodecahedronGeometry(0.32, 0));
    for (let i = 0; i < 14; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const mat = this.keep(new THREE.MeshStandardMaterial({ color: 0xc29e53, bumpMap: woolBumpTex, bumpScale: 0.04, roughness: 0.94, metalness: 0 }));
      const base = new THREE.Mesh(foodGeo, mat);
      base.scale.set(1.2, 0.72, 1.1);
      base.position.y = 0.24;
      group.add(base);
      this.scene.add(group);
      this.foodPool.push({ group, base, mat });
    }

    const seedCoreGeo = this.keep(new THREE.SphereGeometry(0.24, 10, 8));
    const seedCoreMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.seedGoldHex, roughness: 0.72, metalness: 0.08, emissive: 0x5c4610, emissiveIntensity: 0.35 }));
    const seedRingGeo = this.keep(new THREE.TorusGeometry(0.36, 0.035, 6, 16));
    const seedRingMat = this.keep(new THREE.MeshBasicMaterial({ color: PALETTE.seedGlowHex }));
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const core = new THREE.Mesh(seedCoreGeo, seedCoreMat);
      core.position.y = 0.32;
      core.scale.set(0.9, 1.15, 0.9);
      const ring = new THREE.Mesh(seedRingGeo, seedRingMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = 0.08;
      g.add(core, ring);
      this.scene.add(g);
      this.seedPool.push(g);
    }

    // --- First-Person Knit-Sweater Hands + Carved Wooden Bristle Brush (org1.jpg panel 2!) ---
    this.handsGroup = new THREE.Group();
    this.camera.add(this.handsGroup);
    this.scene.add(this.camera);

    const sleeveMat = this.keep(new THREE.MeshStandardMaterial({ map: knitOatTex, roughness: 0.95, metalness: 0 }));
    const brushWoodMat = this.keep(new THREE.MeshStandardMaterial({ map: driftwoodTex, color: PALETTE.brushWoodHex, roughness: 0.88, metalness: 0 }));
    const bristleMat = this.keep(new THREE.MeshStandardMaterial({ color: PALETTE.brushBristleHex, bumpMap: woolBumpTex, bumpScale: 0.05, roughness: 0.96, metalness: 0 }));

    // Left hand (holds carried forage & golden seed pods)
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

    // Right hand holding the cohesive carved wooden Highland bristle brush (org1.jpg panel 2!)
    this.brushPivot = new THREE.Group();
    this.brushPivot.position.set(0.35, -0.3, -0.46);
    const rightSleeve = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.065, 0.078, 0.34, 8)), sleeveMat);
    rightSleeve.rotation.x = Math.PI * 0.45;
    rightSleeve.position.set(0.02, -0.04, 0.08);
    const rightHand = new THREE.Mesh(this.keep(new THREE.SphereGeometry(0.066, 8, 7)), skinMat);
    rightHand.position.set(0, 0.0, -0.08);
    const brushGroup = new THREE.Group();
    brushGroup.position.set(-0.02, 0.03, -0.14);
    brushGroup.rotation.set(0.35, 0.28, 0.15);
    const brushHandle = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.02, 0.026, 0.22, 8)), brushWoodMat);
    brushHandle.rotation.x = Math.PI * 0.5;
    brushHandle.position.set(0, 0, -0.06);
    const brushHead = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.095, 0.042, 0.13)), brushWoodMat);
    brushHead.position.set(0, 0.01, -0.2);
    const bristles = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.09, 0.065, 0.12)), bristleMat);
    bristles.position.set(0, -0.04, -0.2);
    brushGroup.add(brushHandle, brushHead, bristles);
    this.brushPivot.add(rightSleeve, rightHand, brushGroup);
    this.handsGroup.add(this.brushPivot);

    // --- Pre-allocated 96-slot Stop-Motion Particle Pool (wool tufts, mower bolts, hoof dust, gull feathers, petals) ---
    const particleGeo = this.keep(new THREE.DodecahedronGeometry(0.085, 0));
    for (let i = 0; i < 96; i++) {
      const mat = this.keep(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.92,
          metalness: 0.05,
          transparent: true,
          opacity: 0.92,
        }),
      );
      const mesh = new THREE.Mesh(particleGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        mat,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        spinX: 0,
        spinZ: 0,
        gravity: 6,
        drag: 2.2,
        life: 0,
        maxLife: 0.6,
        baseScale: 1,
      });
    }
  }

  /**
   * Optional runtime asset hook: applies loaded Blender 5.2.1 hero GLBs and ComfyUI matte
   * PBR textures from `public/assets/manifest.json` while keeping procedural fallbacks intact.
   */
  applyOptionalAssets(loaded: LoadedOptionalAssets): void {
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

    const adultGlb = loaded.models.get("cowAdult");
    const calfGlb = loaded.models.get("cowCalf");
    if (adultGlb || calfGlb) {
      for (let i = 0; i < this.cowRigs.length; i++) {
        const rig = this.cowRigs[i]!;
        const isAdult = rig.scaleGroup.scale.x >= 0.95;
        const tpl = isAdult ? adultGlb : calfGlb;
        if (tpl) attachOptionalCowGlb(rig, tpl);
      }
    }
  }

  /** Spawns a stop-motion tactile burst (wool tufts, mower bolts/sparks, hoof dust, gull feathers, splinters, petals). */
  spawnBurst(kind: BurstKind, x: number, y: number, z: number, colorHex?: number): void {
    const count =
      kind === "bolts" ? 14 : kind === "wool" ? 10 : kind === "feathers" ? 10 : kind === "dust" ? 8 : 9;
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor]!;
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;

      const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.41;
      const spread = kind === "bolts" ? 4.4 : kind === "wool" ? 2.1 : kind === "feathers" ? 2.4 : 2.8;
      const speed = spread * (0.55 + ((i * 37) % 10) * 0.06);

      slot.active = true;
      slot.mesh.visible = true;
      slot.mesh.position.set(x + Math.cos(ang) * 0.18, y + (i % 3) * 0.1, z + Math.sin(ang) * 0.18);
      slot.vx = Math.cos(ang) * speed;
      slot.vz = Math.sin(ang) * speed;

      if (kind === "wool") {
        slot.vy = 1.6 + (i % 4) * 0.35;
        slot.gravity = 2.8;
        slot.drag = 3.2;
        slot.maxLife = 0.85;
        slot.baseScale = 0.95 + (i % 3) * 0.25;
        slot.mat.color.setHex(colorHex ?? PALETTE.coatGingerHex);
        slot.mesh.scale.set(slot.baseScale, slot.baseScale * 0.8, slot.baseScale);
      } else if (kind === "bolts") {
        slot.vy = 3.2 + (i % 4) * 0.75;
        slot.gravity = 11.5;
        slot.drag = 1.1;
        slot.maxLife = 0.72;
        slot.baseScale = i % 3 === 0 ? 0.55 : 0.82;
        slot.mat.color.setHex(i % 3 === 0 ? PALETTE.goldenBellHex : i % 2 === 0 ? PALETTE.mowerWheelRustHex : 0x454b4f);
        slot.mesh.scale.set(slot.baseScale, slot.baseScale * 0.65, slot.baseScale * 1.4);
      } else if (kind === "feathers") {
        slot.vy = 1.4 + (i % 3) * 0.4;
        slot.gravity = 1.3;
        slot.drag = 4.2;
        slot.maxLife = 1.15;
        slot.baseScale = 1.05;
        slot.mat.color.setHex(PALETTE.gullWhiteHex);
        slot.mesh.scale.set(1.5, 0.28, 0.65);
      } else if (kind === "dust") {
        slot.vy = 0.9 + (i % 3) * 0.35;
        slot.gravity = 1.6;
        slot.drag = 3.5;
        slot.maxLife = 0.55;
        slot.baseScale = 1.35 + (i % 3) * 0.25;
        slot.mat.color.setHex(colorHex ?? PALETTE.drySandHex);
        slot.mesh.scale.setScalar(slot.baseScale);
      } else if (kind === "splinters") {
        slot.vy = 2.8 + (i % 4) * 0.5;
        slot.gravity = 10.2;
        slot.drag = 1.5;
        slot.maxLife = 0.75;
        slot.baseScale = 1.1;
        slot.mat.color.setHex(PALETTE.driftwoodHex);
        slot.mesh.scale.set(0.45, 0.35, 1.9);
      } else {
        slot.vy = 2.1 + (i % 3) * 0.5;
        slot.gravity = 3.6;
        slot.drag = 2.6;
        slot.maxLife = 0.85;
        slot.baseScale = 0.9;
        slot.mat.color.setHex(i % 2 === 0 ? PALETTE.goldenBellHex : 0xf4efe0);
        slot.mesh.scale.set(1.1, 0.45, 1.1);
      }
      slot.life = slot.maxLife;
      slot.spinX = (i % 2 === 0 ? 1 : -1) * 5.2;
      slot.spinZ = (i % 3 === 0 ? 1 : -1) * 4.4;
      slot.mat.opacity = 0.92;
    }
  }

  /** Advances the pooled stop-motion particle bursts smoothly. */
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
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.spinX * dt;
      p.mesh.rotation.z += p.spinZ * dt;
      const frac = Math.max(0, p.life / p.maxLife);
      p.mat.opacity = Math.min(0.92, frac * 1.4);
    }
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  render(snap: StageSnapshot): void {
    const p = snap.player;
    const motion = snap.reducedMotion ? 0.18 : 1.0;

    // First-person camera placement (yaw = 0 faces +Z toward ocean/cows; yaw = PI faces -Z toward North Gate)
    const walkBob = Math.sin(p.hopPhase) * 0.045 * motion;
    const rageShake = p.rageTimer > 0 ? Math.sin(snap.elapsed * 44) * 0.055 * motion : 0;
    const impactShakeX = snap.reducedMotion ? 0 : Math.sin(snap.elapsed * 95) * snap.shakeIntensity;
    const impactShakeY = snap.reducedMotion ? 0 : Math.cos(snap.elapsed * 82) * snap.shakeIntensity * 0.7;
    this.camera.position.set(p.x + rageShake + impactShakeX, RULES.eyeHeight + walkBob + impactShakeY, p.z);
    this.camera.rotation.y = p.yaw + Math.PI;
    this.camera.rotation.x = p.pitch;
    this.camera.rotation.z = p.rageTimer > 0 ? Math.sin(snap.elapsed * 22) * 0.028 * motion : 0;

    // Dynamic FOV punch during Highland Rage Charge (respects reduced motion!)
    const targetFov = p.rageTimer > 0 ? 70 + 8 * motion : p.calm ? 68 : 70;
    if (Math.abs(this.camera.fov - targetFov) > 0.15) {
      this.camera.fov += (targetFov - this.camera.fov) * 0.25;
      this.camera.updateProjectionMatrix();
    }

    // Animate first-person wooden bristle brush sweep & carried items
    const swing = p.brushSwingTimer > 0 ? Math.sin((p.brushSwingTimer / 0.42) * Math.PI) : 0;
    this.brushPivot.position.set(0.36 - swing * 0.24, -0.3 + swing * 0.11, -0.46 - swing * 0.18);
    this.brushPivot.rotation.set(swing * 0.42, swing * 0.55, swing * 0.35);

    for (let i = 0; i < this.handFoodMeshes.length; i++) {
      const m = this.handFoodMeshes[i]!;
      const kind = p.carryingFood[i];
      m.visible = Boolean(kind);
      if (kind) this.handFoodMats[i]!.color.setHex(FOODS[kind].baseHex);
    }
    for (let i = 0; i < this.handSeedMeshes.length; i++) {
      this.handSeedMeshes[i]!.visible = i < p.carryingSeeds;
    }

    // Animate ocean surf, surging tide foam crest & windswept coastal sea-grass tufts!
    this.water.position.z = snap.tideZ + 32;
    const surfLap = Math.sin(snap.elapsed * 2.4) * 0.24;
    this.foam.position.z = snap.tideZ + surfLap;
    this.foamCrest.position.z = snap.tideZ - 0.85 + Math.sin(snap.elapsed * 2.4 + 1.1) * 0.34;
    for (const blade of this.seaGrassBlades) {
      const sway = Math.sin(snap.elapsed * 2.1 + blade.phase) * 0.16 * motion;
      blade.mesh.rotation.z = blade.baseRotZ + sway;
      blade.mesh.rotation.x = blade.baseRotX + sway * 0.45;
    }

    // Central Coastal Pasture vitality
    const hpScale = Math.max(0.2, snap.centralHp / RULES.centralMaxHp);
    this.centralFlowers.scale.setScalar(0.55 + hpScale * 0.45);

    // North Gate Banner, Fair Truck & Golden Bell
    this.gateBanner.visible = snap.gateOpen;
    this.truckGroup.visible = snap.gateOpen || snap.chapter === "ending";
    this.goldenBell.visible = snap.gateOpen || snap.chapter === "ending";
    if (this.goldenBell.visible) {
      this.goldenBell.rotation.z = Math.sin(snap.elapsed * 3.8) * 0.14;
    }

    // Update Highland Cows (including physical eye-fringe parting!)
    for (let i = 0; i < this.cowRigs.length; i++) {
      const cow = snap.cows[i];
      const rig = this.cowRigs[i];
      if (!cow || !rig) continue;
      updateHighlandCowRig(rig, COWS[cow.kind], cow, this.camera.position, snap.elapsed, this.owned);
    }

    // Update Obstacles
    for (let i = 0; i < this.obstacleMeshes.length; i++) {
      const obs = snap.obstacles[i];
      this.obstacleMeshes[i]!.visible = Boolean(obs && !obs.broken);
    }

    // Update Meadow Patches
    for (let i = 0; i < this.patchPool.length; i++) {
      const rig = this.patchPool[i]!;
      const pt = snap.patches[i];
      if (!pt) {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;
      rig.root.position.set(pt.x, 0, pt.z);
      rig.scarMesh.visible = pt.state === "damaged";
      rig.bloomGroup.visible = pt.state === "restored";
      if (pt.state === "restored") {
        const s = 0.25 + pt.bloom * 0.75;
        rig.bloomGroup.scale.set(s, s, s);
      }
    }

    // Update Forage Food & Golden Seed Pods
    for (let i = 0; i < this.foodPool.length; i++) {
      const slot = this.foodPool[i]!;
      const f = snap.foods[i];
      if (!f) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;
      slot.group.position.set(f.x, Math.sin(snap.elapsed * 2.5 + f.id) * 0.04, f.z);
      slot.mat.color.setHex(FOODS[f.kind].baseHex);
    }
    for (let i = 0; i < this.seedPool.length; i++) {
      const g = this.seedPool[i]!;
      const s = snap.seeds[i];
      if (!s) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.position.set(s.x, Math.sin(snap.elapsed * 3.2 + s.id) * 0.08, s.z);
      g.rotation.y = snap.elapsed * 1.6 + s.id;
    }

    // Update Scrappy Weathered-Tin Robotic Mowers
    for (let i = 0; i < this.mowerPool.length; i++) {
      const rig = this.mowerPool[i]!;
      const m = snap.mowers[i];
      if (!m) {
        rig.root.visible = false;
        continue;
      }
      const def = MOWERS[m.kind];
      rig.root.visible = true;
      const bounce = Math.abs(Math.sin(m.spinPhase * 0.45)) * 0.04;
      rig.root.position.set(m.x, bounce, m.z);
      rig.root.rotation.y = m.yaw + (m.knockTimer > 0 ? m.knockTimer * 18 : 0);
      rig.root.scale.setScalar(def.isHeavy ? 1.38 : 0.96);
      rig.bodyMat.color.setHex(def.bodyHex);
      rig.beacon.visible = def.isHeavy;
      rig.blade.rotation.y = m.spinPhase;
      for (const w of rig.wheels) w.rotation.x = m.spinPhase * 0.6;
      for (let d = 0; d < rig.dustPuffs.length; d++) {
        const puff = rig.dustPuffs[d]!;
        const s = 0.55 + Math.abs(Math.sin(m.spinPhase * 0.4 + d * 2)) * 0.65;
        puff.scale.setScalar(s);
      }
    }

    // Update Handcrafted Competing Farmers (`Jed` & `Mae`)
    for (let i = 0; i < this.farmerRigs.length; i++) {
      const rig = this.farmerRigs[i]!;
      const f = snap.rivalFarmers[i];
      if (!f || f.state === "hidden") {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;
      rig.root.position.set(f.x, Math.abs(Math.sin(f.bobPhase)) * 0.05, f.z);
      rig.bodyGroup.rotation.y = f.yaw;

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

    // Update Grumpy Rival Bull (`Barnacle`) & Red Dashed Charge Lane
    const b = snap.rivalBull;
    if (b.state === "hidden") {
      this.bullRoot.visible = false;
      this.bullTelegraphGroup.visible = false;
    } else {
      this.bullRoot.visible = true;
      this.bullRoot.position.set(b.x, Math.abs(Math.sin(b.bobPhase)) * 0.07, b.z);
      this.bullRoot.rotation.y = b.yaw;
      this.bullHead.rotation.x = b.state === "telegraph" || b.state === "charge" ? 0.38 : 0;
      const stride = Math.sin(b.bobPhase) * 0.48;
      this.bullLegs[0]!.rotation.x = stride;
      this.bullLegs[1]!.rotation.x = -stride;
      this.bullLegs[2]!.rotation.x = -stride;
      this.bullLegs[3]!.rotation.x = stride;
      this.bullDizzyGroup.visible = b.state === "dizzy";
      if (this.bullDizzyGroup.visible) this.bullDizzyGroup.rotation.y = snap.elapsed * 5.5;

      const showLane = b.state === "telegraph" || b.state === "charge";
      this.bullTelegraphGroup.visible = showLane;
      if (showLane) {
        this.bullTelegraphGroup.position.set(b.x, 0, b.z);
        this.bullTelegraphGroup.rotation.y = b.yaw;
        const pulse = 0.75 + Math.abs(Math.sin(snap.elapsed * 14)) * 0.35;
        for (const d of this.bullTelegraphDashes) d.scale.x = pulse;
      }
    }

    // Update White Seagulls
    for (let i = 0; i < this.gullRigs.length; i++) {
      const rig = this.gullRigs[i]!;
      const g = snap.seagulls[i];
      if (!g) continue;
      rig.root.position.set(g.x, g.y, g.z);
      rig.root.rotation.y = g.yaw;
      const flap = Math.sin(g.wingPhase) * 0.55;
      rig.leftWing.rotation.z = flap;
      rig.rightWing.rotation.z = -flap;
      rig.grassTuft.visible = Boolean(g.carriedFood);
    }

    this.renderer.render(this.scene, this.camera);
  }

  getDiagnostics(): { calls: number; geometries: number; textures: number } {
    return {
      calls: this.renderer.info.render.calls,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    };
  }

  dispose(): void {
    this.optionalAssetsRef?.dispose();
    this.optionalAssetsRef = null;
    for (const item of this.owned) {
      try {
        item.dispose();
      } catch {
        // Ignore already-disposed GPU resource.
      }
    }
    this.owned.length = 0;
    this.scene.clear();
  }

  private keep<T extends { dispose(): void }>(item: T): T {
    this.owned.push(item);
    return item;
  }
}
