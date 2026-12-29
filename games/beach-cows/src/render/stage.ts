import type { AdaptiveView, QualityPresetId } from "@demos/quality";
import { SharedContactShadow, WeaponMotionSpring, createContactShadowMesh } from "@demos/render";
import * as THREE from "three";
import type { CowKind } from "../content/cows.ts";
import { FOODS, type FoodKind } from "../content/foods.ts";
import { RIVALS, type RivalKind } from "../content/rivals.ts";
import { RULES } from "../content/rules.ts";
import type { Chapter } from "../content/story.ts";
import type { BeachLayout } from "../world/beach.ts";
import {
  drawBadgeCanvas,
  makeBarnWoodTexture,
  makeCowCoatTexture,
  makeGrassTexture,
  makeHayTexture,
  makeSandTexture,
  makeSkyTexture,
  makeWaterNormalTexture,
} from "./textures.ts";

/** Read-only frame snapshot rendered by the photo-gloss stage (keeps `render` decoupled from `game`). */
export interface StageSnapshot {
  readonly elapsed: number;
  readonly chapter: Chapter;
  readonly gateOpen: boolean;
  readonly tideZ: number;
  readonly tideRising: boolean;
  readonly player: {
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly pitch: number;
    readonly carrying: readonly FoodKind[];
    readonly dashTimer: number;
    readonly invulnTimer: number;
    readonly hopPhase: number;
    readonly brushStrokeTimer: number;
  };
  readonly cows: readonly {
    readonly id: string;
    readonly name: string;
    readonly kind: CowKind;
    readonly generation: number;
    readonly isCalf: boolean;
    readonly coatColor: number;
    readonly patchColor: number;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly hunger: number;
    readonly friendship: number;
    readonly gloss: number;
    readonly value: number;
    readonly state: "graze" | "chasing" | "departed" | "escort";
    readonly happyTimer: number;
    readonly brushSparkleTimer: number;
    readonly bobPhase: number;
    readonly playerFeeds: number;
  }[];
  readonly foods: readonly {
    readonly id: number;
    readonly kind: FoodKind;
    readonly x: number;
    readonly z: number;
    readonly age: number;
    readonly targetedByGullId: number | null;
  }[];
  readonly seagulls: readonly {
    readonly id: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
    readonly state: "patrol" | "swoop" | "grab" | "flee";
    readonly wingPhase: number;
    readonly carriedFood: FoodKind | null;
  }[];
  readonly rivals: readonly {
    readonly kind: RivalKind;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly state: "forage" | "deliver" | "aim" | "hidden";
    readonly carrying: FoodKind | null;
    readonly aimTimer: number;
    readonly aimYaw: number;
    readonly aimLocked: boolean;
    readonly blastFlashTimer: number;
    readonly blastYaw: number;
    readonly bobPhase: number;
  }[];
}

interface FringeLock {
  readonly mesh: THREE.Mesh;
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly side: number; // -1..+1 across forehead
  readonly roughTiltZ: number;
  readonly roughTiltX: number;
}

interface ShaggyLock {
  readonly mesh: THREE.Mesh;
  readonly side: -1 | 1;
  readonly baseZ: number;
  readonly roughSplay: number;
}

interface CowRig {
  readonly root: THREE.Group;
  readonly modelGroup: THREE.Group;
  readonly coatMat: THREE.MeshPhysicalMaterial;
  readonly fringeMat: THREE.MeshPhysicalMaterial;
  coatTexture: THREE.CanvasTexture | null;
  assignedCowId: string;
  readonly headGroup: THREE.Group;
  readonly earL: THREE.Mesh;
  readonly earR: THREE.Mesh;
  readonly adultHornsGroup: THREE.Group;
  readonly calfHornsGroup: THREE.Group;
  readonly fringeGroup: THREE.Group;
  readonly fringeLocks: FringeLock[];
  readonly shadesGroup: THREE.Group;
  readonly crownGroup: THREE.Group;
  readonly runwayRing: THREE.Mesh;
  readonly runwayRingMat: THREE.MeshBasicMaterial;
  readonly tartanBandana: THREE.Mesh;
  readonly shaggyLocks: ShaggyLock[];
  readonly tailGroup: THREE.Group;
  readonly legFL: THREE.Group;
  readonly legFR: THREE.Group;
  readonly legBL: THREE.Group;
  readonly legBR: THREE.Group;
  readonly shadow: THREE.Mesh;
  readonly sheenMotes: THREE.Mesh[];
  readonly barGroup: THREE.Group;
  readonly barFill: THREE.Mesh;
  readonly barFillMat: THREE.MeshBasicMaterial;
  readonly chaseBadge: THREE.Mesh;
  readonly badgeCanvas: HTMLCanvasElement;
  readonly badgeTex: THREE.CanvasTexture;
  readonly nameSprite: THREE.Sprite;
  lastBadgeKey: string;
}

interface GullRig {
  readonly root: THREE.Group;
  readonly leftWing: THREE.Group;
  readonly rightWing: THREE.Group;
  readonly shadow: THREE.Mesh;
  readonly carried: THREE.Mesh;
  readonly carriedMat: THREE.MeshStandardMaterial;
}

interface RivalRig {
  readonly root: THREE.Group;
  readonly legL: THREE.Group;
  readonly legR: THREE.Group;
  readonly carryMesh: THREE.Mesh;
  readonly carryMat: THREE.MeshStandardMaterial;
  readonly warnBadge: THREE.Mesh;
  readonly coneGroup: THREE.Group;
  readonly coneMesh: THREE.Mesh;
  readonly coneMat: THREE.MeshBasicMaterial;
  readonly blastGroup: THREE.Group;
  readonly aimSprite: THREE.Sprite;
  readonly shadow: THREE.Mesh;
}

interface FoodSlot {
  readonly group: THREE.Group;
  readonly base: THREE.Mesh;
  readonly top: THREE.Mesh;
  readonly ring: THREE.Mesh;
  readonly baseMat: THREE.MeshPhysicalMaterial;
  readonly topMat: THREE.MeshPhysicalMaterial;
}

interface BeachQualityConfig {
  far: number;
  fog: number;
  shadowSize: number;
  shadowFar: number;
  envSize: number;
  maxRatio: number;
  aniso: number;
  tuftStep: number;
}

/** Ultra keeps the pitch look. Mobile shortens the far plane and hides the cut with denser fog. */
export const BEACH_QUALITY_CONFIGS: Readonly<Record<QualityPresetId, BeachQualityConfig>> = {
  mobile: { far: 200, fog: 0.011, shadowSize: 512, shadowFar: 64, envSize: 64, maxRatio: 1.5, aniso: 2, tuftStep: 9 },
  low: { far: 210, fog: 0.0095, shadowSize: 512, shadowFar: 70, envSize: 64, maxRatio: 1.0, aniso: 2, tuftStep: 9 },
  medium: { far: 230, fog: 0.007, shadowSize: 1024, shadowFar: 90, envSize: 96, maxRatio: 1.35, aniso: 4, tuftStep: 6 },
  high: { far: 250, fog: 0.0054, shadowSize: 1024, shadowFar: 100, envSize: 128, maxRatio: 1.75, aniso: 8, tuftStep: 4.5 },
  ultra: { far: 260, fog: 0.0046, shadowSize: 1024, shadowFar: 110, envSize: 128, maxRatio: 2.0, aniso: 8, tuftStep: 4.5 },
};

/**
 * Pitch-ready photo-gloss PBR Three.js first-person stage for Beach Cows.
 * Uses ACES Filmic tone mapping, PMREM golden-hour sky reflections, reflective ocean water,
 * dynamic clearcoat cow hides that visibly gain sheen when brushed, sculpted farm/beach props,
 * and calm toned-down telegraph visuals. Tracks and frees every GPU allocation in `dispose()`.
 */
export class Stage {
  readonly quality: QualityPresetId;
  private readonly qualityCfg: BeachQualityConfig;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.08, 260);
  private readonly owned: { dispose(): void }[] = [];
  private readonly contactShadow = new SharedContactShadow(0.46);
  private readonly shadowGeo: THREE.PlaneGeometry;
  private readonly shadowMat: THREE.ShaderMaterial;
  private readonly brushSpring = new WeaponMotionSpring();
  private lastYaw = 0;
  private lastPitch = 0;
  private lastElapsed = 0;
  private cinematicCam: {
    x: number;
    y: number;
    z: number;
    lookX: number;
    lookY: number;
    lookZ: number;
    fov: number;
    hideHands: boolean;
  } | null = null;

  private readonly water: THREE.Mesh;
  private readonly waterNormalTex: THREE.CanvasTexture;
  private readonly foam: THREE.Mesh;
  private readonly wetSand: THREE.Mesh;
  private readonly handsGroup: THREE.Group;
  private readonly brushGroup: THREE.Group;
  private readonly handCarryMeshes: THREE.Mesh[] = [];
  private readonly handCarryMats: THREE.MeshPhysicalMaterial[] = [];
  private readonly cowRigs: CowRig[] = [];
  private readonly gullRigs: GullRig[] = [];
  private readonly rivalRigs: RivalRig[] = [];
  private readonly gateArchGroup: THREE.Group;
  private readonly gateLanternMats: THREE.MeshStandardMaterial[] = [];
  private readonly truckGroup: THREE.Group;
  private readonly goldenBellGroup: THREE.Group;
  private readonly fairMirrorBall: THREE.Mesh;
  private readonly buntingFlags: THREE.Mesh[] = [];
  private readonly foodPool: FoodSlot[] = [];

  constructor(renderer: THREE.WebGLRenderer, layout: BeachLayout, quality: QualityPresetId = "ultra") {
    this.renderer = renderer;
    this.quality = quality;
    this.qualityCfg = BEACH_QUALITY_CONFIGS[quality];
    this.camera.far = this.qualityCfg.far;
    this.camera.updateProjectionMatrix();
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = quality === "mobile" || quality === "low" ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    // Warm golden-hour coastal atmosphere matching the horizon of our procedural sky dome.
    this.scene.background = new THREE.Color(0xbcd9eb);
    this.scene.fog = new THREE.FogExp2(0xd8e4df, this.qualityCfg.fog);
    this.camera.rotation.order = "YXZ";

    const retainedShadow = this.contactShadow.retain();
    this.shadowGeo = retainedShadow.geo;
    this.shadowMat = retainedShadow.mat;
    this.owned.push({ dispose: () => this.contactShadow.release() });

    // Golden-hour sky dome + baked PMREM sky reflections for glossy cow coats, wet sand, and ocean.
    const skyTex = this.track(makeSkyTexture());
    const skyGeo = this.track(new THREE.SphereGeometry(185, 32, 20));
    const skyMat = this.track(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyDome);
    this.bakeSkyReflections(skyDome);

    // Three-point golden-hour coastal sunlight: warm low-angle sun + cool sea-sky bounce + golden rim.
    const hemi = new THREE.HemisphereLight(0xa6d2f5, 0xd4a46a, 0.76);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffd79b, 2.45);
    sun.position.set(32, 15, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.qualityCfg.shadowSize, this.qualityCfg.shadowSize);
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = this.qualityCfg.shadowFar;
    sun.shadow.camera.left = -36;
    sun.shadow.camera.right = 36;
    sun.shadow.camera.top = 42;
    sun.shadow.camera.bottom = -42;
    sun.shadow.bias = -0.0008;
    this.scene.add(sun);

    const seaRim = new THREE.DirectionalLight(0x88c9e8, 0.42);
    seaRim.position.set(-22, 10, 32);
    this.scene.add(seaRim);

    // Procedural PBR textures for terrain and farm architecture.
    const grassTex = this.track(makeGrassTexture());
    const drySandTex = this.track(makeSandTexture(false));
    const wetSandTex = this.track(makeSandTexture(true));
    const barnTex = this.track(makeBarnWoodTexture());
    const hayTex = this.track(makeHayTexture());
    this.waterNormalTex = this.track(makeWaterNormalTexture());

    // Farmyard pasture (north).
    const farmGeo = this.track(new THREE.PlaneGeometry(RULES.beachHalfX * 2 + 24, RULES.farmMaxZ - RULES.farmMinZ + 12));
    farmGeo.rotateX(-Math.PI * 0.5);
    const farmMat = this.track(new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.9, metalness: 0.0 }));
    const farmMesh = new THREE.Mesh(farmGeo, farmMat);
    farmMesh.position.set(0, -0.01, (RULES.farmMinZ + RULES.farmMaxZ) * 0.5 - 3);
    farmMesh.receiveShadow = true;
    this.scene.add(farmMesh);

    // Coastal meadow flanking the path.
    const meadowGeo = this.track(new THREE.PlaneGeometry(RULES.beachHalfX * 2 + 24, RULES.duneMinZ - RULES.farmMaxZ + 2));
    meadowGeo.rotateX(-Math.PI * 0.5);
    const meadowMat = this.track(new THREE.MeshStandardMaterial({ map: grassTex, color: 0xdbe6c8, roughness: 0.92 }));
    const meadow = new THREE.Mesh(meadowGeo, meadowMat);
    meadow.position.set(0, -0.015, (RULES.farmMaxZ + RULES.duneMinZ) * 0.5);
    meadow.receiveShadow = true;
    this.scene.add(meadow);

    // Sun-baked dirt trail down to the beach.
    const trailGeo = this.track(new THREE.PlaneGeometry(RULES.gateHalfWidth * 2 + 2.4, RULES.duneMinZ - RULES.farmMaxZ + 3));
    trailGeo.rotateX(-Math.PI * 0.5);
    const trailMat = this.track(new THREE.MeshStandardMaterial({ map: drySandTex, color: 0xc2a882, roughness: 0.92 }));
    const trail = new THREE.Mesh(trailGeo, trailMat);
    trail.position.set(0, 0.01, (RULES.farmMaxZ + RULES.duneMinZ) * 0.5);
    trail.receiveShadow = true;
    this.scene.add(trail);

    // Grassy dune ridge at the top of the beach.
    const duneGeo = this.track(new THREE.PlaneGeometry(RULES.beachHalfX * 2 + 24, RULES.duneMaxZ - RULES.duneMinZ + 1.5));
    duneGeo.rotateX(-Math.PI * 0.5);
    const duneMat = this.track(new THREE.MeshStandardMaterial({ map: grassTex, color: 0xd6d29f, roughness: 0.92 }));
    const dune = new THREE.Mesh(duneGeo, duneMat);
    dune.position.set(0, 0.0, (RULES.duneMinZ + RULES.duneMaxZ) * 0.5);
    dune.receiveShadow = true;
    this.scene.add(dune);

    // Warm dry beach sand.
    const drySandDepth = RULES.tideHighZ - RULES.duneMaxZ + 4;
    const drySandGeo = this.track(new THREE.PlaneGeometry(RULES.beachHalfX * 2 + 28, drySandDepth));
    drySandGeo.rotateX(-Math.PI * 0.5);
    const drySandMat = this.track(new THREE.MeshStandardMaterial({ map: drySandTex, roughness: 0.88, metalness: 0.0 }));
    const drySand = new THREE.Mesh(drySandGeo, drySandMat);
    drySand.position.set(0, 0.004, RULES.duneMaxZ + drySandDepth * 0.5 - 1);
    drySand.receiveShadow = true;
    this.scene.add(drySand);

    // Glossy wet shoreline sand — reflects the golden sky & surf!
    const wetSandGeo = this.track(new THREE.PlaneGeometry(RULES.beachHalfX * 2 + 28, RULES.waterOuterZ - RULES.tideHighZ + 6));
    wetSandGeo.rotateX(-Math.PI * 0.5);
    const wetSandMat = this.track(
      new THREE.MeshPhysicalMaterial({
        map: wetSandTex,
        roughness: 0.16,
        metalness: 0.04,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.25,
      }),
    );
    this.wetSand = new THREE.Mesh(wetSandGeo, wetSandMat);
    this.wetSand.position.set(0, 0.012, (RULES.tideHighZ + RULES.waterOuterZ) * 0.5);
    this.wetSand.receiveShadow = true;
    this.scene.add(this.wetSand);

    // Reflective animated ocean water.
    const waterDepth = RULES.waterOuterZ - RULES.tideHighZ + 48;
    const waterGeo = this.track(new THREE.PlaneGeometry(RULES.beachHalfX * 2 + 120, waterDepth));
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x094e78,
        roughness: 0.16,
        metalness: 0.12,
        clearcoat: 0.95,
        clearcoatRoughness: 0.1,
        normalMap: this.waterNormalTex,
        normalScale: new THREE.Vector2(0.75, 0.75),
        envMapIntensity: 0.92,
        transparent: true,
        opacity: 0.96,
      }),
    );
    this.water = new THREE.Mesh(waterGeo, waterMat);
    this.water.position.set(0, 0.075, RULES.tideLowZ + waterDepth * 0.5);
    this.scene.add(this.water);

    // Soft coastal surf foam ribbon.
    const foamGeo = this.track(new THREE.PlaneGeometry(RULES.beachHalfX * 2 + 90, 1.35));
    foamGeo.rotateX(-Math.PI * 0.5);
    const foamMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf7fbff,
        roughness: 0.55,
        transparent: true,
        opacity: 0.72,
      }),
    );
    this.foam = new THREE.Mesh(foamGeo, foamMat);
    this.foam.position.set(0, 0.095, RULES.tideLowZ);
    this.scene.add(this.foam);

    // Sculpted environmental props from layout.
    this.buildEnvironmentProps(layout, barnTex, hayTex);

    // Seaside Fair carved timber archway sign + glinting mirror sun-catcher & bunting!
    this.fairMirrorBall = this.buildFairArchSign();
    // Left-field coastal fairground flair: striped retro beach umbrella & glossy turquoise surfboard on the dunes!
    this.buildBeachShowProps();

    // Marked exit gate arch (calm warm lantern glow when open — no harsh strobing!).
    this.gateArchGroup = this.buildExitGateArch();
    this.scene.add(this.gateArchGroup);

    // Classic glossy blue-and-cream cattle farm truck.
    this.truckGroup = this.buildFarmTruck();
    this.truckGroup.position.set(RULES.gateX - 6.8, 0, RULES.gateZ - 2.4);
    this.truckGroup.visible = false;
    this.scene.add(this.truckGroup);

    // Sculpted Golden Bell brass award stand placed clearly in front of the gate for the ending vignette.
    this.goldenBellGroup = this.buildGoldenBell();
    this.goldenBellGroup.position.set(RULES.gateX, 0, RULES.gateZ + 2.4);
    this.goldenBellGroup.visible = false;
    this.scene.add(this.goldenBellGroup);

    // First-person sculpted hands: left carries food, right holds the glossy wooden cow brush.
    this.handsGroup = new THREE.Group();
    this.brushGroup = this.buildFirstPersonHands();
    this.camera.add(this.handsGroup);
    this.scene.add(this.camera);

    // Pooled PBR cow rigs (supports 3 founders + dynamic multi-gen calves up to maxActiveCows).
    for (let i = 0; i < RULES.maxActiveCows; i++) {
      const rig = this.buildCowRig(i);
      rig.root.visible = false;
      rig.shadow.visible = false;
      this.scene.add(rig.root, rig.shadow);
      this.cowRigs.push(rig);
    }

    // Sculpted seagulls.
    for (let i = 0; i < RULES.seagullCount; i++) {
      const rig = this.buildGullRig();
      this.scene.add(rig.root, rig.shadow);
      this.gullRigs.push(rig);
    }

    // Sculpted rival farmers with shotguns and smooth non-flashing telegraph cones.
    for (const r of layout.rivals) {
      const rig = this.buildRivalRig(r.kind);
      rig.root.position.set(r.x, 0, r.z);
      this.scene.add(rig.root, rig.shadow, rig.coneGroup, rig.blastGroup, rig.aimSprite);
      this.rivalRigs.push(rig);
    }

    // Pooled sculpted food bundles (glinting wet seaweed, hay sheaves, grass tufts).
    const poolSize = RULES.maxFoodOnBeach + 10;
    const baseGeo = this.track(new THREE.DodecahedronGeometry(0.46, 1));
    const topGeo = this.track(new THREE.DodecahedronGeometry(0.32, 1));
    const ringGeo = this.track(new THREE.RingGeometry(0.62, 0.84, 24));
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xf2c94c, transparent: true, opacity: 0.72, side: THREE.DoubleSide }),
    );
    for (let i = 0; i < poolSize; i++) {
      const group = new THREE.Group();
      const baseMat = this.track(
        new THREE.MeshPhysicalMaterial({ color: 0x6ab344, roughness: 0.6, clearcoat: 0.2, clearcoatRoughness: 0.3 }),
      );
      const topMat = this.track(
        new THREE.MeshPhysicalMaterial({ color: 0xa6e078, roughness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.2 }),
      );
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 0.2;
      base.scale.set(1.15, 0.55, 1.15);
      base.castShadow = true;
      const top = new THREE.Mesh(topGeo, topMat);
      top.position.set(0.08, 0.38, -0.04);
      top.scale.set(1.0, 0.65, 1.0);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.04;
      ring.visible = false;
      group.add(base, top, ring);
      group.visible = false;
      this.scene.add(group);
      this.foodPool.push({ group, base, top, ring, baseMat, topMat });
    }

    const maxAniso = Math.min(this.qualityCfg.aniso, this.renderer.capabilities.getMaxAnisotropy());
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const mat of mats) {
        const maps = mat as THREE.MeshStandardMaterial;
        for (const tex of [maps.map, maps.normalMap, maps.roughnessMap, maps.metalnessMap]) {
          if (tex) tex.anisotropy = maxAniso;
        }
      }
    });
  }

  private bakeSkyReflections(skyDome: THREE.Mesh): void {
    const tempScene = new THREE.Scene();
    const skyClone = new THREE.Mesh(skyDome.geometry, skyDome.material);
    tempScene.add(skyClone);
    const cubeRT = new THREE.WebGLCubeRenderTarget(this.qualityCfg.envSize, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    const cubeCam = new THREE.CubeCamera(0.5, 220, cubeRT);
    cubeCam.update(this.renderer, tempScene);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileCubemapShader();
    const envRT = this.track(pmrem.fromCubemap(cubeRT.texture));
    cubeRT.dispose();
    pmrem.dispose();
    this.scene.environment = envRT.texture;
  }

  sync(s: StageSnapshot): void {
    const dt = clamp(s.elapsed - this.lastElapsed, 0, 0.1);
    this.lastElapsed = s.elapsed;

    // Animated ocean tide & scrolling glossy wave normals.
    const waterDepth = RULES.waterOuterZ - RULES.tideHighZ + 48;
    this.water.position.z = s.tideZ + waterDepth * 0.5;
    this.waterNormalTex.offset.set(s.elapsed * 0.04, s.elapsed * (s.tideRising ? -0.09 : 0.06));
    this.foam.position.z = s.tideZ + 0.15;
    this.foam.scale.z = s.tideRising ? 1.35 + Math.sin(s.elapsed * 2.2) * 0.15 : 0.92;
    this.wetSand.position.z = (Math.min(RULES.tideHighZ, s.tideZ) + RULES.waterOuterZ) * 0.5;

    // First-person camera with natural stride bob (or optional cinematic dolly/orbit override for QA/trailers).
    if (this.cinematicCam) {
      this.camera.position.set(this.cinematicCam.x, this.cinematicCam.y, this.cinematicCam.z);
      if (this.camera.fov !== this.cinematicCam.fov) {
        this.camera.fov = this.cinematicCam.fov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.lookAt(this.cinematicCam.lookX, this.cinematicCam.lookY, this.cinematicCam.lookZ);
      this.handsGroup.visible = !this.cinematicCam.hideHands;
    } else {
      const targetFov = s.player.dashTimer > 0 ? 75.5 : s.player.brushStrokeTimer > 0 ? 70.2 : 68;
      const nextFov = this.camera.fov + (targetFov - this.camera.fov) * Math.min(1, dt * 14);
      if (Math.abs(nextFov - this.camera.fov) > 0.02) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      this.handsGroup.visible = true;
      const bob = Math.abs(Math.sin(s.player.hopPhase)) * (s.player.dashTimer > 0 ? 0.08 : 0.038);
      const brushSwing =
        s.player.brushStrokeTimer > 0
          ? Math.sin((s.player.brushStrokeTimer / RULES.brushStrokeSeconds) * Math.PI) * 0.026
          : 0;
      this.camera.position.set(s.player.x, RULES.eyeHeight + bob, s.player.z);
      this.camera.rotation.y = s.player.yaw;
      this.camera.rotation.x = s.player.pitch + brushSwing * 0.35;
      this.camera.rotation.z = -brushSwing;
    }

    // Spin the Seaside Fair sun-catcher mirror ball & sway festive bunting flags in the sea breeze!
    this.fairMirrorBall.rotation.y = s.elapsed * 0.95;
    for (let b = 0; b < this.buntingFlags.length; b++) {
      this.buntingFlags[b]!.rotation.x = Math.sin(s.elapsed * 3.1 + b * 0.55) * 0.22;
    }

    // Smooth inertia for first-person hands & wooden cow brush (no harsh blinking!).
    const dYaw = s.player.yaw - this.lastYaw;
    const dPitch = s.player.pitch - this.lastPitch;
    this.lastYaw = s.player.yaw;
    this.lastPitch = s.player.pitch;
    const springOut = this.brushSpring.step({
      dt: Math.max(dt, 1 / 120),
      lookX: clamp(dYaw * 2.5, -1, 1),
      lookY: clamp(dPitch * 2.5, -1, 1),
      aim: 0,
      speed: s.player.dashTimer > 0 ? 1 : 0.3,
      grounded: true,
      vy: 0,
      sprinting: s.player.dashTimer > 0,
      swayScale: 0.45,
    });

    // Calm subtle dip during post-hit invulnerability instead of harsh flashing.
    const invulnDip = s.player.invulnTimer > 0 ? -0.05 * Math.sin(s.elapsed * 8) : 0;
    this.handsGroup.position.set(springOut.posX, springOut.posY + invulnDip, springOut.posZ);
    this.handsGroup.rotation.set(springOut.rotX * 0.4, springOut.rotY * 0.4, springOut.rotZ * 0.4);

    // Animate wooden grooming brush sweeping smoothly across the view during a brush stroke!
    const strokeRatio = clamp(s.player.brushStrokeTimer / RULES.brushStrokeSeconds, 0, 1);
    if (strokeRatio > 0) {
      const sweep = Math.sin(strokeRatio * Math.PI);
      this.brushGroup.position.set(0.32 - sweep * 0.24, -0.25 + sweep * 0.09, -0.58 - sweep * 0.14);
      this.brushGroup.rotation.set(-0.2 + sweep * 0.35, 0.15 + sweep * 0.55, -0.15 - sweep * 0.45);
    } else {
      const idle = Math.sin(s.elapsed * 2.1) * 0.012;
      this.brushGroup.position.set(0.34, -0.27 + idle, -0.56);
      this.brushGroup.rotation.set(-0.18, 0.18, -0.1);
    }

    for (let i = 0; i < this.handCarryMeshes.length; i++) {
      const kind = s.player.carrying[i];
      const mesh = this.handCarryMeshes[i]!;
      mesh.visible = kind !== undefined;
      if (kind !== undefined) {
        const def = FOODS[kind];
        const mat = this.handCarryMats[i]!;
        mat.color.setHex(def.color);
        mat.clearcoat = def.washRisk ? 0.85 : 0.15;
        mat.roughness = def.washRisk ? 0.24 : 0.72;
      }
    }

    // Exit gate arch (calm steady warm lantern glow — zero harsh strobing).
    this.gateArchGroup.visible = s.gateOpen || s.chapter === "ending";
    if (this.gateArchGroup.visible) {
      const warmGlow = 0.65 + Math.sin(s.elapsed * 2.2) * 0.15;
      for (const m of this.gateLanternMats) {
        m.emissiveIntensity = warmGlow;
      }
    }

    this.truckGroup.visible = s.gateOpen || s.chapter === "ending";
    this.goldenBellGroup.visible = s.chapter === "ending";
    if (this.goldenBellGroup.visible) {
      this.goldenBellGroup.rotation.y = Math.sin(s.elapsed * 1.4) * 0.18;
    }

    // Sync active cows & dynamic calves with visible photo-gloss coat updates!
    for (let i = 0; i < this.cowRigs.length; i++) {
      const rig = this.cowRigs[i]!;
      const cow = s.cows[i];
      if (!cow) {
        rig.root.visible = false;
        rig.shadow.visible = false;
        continue;
      }

      if (rig.assignedCowId !== cow.id) {
        rig.assignedCowId = cow.id;
        rig.coatTexture?.dispose();
        const seed = hashString(cow.id);
        rig.coatTexture = makeCowCoatTexture(cow.coatColor, cow.patchColor, seed);
        rig.coatMat.map = rig.coatTexture;
        rig.coatMat.needsUpdate = true;
        rig.fringeMat.map = rig.coatTexture;
        rig.fringeMat.needsUpdate = true;

        // Subtle deterministic lineage variation in curved Highland horn span & sweep!
        const hornWidth = 0.88 + ((seed % 29) / 28) * 0.28 + Math.min(0.12, (cow.generation - 1) * 0.04);
        const hornLift = 0.9 + (((seed >> 3) % 23) / 22) * 0.24;
        rig.adultHornsGroup.scale.set(hornWidth, hornLift, 0.95 + ((seed % 11) / 10) * 0.14);
        rig.calfHornsGroup.scale.set(0.92 + ((seed % 13) / 12) * 0.16, 0.95, 1.0);
      }

      // Dynamic Highland grooming & PBR photo-gloss:
      // Unbrushed => matte shaggy coat + tousled long fringe hanging over the eyes.
      // Brushed   => fringe parts & combs neatly off the eyes, shaggy locks sleeken, clearcoat gleams!
      const g = clamp(cow.gloss, 0, 1);
      rig.coatMat.clearcoat = 0.06 + g * 0.94;
      rig.coatMat.clearcoatRoughness = 0.44 - g * 0.37;
      rig.coatMat.roughness = 0.88 - g * 0.68;
      rig.coatMat.envMapIntensity = 0.52 + g * 1.38;

      rig.fringeMat.clearcoat = 0.08 + g * 0.92;
      rig.fringeMat.clearcoatRoughness = 0.42 - g * 0.36;
      rig.fringeMat.roughness = 0.86 - g * 0.66;
      rig.fringeMat.envMapIntensity = 0.55 + g * 1.35;

      // Toggle full curved Highland horns (adults) vs cute small horn buds (calves),
      // plus tartan pedigree bandana on Gen 2+ descendants!
      rig.adultHornsGroup.visible = !cow.isCalf;
      rig.calfHornsGroup.visible = cow.isCalf;
      rig.tartanBandana.visible = cow.generation >= 2 || cow.isCalf;

      // Left-field Glamour Tiers:
      // Gloss >= 60% => Retro teal-and-gold coastal aviator shades pop onto the Highland cow's face!
      // Gloss >= 88% => Floating spinning Show-Ring Crown + golden-turquoise runway halo!
      const hasShades = g >= RULES.shadesGlossThreshold;
      rig.shadesGroup.visible = hasShades;
      if (hasShades) {
        const pop = Math.min(1, (g - RULES.shadesGlossThreshold) * 6 + 0.72);
        rig.shadesGroup.scale.setScalar(pop);
      }
      const hasCrown = g >= RULES.crownGlossThreshold;
      rig.crownGroup.visible = hasCrown;
      rig.runwayRing.visible = hasCrown;
      if (hasCrown) {
        rig.crownGroup.position.y = 0.66 + Math.sin(s.elapsed * 3.4 + i) * 0.055;
        rig.crownGroup.rotation.y = s.elapsed * 1.9 + i;
        rig.runwayRing.rotation.z = s.elapsed * 1.1;
        rig.runwayRingMat.opacity = 0.45 + Math.sin(s.elapsed * 3.2 + i) * 0.14;
      }

      // Animate Highland eye-fringe grooming as gloss increases (0 = shaggy hair over eyes, 1 = combed & parted!).
      const swish =
        cow.brushSparkleTimer > 0
          ? Math.sin(s.elapsed * 14) * 0.08
          : Math.sin(s.elapsed * 2.2 + i) * 0.025;
      rig.fringeGroup.rotation.x = 0.1 - g * 0.34;
      for (const lock of rig.fringeLocks) {
        const partOffset = lock.side * g * 0.11;
        lock.mesh.position.set(
          lock.baseX + partOffset,
          lock.baseY + g * 0.055,
          lock.baseZ - g * 0.025,
        );
        // Tousled hanging fringe when unbrushed -> neatly parted silky locks when brushed!
        lock.mesh.rotation.z = lock.roughTiltZ * (1 - g) - lock.side * g * 0.42 + swish;
        lock.mesh.rotation.x = lock.roughTiltX * (1 - g) - g * 0.18;
        lock.mesh.scale.set(1.06 - g * 0.14, 1.0 - g * 0.1, 1.05 - g * 0.16);
      }

      // Animate shaggy Highland flank coat locks: puffy/tousled when unbrushed -> sleek & neatly combed when brushed!
      for (const sl of rig.shaggyLocks) {
        const sway = Math.sin(cow.bobPhase + sl.baseZ * 2.2) * 0.04;
        sl.mesh.rotation.z = sl.side * (sl.roughSplay * (1 - g * 0.78) + 0.05) + sway;
        sl.mesh.scale.set(1.08 - g * 0.16, 1.0, 1.04 - g * 0.08);
      }

      const visible = cow.state !== "departed" || cow.z > RULES.farmMinZ - 6;
      rig.root.visible = visible;
      rig.shadow.visible = visible;
      if (!visible) continue;

      const cowScale = cow.isCalf ? 0.64 : 1.0;
      rig.modelGroup.scale.setScalar(cowScale);

      const bounce = cow.happyTimer > 0 ? Math.abs(Math.sin(cow.happyTimer * 10)) * 0.22 : Math.abs(Math.sin(cow.bobPhase)) * 0.05;
      rig.root.position.set(cow.x, bounce, cow.z);
      rig.root.rotation.y = cow.yaw;
      rig.shadow.position.set(cow.x, 0.03, cow.z);
      const shadowRadius = (cow.isCalf ? 0.95 : 1.45) * (1 - bounce * 0.2);
      rig.shadow.scale.set(shadowRadius * 2, 1, shadowRadius * 2.5);
      rig.shadow.rotation.y = cow.yaw;

      // Natural diagonal leg stride, expressive head nod/horn-tilt, happy ear wiggle & tail swish.
      const stride = Math.sin(cow.bobPhase) * 0.34;
      rig.legFL.rotation.x = stride;
      rig.legBR.rotation.x = stride;
      rig.legFR.rotation.x = -stride;
      rig.legBL.rotation.x = -stride;
      rig.headGroup.rotation.x =
        cow.happyTimer > 0
          ? Math.sin(cow.happyTimer * 9) * 0.24
          : Math.sin(s.elapsed * 1.6 + i) * 0.07;
      rig.headGroup.rotation.z =
        cow.happyTimer > 0
          ? Math.sin(cow.happyTimer * 12) * 0.14
          : Math.sin(s.elapsed * 1.1 + i * 2) * 0.03;
      const earWiggle = cow.happyTimer > 0 ? Math.sin(cow.happyTimer * 22) * 0.32 : Math.sin(s.elapsed * 2.5 + i) * 0.05;
      rig.earL.rotation.z = 0.22 + earWiggle;
      rig.earR.rotation.z = -0.22 - earWiggle;
      rig.tailGroup.rotation.z = Math.sin(s.elapsed * (cow.happyTimer > 0 ? 11 : 3.8) + i * 1.7) * (cow.happyTimer > 0 ? 0.42 : 0.26);

      // Gentle warm golden sheen motes drifting upward after brushing.
      const sparkle = cow.brushSparkleTimer > 0;
      for (let m = 0; m < rig.sheenMotes.length; m++) {
        const mote = rig.sheenMotes[m]!;
        mote.visible = sparkle;
        if (sparkle) {
          const p = 1 - cow.brushSparkleTimer / 1.4;
          const ang = s.elapsed * 2.4 + (m / rig.sheenMotes.length) * Math.PI * 2;
          const rad = (0.72 + p * 0.35) * cowScale;
          mote.position.set(
            Math.cos(ang) * rad,
            (0.95 + p * 1.05 + (m % 2) * 0.2) * cowScale,
            Math.sin(ang) * rad,
          );
          const ms = (1 - p * 0.65) * 0.9;
          mote.scale.setScalar(ms);
        }
      }

      // Billboard nameplate + hunger bar level to camera (cancelling cow yaw).
      rig.barGroup.position.y = (cow.isCalf ? 1.85 : 2.32);
      rig.barGroup.quaternion.copy(rig.root.quaternion).invert().multiply(this.camera.quaternion);
      const pct = Math.max(0.03, cow.hunger / 100);
      rig.barFill.scale.x = pct;
      rig.barFill.position.x = -(1 - pct) * 0.85;
      rig.barFillMat.color.setHex(cow.hunger < 28 ? 0xd94b3d : cow.hunger < 55 ? 0xe5a43a : 0x4db862);
      rig.chaseBadge.visible = cow.state === "chasing";
      if (rig.chaseBadge.visible) rig.chaseBadge.rotation.y = s.elapsed * 3.5;

      const dist = Math.hypot(cow.x - s.player.x, cow.z - s.player.z);
      const barScale = clamp(0.82 + dist * 0.03, 0.82, 1.65);
      rig.barGroup.scale.setScalar(barScale);

      const friendRounded = Math.round(cow.friendship);
      const tierTag = g >= RULES.crownGlossThreshold ? "★" : g >= RULES.shadesGlossThreshold ? "🕶" : "";
      const badgeKey = `${cow.name}|${cow.generation}|${friendRounded}|${cow.value}|${tierTag}`;
      if (badgeKey !== rig.lastBadgeKey) {
        rig.lastBadgeKey = badgeKey;
        const genLabel = cow.isCalf ? `Gen ${cow.generation} Calf` : `Gen ${cow.generation}`;
        const glamLabel =
          g >= RULES.crownGlossThreshold
            ? " · CROWN"
            : g >= RULES.shadesGlossThreshold
              ? " · SHADES"
              : "";
        drawBadgeCanvas(
          rig.badgeCanvas,
          `${cow.name} · ${genLabel}${glamLabel}`,
          `Friend ${friendRounded}%  ·  $${cow.value}`,
          g >= RULES.crownGlossThreshold ? "rgba(38, 26, 16, 0.9)" : "rgba(19, 31, 36, 0.84)",
          g >= RULES.crownGlossThreshold ? "#ffe066" : "rgba(246, 217, 138, 0.85)",
          "#f8f5ec",
          g >= RULES.crownGlossThreshold ? "#ffe47a" : "#f5d47a",
        );
        rig.badgeTex.needsUpdate = true;
      }
    }

    // Sync food items (glossy wet kelp vs matte straw/grass).
    for (let i = 0; i < this.foodPool.length; i++) {
      const slot = this.foodPool[i]!;
      const item = s.foods[i];
      if (!item) {
        slot.group.visible = false;
        continue;
      }
      const def = FOODS[item.kind];
      slot.group.visible = true;
      slot.group.position.set(item.x, Math.sin(s.elapsed * 2.6 + item.id) * 0.04, item.z);
      slot.baseMat.color.setHex(def.color);
      slot.topMat.color.setHex(def.accentColor);
      slot.baseMat.clearcoat = def.washRisk ? 0.92 : 0.12;
      slot.baseMat.roughness = def.washRisk ? 0.2 : 0.8;
      slot.topMat.clearcoat = def.washRisk ? 0.95 : 0.18;
      slot.topMat.roughness = def.washRisk ? 0.18 : 0.72;
      slot.base.scale.set(def.radius * 2.1, def.washRisk ? 0.45 : 0.75, def.radius * 2.1);
      slot.top.scale.set(def.radius * 1.5, def.washRisk ? 0.52 : 0.72, def.radius * 1.5);
      slot.ring.visible = item.targetedByGullId !== null;
      if (slot.ring.visible) {
        const pulse = 1 + Math.sin(s.elapsed * 5) * 0.1;
        slot.ring.scale.set(pulse, pulse, 1);
      }
    }

    // Sync seagulls with natural banking & wing flaps.
    for (let i = 0; i < s.seagulls.length; i++) {
      const g = s.seagulls[i]!;
      const rig = this.gullRigs[i]!;
      rig.root.position.set(g.x, g.y, g.z);
      rig.root.rotation.y = g.yaw;
      rig.root.rotation.z = g.state === "swoop" ? 0.22 : Math.sin(s.elapsed * 1.8 + i) * 0.12;
      const flap = Math.sin(g.wingPhase) * (g.state === "swoop" ? 0.28 : 0.52);
      rig.leftWing.rotation.z = flap;
      rig.rightWing.rotation.z = -flap;
      rig.shadow.position.set(g.x, 0.035, g.z);
      const shadowScale = clamp(1.3 - g.y * 0.06, 0.42, 1.2);
      rig.shadow.scale.set(shadowScale * 1.4, 1, shadowScale * 1.4);
      rig.carried.visible = g.carriedFood !== null;
      if (g.carriedFood !== null) rig.carriedMat.color.setHex(FOODS[g.carriedFood].color);
    }

    // Sync rival farmers (calm, non-flashing telegraph cones & soft warm smoke blasts).
    for (let i = 0; i < s.rivals.length; i++) {
      const rival = s.rivals[i]!;
      const rig = this.rivalRigs[i]!;
      const visible = rival.state !== "hidden";
      rig.root.visible = visible;
      rig.shadow.visible = visible;
      if (!visible) {
        rig.coneGroup.visible = false;
        rig.blastGroup.visible = false;
        rig.aimSprite.visible = false;
        continue;
      }

      const bob = Math.abs(Math.sin(rival.bobPhase)) * 0.06;
      rig.root.position.set(rival.x, bob, rival.z);
      rig.root.rotation.y = rival.state === "aim" ? rival.aimYaw : rival.yaw;
      rig.shadow.position.set(rival.x, 0.03, rival.z);
      const walk = rival.state === "aim" ? 0 : Math.sin(rival.bobPhase) * 0.4;
      rig.legL.rotation.x = walk;
      rig.legR.rotation.x = -walk;

      rig.carryMesh.visible = rival.carrying !== null;
      if (rival.carrying !== null) rig.carryMat.color.setHex(FOODS[rival.carrying].color);

      const aiming = rival.state === "aim";
      rig.warnBadge.visible = aiming;
      rig.coneGroup.visible = aiming;
      rig.aimSprite.visible = aiming;
      if (aiming) {
        rig.coneGroup.position.set(rival.x, 0.1, rival.z);
        rig.coneGroup.rotation.y = rival.aimYaw;
        // Smooth, non-strobing amber -> crimson ground cone.
        rig.coneMat.color.setHex(rival.aimLocked ? 0xd94136 : 0xe08a2e);
        rig.coneMat.opacity = rival.aimLocked ? 0.54 : 0.36 + Math.sin(s.elapsed * 4) * 0.05;
        rig.aimSprite.position.set(rival.x, 3.15, rival.z);
      }

      rig.blastGroup.visible = rival.blastFlashTimer > 0;
      if (rig.blastGroup.visible) {
        rig.blastGroup.position.set(rival.x, 1.02, rival.z);
        rig.blastGroup.rotation.y = rival.blastYaw;
        const t = 1 - rival.blastFlashTimer / 0.28;
        const sc = 0.65 + t * 0.75;
        rig.blastGroup.scale.setScalar(sc);
      }
    }
  }

  setCinematicCamera(
    cam: {
      x: number;
      y: number;
      z: number;
      lookX: number;
      lookY: number;
      lookZ: number;
      fov?: number;
      hideHands?: boolean;
    } | null,
  ): void {
    this.cinematicCam = cam
      ? {
          ...cam,
          fov: cam.fov ?? 54,
          hideHands: cam.hideHands ?? true,
        }
      : null;
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** Ramps draw distance and fog from the adaptive governor. Hands stay full detail. */
  applyAdaptive(view: AdaptiveView, pixelRatio: number): void {
    if (Math.abs(this.renderer.getPixelRatio() - pixelRatio) > 0.01) this.renderer.setPixelRatio(pixelRatio);
    this.renderer.shadowMap.enabled = view.shadowScale >= 0.75;
    const far = this.qualityCfg.far * view.farScale * Math.max(0.55, view.lodBias);
    if (Math.abs(this.camera.far - far) > 0.4) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = this.qualityCfg.fog * view.fogScale;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    for (const rig of this.cowRigs) {
      rig.coatTexture?.dispose();
      rig.coatTexture = null;
    }
    for (const item of this.owned) item.dispose();
    this.owned.length = 0;
    this.scene.environment = null;
    this.scene.clear();
  }

  private track<T extends { dispose(): void }>(res: T): T {
    this.owned.push(res);
    return res;
  }

  private buildEnvironmentProps(
    layout: BeachLayout,
    barnTex: THREE.CanvasTexture,
    hayTex: THREE.CanvasTexture,
  ): void {
    const woodMat = this.track(new THREE.MeshStandardMaterial({ color: 0x7d5d3b, roughness: 0.86 }));
    const whiteTrimMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.7 }));
    const roofMat = this.track(new THREE.MeshStandardMaterial({ color: 0x3a434c, roughness: 0.78, metalness: 0.12 }));
    const rockMat = this.track(new THREE.MeshStandardMaterial({ color: 0x787670, roughness: 0.92 }));
    const grassTuftMat = this.track(new THREE.MeshStandardMaterial({ color: 0x5c8b40, roughness: 0.85 }));
    const driftMat = this.track(new THREE.MeshStandardMaterial({ color: 0x9b866d, roughness: 0.9 }));
    const hayMat = this.track(new THREE.MeshStandardMaterial({ map: hayTex, roughness: 0.94 }));
    const barnMat = this.track(new THREE.MeshStandardMaterial({ map: barnTex, roughness: 0.8 }));

    for (const p of layout.props) {
      if (p.kind === "truck" || p.kind === "gatePost" || p.kind === "fairSign") continue;
      if (p.kind === "farmBarn") {
        const g = new THREE.Group();
        const body = new THREE.Mesh(this.track(new THREE.BoxGeometry(p.width, p.height, p.depth)), barnMat);
        body.position.y = p.height * 0.5;
        body.castShadow = true;
        body.receiveShadow = true;
        // Gabled roof prism.
        const roofGeo = this.track(new THREE.ConeGeometry(Math.max(p.width, p.depth) * 0.76, 2.8, 4));
        roofGeo.rotateY(Math.PI * 0.25);
        const roof = new THREE.Mesh(roofGeo, roofMat);
        roof.position.y = p.height + 1.35;
        roof.castShadow = true;
        // Crisp white barn door frame + X-bracing.
        const doorFrame = new THREE.Mesh(this.track(new THREE.BoxGeometry(3.2, 3.0, 0.2)), whiteTrimMat);
        doorFrame.position.set(0, 1.5, p.depth * 0.5 + 0.06);
        const doorInner = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.7, 2.6, 0.24)), barnMat);
        doorInner.position.set(0, 1.5, p.depth * 0.5 + 0.09);
        const loftWin = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.3, 1.1, 0.2)), whiteTrimMat);
        loftWin.position.set(0, p.height - 0.95, p.depth * 0.5 + 0.06);
        const cupola = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.2, 0.9, 1.2)), whiteTrimMat);
        cupola.position.y = p.height + 2.65;
        g.add(body, roof, doorFrame, doorInner, loftWin, cupola);
        g.position.set(p.x, 0, p.z);
        this.scene.add(g);
      } else if (p.kind === "farmFence" || p.kind === "duneFence") {
        const g = new THREE.Group();
        const postGeo = this.track(new THREE.BoxGeometry(0.22, p.height + 0.2, 0.22));
        const len = Math.max(p.width, p.depth);
        const posts = Math.max(2, Math.round(len / 2.8));
        const alongX = p.width >= p.depth;
        for (let i = 0; i <= posts; i++) {
          const offset = -len * 0.5 + (i / posts) * len;
          const post = new THREE.Mesh(postGeo, woodMat);
          post.position.set(alongX ? offset : 0, (p.height + 0.2) * 0.5, alongX ? 0 : offset);
          post.castShadow = true;
          g.add(post);
        }
        const railGeo = this.track(
          new THREE.BoxGeometry(alongX ? len : 0.14, 0.14, alongX ? 0.14 : len),
        );
        for (const ry of [p.height * 0.42, p.height * 0.82]) {
          const rail = new THREE.Mesh(railGeo, woodMat);
          rail.position.y = ry;
          rail.castShadow = true;
          g.add(rail);
        }
        g.position.set(p.x, 0, p.z);
        this.scene.add(g);
      } else if (p.kind === "duneBale") {
        const bale = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(p.height * 0.65, p.height * 0.65, p.width, 14)),
          hayMat,
        );
        bale.rotation.z = Math.PI * 0.5;
        bale.position.set(p.x, p.height * 0.62, p.z);
        bale.castShadow = true;
        bale.receiveShadow = true;
        this.scene.add(bale);
      } else if (p.kind === "pathRock") {
        const rock = new THREE.Mesh(this.track(new THREE.DodecahedronGeometry(p.width * 0.52, 1)), rockMat);
        rock.scale.set(1.0, p.height / Math.max(0.5, p.width), p.depth / Math.max(0.5, p.width));
        rock.position.set(p.x, p.height * 0.42, p.z);
        rock.castShadow = true;
        rock.receiveShadow = true;
        this.scene.add(rock);
      } else if (p.kind === "driftwood") {
        const log = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(p.height * 0.42, p.height * 0.55, p.width, 10)),
          driftMat,
        );
        log.rotation.z = Math.PI * 0.5;
        log.rotation.y = 0.22;
        log.position.set(p.x, p.height * 0.42, p.z);
        log.castShadow = true;
        this.scene.add(log);
      }
    }

    // Add coastal marram grass tufts along the dune ridge for natural depth.
    const bladeGeo = this.track(new THREE.ConeGeometry(0.16, 0.85, 5));
    for (let gx = -RULES.beachHalfX + 2; gx <= RULES.beachHalfX - 2; gx += this.qualityCfg.tuftStep) {
      if (Math.abs(gx) < 4) continue;
      const g = new THREE.Group();
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(bladeGeo, grassTuftMat);
        const ang = (b / 4) * Math.PI * 2;
        blade.position.set(Math.cos(ang) * 0.22, 0.4, Math.sin(ang) * 0.22);
        blade.rotation.z = Math.cos(ang) * 0.22;
        blade.rotation.x = Math.sin(ang) * 0.22;
        g.add(blade);
      }
      g.position.set(gx, 0, RULES.duneMinZ + 1.2 + ((Math.abs(gx) * 7) % 2.4));
      this.scene.add(g);
    }
  }

  private buildFairArchSign(): THREE.Mesh {
    const group = new THREE.Group();
    const timberMat = this.track(new THREE.MeshStandardMaterial({ color: 0x6e4c2e, roughness: 0.84 }));
    const postGeo = this.track(new THREE.CylinderGeometry(0.16, 0.2, 3.8, 10));
    const leftPost = new THREE.Mesh(postGeo, timberMat);
    leftPost.position.set(-2.9, 1.9, 0);
    leftPost.castShadow = true;
    const rightPost = new THREE.Mesh(postGeo, timberMat);
    rightPost.position.set(2.9, 1.9, 0);
    rightPost.castShadow = true;
    const beam = new THREE.Mesh(this.track(new THREE.BoxGeometry(6.4, 0.24, 0.28)), timberMat);
    beam.position.set(0, 3.65, 0);
    beam.castShadow = true;

    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 160;
    drawBadgeCanvas(
      canvas,
      "SEASIDE FAIR",
      "Highland Runway & Golden Bell",
      "#1c2d2a",
      "#e8c266",
      "#fff7e2",
      "#f2cf72",
    );
    const tex = this.track(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(5.1, 1.45, 0.14)),
      this.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.06 })),
    );
    board.position.set(0, 2.95, 0);
    board.castShadow = true;

    // Festive Seaside Fair pennant bunting strung beneath the timber arch!
    const flagGeo = this.track(new THREE.ConeGeometry(0.18, 0.34, 3));
    flagGeo.rotateX(Math.PI);
    const flagPalette = [0xf56960, 0xf7cf4a, 0x3ec6b8, 0xff94c2, 0x5aa9e6];
    const flagMats = flagPalette.map((c) => this.track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.52 })));
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const fx = -2.4 + t * 4.8;
      const sag = Math.sin(t * Math.PI) * 0.26;
      const flag = new THREE.Mesh(flagGeo, flagMats[i % flagMats.length]!);
      flag.position.set(fx, 2.18 - sag, 0.08);
      group.add(flag);
      this.buntingFlags.push(flag);
    }

    // Left-field touch: glinting spinning disco sun-catcher ball hanging under the Seaside Fair arch!
    const cord = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6)),
      this.track(new THREE.MeshStandardMaterial({ color: 0xe8d59b, metalness: 0.8, roughness: 0.3 })),
    );
    cord.position.set(0, 2.02, 0.22);
    const mirrorBall = new THREE.Mesh(
      this.track(new THREE.IcosahedronGeometry(0.24, 1)),
      this.track(
        new THREE.MeshPhysicalMaterial({
          color: 0xfff5d8,
          metalness: 0.96,
          roughness: 0.08,
          clearcoat: 1.0,
          flatShading: true,
          envMapIntensity: 1.8,
        }),
      ),
    );
    mirrorBall.position.set(0, 1.72, 0.22);
    group.add(leftPost, rightPost, beam, board, cord, mirrorBall);
    group.position.set(0, 0, RULES.duneMinZ + 0.2);
    this.scene.add(group);
    return mirrorBall;
  }

  private buildBeachShowProps(): void {
    // Giant retro coral-and-cream striped seaside umbrella on the east dune!
    const umbGroup = new THREE.Group();
    const poleMat = this.track(new THREE.MeshStandardMaterial({ color: 0xe8dec6, roughness: 0.45, metalness: 0.2 }));
    const pole = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 8)), poleMat);
    pole.position.y = 1.6;
    pole.castShadow = true;
    const coralMat = this.track(new THREE.MeshStandardMaterial({ color: 0xef5b5b, roughness: 0.55, side: THREE.DoubleSide }));
    const creamMat = this.track(new THREE.MeshStandardMaterial({ color: 0xfff4d6, roughness: 0.55, side: THREE.DoubleSide }));
    const wedgeGeo = this.track(new THREE.ConeGeometry(2.15, 0.72, 10, 1, true, 0, (Math.PI * 2) / 10));
    for (let i = 0; i < 10; i++) {
      const wedge = new THREE.Mesh(wedgeGeo, i % 2 === 0 ? coralMat : creamMat);
      wedge.position.y = 3.05;
      wedge.rotation.y = (i / 10) * Math.PI * 2;
      wedge.castShadow = true;
      umbGroup.add(wedge);
    }
    umbGroup.add(pole);
    umbGroup.position.set(12.2, 0, -6.2);
    umbGroup.rotation.z = 0.14;
    this.scene.add(umbGroup);

    // Glossy retro turquoise-and-gold surfboard planted upright in the west dune sand!
    const surfGroup = new THREE.Group();
    const boardMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x22b8cf,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.5,
      }),
    );
    const stripeMat = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0xffd43b, roughness: 0.16, clearcoat: 0.95 }),
    );
    const board = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.42, 1.55, 8, 14)), boardMat);
    board.scale.set(1.0, 1.0, 0.2);
    board.position.y = 1.15;
    board.castShadow = true;
    const stripe = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.18, 2.15, 0.2)), stripeMat);
    stripe.position.y = 1.15;
    surfGroup.add(board, stripe);
    surfGroup.position.set(-12.6, 0, -5.8);
    surfGroup.rotation.set(0.1, 0.42, -0.14);
    this.scene.add(surfGroup);
  }

  private buildExitGateArch(): THREE.Group {
    const group = new THREE.Group();
    const timberMat = this.track(new THREE.MeshStandardMaterial({ color: 0x735232, roughness: 0.82 }));
    const postGeo = this.track(new THREE.CylinderGeometry(0.18, 0.22, 3.4, 10));
    const lp = new THREE.Mesh(postGeo, timberMat);
    lp.position.set(-RULES.gateHalfWidth, 1.7, 0);
    const rp = new THREE.Mesh(postGeo, timberMat);
    rp.position.set(RULES.gateHalfWidth, 1.7, 0);
    const header = new THREE.Mesh(this.track(new THREE.BoxGeometry(RULES.gateHalfWidth * 2 + 0.6, 0.26, 0.3)), timberMat);
    header.position.set(0, 3.3, 0);

    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    drawBadgeCanvas(canvas, "GATE OPEN", "Lead Cows to the Farm Truck", "#20332b", "#f0cb6c", "#fff8e4", "#f5d47a");
    const tex = this.track(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(RULES.gateHalfWidth * 1.9, 1.0, 0.14)),
      this.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 })),
    );
    sign.position.set(0, 2.65, 0);

    // Warm brass lanterns on both gate posts (calm gentle glow, never harsh strobing).
    const lanternGeo = this.track(new THREE.SphereGeometry(0.24, 12, 10));
    for (const sx of [-RULES.gateHalfWidth, RULES.gateHalfWidth]) {
      const mat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0xffe49e,
          emissive: 0xffb83c,
          emissiveIntensity: 0.65,
          roughness: 0.25,
        }),
      );
      this.gateLanternMats.push(mat);
      const orb = new THREE.Mesh(lanternGeo, mat);
      orb.position.set(sx, 3.55, 0);
      group.add(orb);
    }

    group.add(lp, rp, header, sign);
    group.position.set(RULES.gateX, 0, RULES.gateZ);
    group.visible = false;
    return group;
  }

  private buildFarmTruck(): THREE.Group {
    const g = new THREE.Group();
    const paintMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x26547c,
        roughness: 0.22,
        metalness: 0.25,
        clearcoat: 0.95,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.4,
      }),
    );
    const creamMat = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0xf4ebd6, roughness: 0.26, clearcoat: 0.85, clearcoatRoughness: 0.12 }),
    );
    const glassMat = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0x8cc0d8, roughness: 0.08, metalness: 0.15, clearcoat: 1.0, envMapIntensity: 1.6 }),
    );
    const tireMat = this.track(new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.88 }));
    const chromeMat = this.track(new THREE.MeshStandardMaterial({ color: 0xe6eaee, roughness: 0.18, metalness: 0.92 }));
    const railMat = this.track(new THREE.MeshStandardMaterial({ color: 0x8c6239, roughness: 0.82 }));

    const chassis = new THREE.Mesh(this.track(new THREE.BoxGeometry(3.2, 0.9, 5.4)), paintMat);
    chassis.position.set(0, 0.95, 0);
    chassis.castShadow = true;
    const hood = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.8, 0.55, 1.5)), creamMat);
    hood.position.set(0, 1.45, 1.85);
    const cab = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.9, 1.15, 1.9)), paintMat);
    cab.position.set(0, 1.95, 0.45);
    cab.castShadow = true;
    const windshield = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.5, 0.72, 0.12)), glassMat);
    windshield.position.set(0, 2.02, 1.42);
    const bumper = new THREE.Mesh(this.track(new THREE.BoxGeometry(3.3, 0.24, 0.24)), chromeMat);
    bumper.position.set(0, 0.62, 2.75);

    // Wooden cattle slats on the rear bed.
    const slatGeo = this.track(new THREE.BoxGeometry(0.12, 0.18, 2.9));
    for (const sx of [-1.48, 1.48]) {
      for (const sy of [1.62, 2.02]) {
        const slat = new THREE.Mesh(slatGeo, railMat);
        slat.position.set(sx, sy, -1.25);
        g.add(slat);
      }
    }

    // Four wheels with chrome hubcaps.
    const tireGeo = this.track(new THREE.CylinderGeometry(0.54, 0.54, 0.38, 16));
    tireGeo.rotateZ(Math.PI * 0.5);
    const hubGeo = this.track(new THREE.CylinderGeometry(0.24, 0.24, 0.42, 12));
    hubGeo.rotateZ(Math.PI * 0.5);
    for (const [wx, wz] of [
      [-1.58, 1.55],
      [1.58, 1.55],
      [-1.58, -1.6],
      [1.58, -1.6],
    ] as const) {
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.position.set(wx, 0.54, wz);
      const hub = new THREE.Mesh(hubGeo, chromeMat);
      hub.position.set(wx, 0.54, wz);
      g.add(tire, hub);
    }

    g.add(chassis, hood, cab, windshield, bumper);
    return g;
  }

  private buildGoldenBell(): THREE.Group {
    const g = new THREE.Group();
    const woodMat = this.track(new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.78 }));
    const goldMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf7c948,
        metalness: 0.96,
        roughness: 0.15,
        clearcoat: 0.85,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.65,
      }),
    );

    const postL = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.16, 2.2, 0.16)), woodMat);
    postL.position.set(-0.9, 1.1, 0);
    const postR = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.16, 2.2, 0.16)), woodMat);
    postR.position.set(0.9, 1.1, 0);
    const bar = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.1, 0.16, 0.16)), woodMat);
    bar.position.set(0, 2.15, 0);

    // Sculpted lathe brass bell.
    const profile = [
      new THREE.Vector2(0.02, 0.58),
      new THREE.Vector2(0.22, 0.52),
      new THREE.Vector2(0.32, 0.28),
      new THREE.Vector2(0.46, 0.04),
      new THREE.Vector2(0.54, -0.06),
    ];
    const bellGeo = this.track(new THREE.LatheGeometry(profile, 24));
    const bell = new THREE.Mesh(bellGeo, goldMat);
    bell.position.set(0, 1.38, 0);
    bell.castShadow = true;
    const clapper = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.13, 12, 10)), goldMat);
    clapper.position.set(0, 1.28, 0);

    g.add(postL, postR, bar, bell, clapper);
    return g;
  }

  private buildFirstPersonHands(): THREE.Group {
    const skinMat = this.track(new THREE.MeshStandardMaterial({ color: 0xe8be96, roughness: 0.72 }));
    const sleeveMat = this.track(new THREE.MeshStandardMaterial({ color: 0x3b6388, roughness: 0.85 }));
    const bristleMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf4e3b8, roughness: 0.88 }));
    const strapMat = this.track(new THREE.MeshStandardMaterial({ color: 0x6b4122, roughness: 0.6 }));

    // Left forearm (carries food).
    const armL = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.065, 0.08, 0.42, 10)), sleeveMat);
    armL.rotation.x = Math.PI * 0.48;
    armL.position.set(-0.34, -0.32, -0.45);
    const handL = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.085, 12, 10)), skinMat);
    handL.position.set(-0.31, -0.27, -0.66);
    this.handsGroup.add(armL, handL);

    const carryGeo = this.track(new THREE.DodecahedronGeometry(0.15, 1));
    for (let i = 0; i < RULES.playerCarryLimit; i++) {
      const mat = this.track(
        new THREE.MeshPhysicalMaterial({ color: 0x2a8f5c, roughness: 0.35, clearcoat: 0.65, clearcoatRoughness: 0.18 }),
      );
      const mesh = new THREE.Mesh(carryGeo, mat);
      mesh.position.set(-0.27 + i * 0.16, -0.17, -0.78);
      mesh.scale.set(1.15, 0.72, 1.0);
      mesh.visible = false;
      this.handsGroup.add(mesh);
      this.handCarryMeshes.push(mesh);
      this.handCarryMats.push(mat);
    }

    // Right hand + curved oval honey-oak natural-bristle cow grooming brush (unmistakably a brush!).
    const brushGroup = new THREE.Group();
    const oakMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xb5763a,
        roughness: 0.22,
        clearcoat: 0.92,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.35,
      }),
    );
    const armR = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.062, 0.078, 0.4, 10)), sleeveMat);
    armR.rotation.x = Math.PI * 0.48;
    armR.position.set(0.04, -0.06, 0.14);
    const handR = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.082, 12, 10)), skinMat);
    handR.position.set(0, -0.01, -0.06);
    const brushBack = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.095, 0.095, 0.042, 16)), oakMat);
    brushBack.scale.set(0.88, 1.0, 1.38);
    brushBack.position.set(-0.02, 0.025, -0.17);
    const brushStrap = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.075, 0.012, 8, 16, Math.PI)), strapMat);
    brushStrap.position.set(-0.02, 0.042, -0.17);
    const brushBristles = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.088, 0.092, 0.055, 16)), bristleMat);
    brushBristles.scale.set(0.86, 1.0, 1.34);
    brushBristles.position.set(-0.02, -0.022, -0.17);
    brushGroup.add(armR, handR, brushBack, brushStrap, brushBristles);
    brushGroup.position.set(0.34, -0.27, -0.56);
    this.handsGroup.add(brushGroup);
    return brushGroup;
  }

  private buildCowRig(slotIndex: number): CowRig {
    const root = new THREE.Group();
    const modelGroup = new THREE.Group();
    root.add(modelGroup);

    const coatMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.84,
        metalness: 0.02,
        clearcoat: 0.12,
        clearcoatRoughness: 0.38,
        envMapIntensity: 0.75,
      }),
    );
    const fringeMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf7efe4,
        roughness: 0.82,
        metalness: 0.02,
        clearcoat: 0.14,
        clearcoatRoughness: 0.36,
        envMapIntensity: 0.8,
      }),
    );
    const snoutMat = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0x3b2c26, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.18 }),
    );
    const hornMat = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0xeadbc0, roughness: 0.32, clearcoat: 0.42, clearcoatRoughness: 0.24 }),
    );
    const hornTipMat = this.track(new THREE.MeshStandardMaterial({ color: 0x2c2420, roughness: 0.35 }));
    const hoofMat = this.track(new THREE.MeshStandardMaterial({ color: 0x28221e, roughness: 0.58 }));
    const eyeMat = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0x141212, roughness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.04 }),
    );
    const bellMat = this.track(new THREE.MeshStandardMaterial({ color: 0xe8b941, metalness: 0.88, roughness: 0.24 }));
    const collarMat = this.track(new THREE.MeshStandardMaterial({ color: 0x7c3424, roughness: 0.75 }));

    // Stocky, broad Highland capsule torso — zero UV seam so brushed clearcoat glides across the coat!
    const torso = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.64, 1.32, 12, 24)), coatMat);
    torso.rotation.x = Math.PI * 0.5;
    torso.scale.set(1.06, 1.02, 1.08);
    torso.position.set(0, 1.04, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;

    // Layered Highland shoulder/chest ruff & haunch shaggy mantle (clean readable silhouette).
    const chestRuff = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.56, 14, 10)), coatMat);
    chestRuff.scale.set(1.05, 1.12, 0.82);
    chestRuff.position.set(0, 0.96, 0.74);
    chestRuff.castShadow = true;

    const shaggyLocks: ShaggyLock[] = [];
    const flankLockGeo = this.track(new THREE.ConeGeometry(0.24, 0.72, 7));
    // Invert cone so base sits smoothly on the upper flank and tapered shaggy tip hangs downward!
    flankLockGeo.rotateX(Math.PI);
    const flankZPositions = [-0.72, -0.36, 0.0, 0.36, 0.68];
    for (const side of [-1, 1] as const) {
      for (let k = 0; k < flankZPositions.length; k++) {
        const z = flankZPositions[k]!;
        const mesh = new THREE.Mesh(flankLockGeo, coatMat);
        mesh.position.set(side * 0.6, 0.82 - (k % 2) * 0.05, z);
        mesh.scale.set(0.76, 0.95 + (k % 2) * 0.14, 1.15);
        mesh.castShadow = true;
        modelGroup.add(mesh);
        shaggyLocks.push({
          mesh,
          side,
          baseZ: z,
          roughSplay: 0.16 + (k % 3) * 0.05,
        });
      }
    }

    // Leather neck collar, brass farm bell & jaunty Scottish tartan pedigree bandana (visible on Gen 2+ calves!).
    const collar = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.45, 0.055, 8, 16)), collarMat);
    collar.position.set(0, 1.2, 0.88);
    collar.rotation.x = 0.42;
    const cowBell = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.11, 0.2, 8)), bellMat);
    cowBell.position.set(0, 0.78, 1.06);
    const tartanMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xc92a37, roughness: 0.52, metalness: 0.05 }),
    );
    const tartanBandana = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.28, 0.42, 4)), tartanMat);
    tartanBandana.rotation.x = Math.PI + 0.22;
    tartanBandana.rotation.y = Math.PI * 0.25;
    tartanBandana.scale.set(1.25, 1.0, 0.35);
    tartanBandana.position.set(0, 0.86, 1.12);
    tartanBandana.visible = false;

    // Articulated Highland head: broad shaggy skull, glossy eyes, fluffy ears, curved Highland horns & eye-covering fringe!
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.3, 0.88);

    const neck = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.36, 0.48, 0.54, 12)), coatMat);
    neck.rotation.x = 0.55;
    neck.position.set(0, 0.02, 0.14);
    neck.castShadow = true;

    const head = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.41, 14, 12)), coatMat);
    head.scale.set(1.02, 0.96, 1.14);
    head.position.set(0, 0.12, 0.46);
    head.castShadow = true;

    // Warm velvety Highland muzzle + nostrils.
    const muzzle = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.27, 12, 10)), snoutMat);
    muzzle.scale.set(1.12, 0.76, 0.86);
    muzzle.position.set(0, -0.02, 0.84);

    // Fluffy low-set Highland ears peeking beneath the sweeping horns.
    const earGeo = this.track(new THREE.SphereGeometry(0.17, 10, 8));
    const earL = new THREE.Mesh(earGeo, coatMat);
    earL.scale.set(1.55, 0.56, 0.82);
    earL.position.set(-0.46, 0.16, 0.34);
    earL.rotation.z = 0.22;
    const earR = new THREE.Mesh(earGeo, coatMat);
    earR.scale.set(1.55, 0.56, 0.82);
    earR.position.set(0.46, 0.16, 0.34);
    earR.rotation.z = -0.22;

    // Warm glossy dark eyes (partially veiled by the shaggy fringe until brushed!).
    const eyeGeo = this.track(new THREE.SphereGeometry(0.062, 10, 8));
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.24, 0.16, 0.76);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.24, 0.16, 0.76);

    // Iconic wide sweeping curved Highland horns (adults)!
    const adultHornsGroup = new THREE.Group();
    adultHornsGroup.position.set(0, 0.36, 0.34);
    for (const side of [-1, 1] as const) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.22, 0.0, 0.0),
        new THREE.Vector3(side * 0.54, -0.06, 0.1),
        new THREE.Vector3(side * 0.82, 0.08, 0.26),
        new THREE.Vector3(side * 0.96, 0.34, 0.42),
      ]);
      const hornTube = new THREE.Mesh(this.track(new THREE.TubeGeometry(curve, 14, 0.056, 8, false)), hornMat);
      hornTube.castShadow = true;
      const tip = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.054, 0.22, 8)), hornTipMat);
      tip.position.set(side * 1.0, 0.43, 0.47);
      tip.rotation.z = -side * 0.42;
      tip.rotation.x = 0.38;
      adultHornsGroup.add(hornTube, tip);
    }

    // Adorable small curved Highland horn buds for calves!
    const calfHornsGroup = new THREE.Group();
    calfHornsGroup.position.set(0, 0.35, 0.36);
    for (const side of [-1, 1] as const) {
      const budCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.2, 0.0, 0.0),
        new THREE.Vector3(side * 0.34, 0.02, 0.06),
        new THREE.Vector3(side * 0.42, 0.14, 0.13),
      ]);
      const bud = new THREE.Mesh(this.track(new THREE.TubeGeometry(budCurve, 8, 0.044, 7, false)), hornMat);
      const budTip = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.042, 0.1, 7)), hornTipMat);
      budTip.position.set(side * 0.44, 0.18, 0.15);
      budTip.rotation.z = -side * 0.5;
      calfHornsGroup.add(bud, budTip);
    }
    calfHornsGroup.visible = false;

    // Long shaggy Highland hair / forelock fringe hanging over the eyes — ready for brushing!
    const fringeGroup = new THREE.Group();
    fringeGroup.position.set(0, 0.38, 0.62);
    // Fluffy Highland crown tuft on top of the head.
    const crownTuft = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.28, 12, 10)), fringeMat);
    crownTuft.scale.set(1.25, 0.72, 1.05);
    crownTuft.position.set(0, 0.08, -0.06);
    fringeGroup.add(crownTuft);

    const fringeLocks: FringeLock[] = [];
    const lockGeo = this.track(new THREE.ConeGeometry(0.095, 0.44, 7));
    // Pivot at the top of the lock so rotation swings cleanly from the brow!
    lockGeo.rotateX(Math.PI);
    lockGeo.translate(0, -0.2, 0);
    const lockSpecs: readonly [number, number, number, number, number][] = [
      [-0.28, -0.02, 0.11, 0.2, 0.16],
      [-0.18, 0.01, 0.16, 0.12, 0.2],
      [-0.08, 0.02, 0.19, -0.08, 0.22],
      [0.0, 0.03, 0.2, 0.06, 0.24],
      [0.08, 0.02, 0.19, 0.1, 0.22],
      [0.18, 0.01, 0.16, -0.14, 0.2],
      [0.28, -0.02, 0.11, -0.22, 0.16],
    ];
    for (const [bx, by, bz, rtz, rtx] of lockSpecs) {
      const lockMesh = new THREE.Mesh(lockGeo, fringeMat);
      lockMesh.position.set(bx, by, bz);
      lockMesh.castShadow = true;
      fringeGroup.add(lockMesh);
      fringeLocks.push({
        mesh: lockMesh,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        side: Math.sign(bx),
        roughTiltZ: rtz,
        roughTiltX: rtx,
      });
    }

    // Retro teal-and-gold coastal aviator sunglasses! Pop on at >=60% gloss once the Highland bangs part!
    const shadesGroup = new THREE.Group();
    const frameMat = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0xf7c948, metalness: 0.94, roughness: 0.16, clearcoat: 0.9 }),
    );
    const lensMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0b7a8c,
        metalness: 0.42,
        roughness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.85,
      }),
    );
    const lensGeo = this.track(new THREE.CylinderGeometry(0.125, 0.11, 0.045, 14));
    lensGeo.rotateX(Math.PI * 0.5);
    const frameGeo = this.track(new THREE.TorusGeometry(0.126, 0.018, 8, 16));
    for (const sx of [-0.19, 0.19]) {
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.scale.set(1.12, 0.84, 1.0);
      lens.position.set(sx, 0.17, 0.82);
      const rim = new THREE.Mesh(frameGeo, frameMat);
      rim.scale.set(1.12, 0.84, 1.0);
      rim.position.set(sx, 0.17, 0.845);
      shadesGroup.add(lens, rim);
    }
    const bridge = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.18, 0.028, 0.03)), frameMat);
    bridge.position.set(0, 0.2, 0.845);
    shadesGroup.add(bridge);
    shadesGroup.visible = false;

    // Floating spinning Highland Show-Ring Crown (unlocked at >=88% peak photo-gloss)!
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.68, 0.48);
    const crownBand = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.22, 0.19, 0.12, 14, 1, true)), frameMat);
    crownGroup.add(crownBand);
    const spikeGeo = this.track(new THREE.ConeGeometry(0.052, 0.16, 6));
    const gemMat = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0xff4d7d, roughness: 0.1, metalness: 0.2, clearcoat: 1.0 }),
    );
    const gemGeo = this.track(new THREE.OctahedronGeometry(0.038, 0));
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(spikeGeo, frameMat);
      spike.position.set(Math.cos(ang) * 0.2, 0.12, Math.sin(ang) * 0.2);
      const gem = new THREE.Mesh(gemGeo, gemMat);
      gem.position.set(Math.cos(ang) * 0.21, 0.01, Math.sin(ang) * 0.21);
      crownGroup.add(spike, gem);
    }
    crownGroup.visible = false;

    headGroup.add(
      neck,
      head,
      muzzle,
      earL,
      earR,
      eyeL,
      eyeR,
      adultHornsGroup,
      calfHornsGroup,
      fringeGroup,
      shadesGroup,
      crownGroup,
    );

    // Articulated swishing shaggy Highland tail.
    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, 1.22, -1.24);
    const tailShaft = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.055, 0.04, 0.68, 8)), coatMat);
    tailShaft.position.set(0, -0.34, -0.05);
    const tailTuft = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.12, 0.34, 8)), fringeMat);
    tailTuft.rotation.x = Math.PI;
    tailTuft.position.set(0, -0.74, -0.06);
    tailGroup.add(tailShaft, tailTuft);

    // Four stocky articulated Highland legs with furry shaggy fetlock cuffs above dark hooves.
    const makeLeg = (lx: number, lz: number): THREE.Group => {
      const lg = new THREE.Group();
      lg.position.set(lx, 0.72, lz);
      const upper = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.17, 0.145, 0.54, 10)), coatMat);
      upper.position.y = -0.25;
      upper.castShadow = true;
      const fetlock = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.16, 0.24, 8)), coatMat);
      fetlock.rotation.x = Math.PI;
      fetlock.position.y = -0.48;
      const hoof = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.115, 0.13, 0.16, 10)), hoofMat);
      hoof.position.y = -0.63;
      lg.add(upper, fetlock, hoof);
      return lg;
    };
    const legFL = makeLeg(-0.38, 0.66);
    const legFR = makeLeg(0.38, 0.66);
    const legBL = makeLeg(-0.38, -0.66);
    const legBR = makeLeg(0.38, -0.66);

    modelGroup.add(torso, chestRuff, collar, cowBell, tartanBandana, headGroup, tailGroup, legFL, legFR, legBL, legBR);

    // Golden-turquoise runway aura ring beneath peak-gloss (>=88%) Show-Ring Champion cows!
    const runwayRingGeo = this.track(new THREE.RingGeometry(1.12, 1.38, 32));
    runwayRingGeo.rotateX(-Math.PI * 0.5);
    const runwayRingMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xffd966, transparent: true, opacity: 0.52, side: THREE.DoubleSide }),
    );
    const runwayRing = new THREE.Mesh(runwayRingGeo, runwayRingMat);
    runwayRing.position.y = 0.045;
    runwayRing.visible = false;
    root.add(runwayRing);

    // Celebratory multi-color golden/coral/mint glamour confetti motes rising when brushed!
    const sheenMotes: THREE.Mesh[] = [];
    const moteGeo = this.track(new THREE.OctahedronGeometry(0.13, 0));
    const motePalette = [0xffe066, 0xff85b3, 0x62f2e0, 0xfff3b0];
    const moteMats = motePalette.map((c) =>
      this.track(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.94 })),
    );
    for (let m = 0; m < 10; m++) {
      const mote = new THREE.Mesh(moteGeo, moteMats[m % moteMats.length]!);
      mote.visible = false;
      root.add(mote);
      sheenMotes.push(mote);
    }

    // Billboard nameplate + hunger bar above the cow.
    const barGroup = new THREE.Group();
    barGroup.position.set(0, 2.38, 0);
    const barBg = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(1.76, 0.22)),
      this.track(new THREE.MeshBasicMaterial({ color: 0x162228, transparent: true, opacity: 0.82 })),
    );
    const barFillMat = this.track(new THREE.MeshBasicMaterial({ color: 0x4db862 }));
    const barFill = new THREE.Mesh(this.track(new THREE.PlaneGeometry(1.68, 0.14)), barFillMat);
    barFill.position.z = 0.01;
    barGroup.add(barBg, barFill);

    const chaseBadge = new THREE.Mesh(
      this.track(new THREE.OctahedronGeometry(0.2, 0)),
      this.track(new THREE.MeshBasicMaterial({ color: 0xf4c752 })),
    );
    chaseBadge.position.set(0, 0.92, 0);
    chaseBadge.visible = false;
    barGroup.add(chaseBadge);

    const badgeCanvas = document.createElement("canvas");
    badgeCanvas.width = 440;
    badgeCanvas.height = 112;
    drawBadgeCanvas(badgeCanvas, `Cow ${slotIndex + 1}`, "Friend 0% · $0", "rgba(19,31,36,0.84)", "#f6d98a", "#fff");
    const badgeTex = this.track(new THREE.CanvasTexture(badgeCanvas));
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    const spriteMat = this.track(new THREE.SpriteMaterial({ map: badgeTex, transparent: true }));
    const nameSprite = new THREE.Sprite(spriteMat);
    nameSprite.position.set(0, 0.44, 0);
    nameSprite.scale.set(2.35, 0.6, 1);
    barGroup.add(nameSprite);

    root.add(barGroup);

    const shadow = createContactShadowMesh(this.shadowGeo, this.shadowMat, 0.9, 0.9);
    return {
      root,
      modelGroup,
      coatMat,
      fringeMat,
      coatTexture: null,
      assignedCowId: "",
      headGroup,
      earL,
      earR,
      adultHornsGroup,
      calfHornsGroup,
      fringeGroup,
      fringeLocks,
      shadesGroup,
      crownGroup,
      runwayRing,
      runwayRingMat,
      tartanBandana,
      shaggyLocks,
      tailGroup,
      legFL,
      legFR,
      legBL,
      legBR,
      shadow,
      sheenMotes,
      barGroup,
      barFill,
      barFillMat,
      chaseBadge,
      badgeCanvas,
      badgeTex,
      nameSprite,
      lastBadgeKey: "",
    };
  }

  private buildGullRig(): GullRig {
    const root = new THREE.Group();
    const whiteMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf8fafb, roughness: 0.55 }));
    const greyMat = this.track(new THREE.MeshStandardMaterial({ color: 0xbcc7cf, roughness: 0.62 }));
    const tipMat = this.track(new THREE.MeshStandardMaterial({ color: 0x262d33, roughness: 0.7 }));
    const beakMat = this.track(new THREE.MeshStandardMaterial({ color: 0xe8a82e, roughness: 0.45 }));

    const body = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.24, 12, 10)), whiteMat);
    body.scale.set(0.85, 0.72, 2.0);
    const head = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.15, 10, 8)), whiteMat);
    head.position.set(0, 0.08, 0.42);
    // Cheeky black bandit eye-mask so food-stealing seagulls read with instant left-field charm!
    const banditMask = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.32, 0.065, 0.14)), tipMat);
    banditMask.position.set(0, 0.1, 0.48);
    const beak = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.055, 0.24, 6)), beakMat);
    beak.rotation.x = Math.PI * 0.5;
    beak.position.set(0, 0.06, 0.62);

    const makeWing = (side: -1 | 1): THREE.Group => {
      const wg = new THREE.Group();
      const inner = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.75, 0.05, 0.34)), greyMat);
      inner.position.set(side * 0.38, 0.03, 0);
      const tip = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.45, 0.04, 0.24)), tipMat);
      tip.position.set(side * 0.92, 0.02, -0.04);
      wg.add(inner, tip);
      return wg;
    };
    const leftWing = makeWing(-1);
    const rightWing = makeWing(1);

    const carriedMat = this.track(new THREE.MeshStandardMaterial({ color: 0x2a8f5c, roughness: 0.55 }));
    const carried = new THREE.Mesh(this.track(new THREE.DodecahedronGeometry(0.2, 0)), carriedMat);
    carried.position.set(0, -0.28, 0.12);
    carried.visible = false;

    root.add(body, head, banditMask, beak, leftWing, rightWing, carried);
    const shadow = createContactShadowMesh(this.shadowGeo, this.shadowMat, 0.9, 0.9);
    return { root, leftWing, rightWing, shadow, carried, carriedMat };
  }

  private buildRivalRig(kind: RivalKind): RivalRig {
    const def = RIVALS[kind];
    const root = new THREE.Group();

    const denimMat = this.track(new THREE.MeshStandardMaterial({ color: 0x2e3b48, roughness: 0.88 }));
    const coatMat = this.track(new THREE.MeshStandardMaterial({ color: def.coatColor, roughness: 0.82 }));
    const skinMat = this.track(new THREE.MeshStandardMaterial({ color: 0xe3b88e, roughness: 0.72 }));
    const hatMat = this.track(new THREE.MeshStandardMaterial({ color: def.hatColor, roughness: 0.85 }));
    const woodMat = this.track(new THREE.MeshStandardMaterial({ color: 0x6b4222, roughness: 0.45 }));
    const steelMat = this.track(new THREE.MeshStandardMaterial({ color: 0x353b42, metalness: 0.82, roughness: 0.28 }));
    const bootMat = this.track(new THREE.MeshStandardMaterial({ color: 0x2c221b, roughness: 0.78 }));

    const makeLeg = (lx: number): THREE.Group => {
      const lg = new THREE.Group();
      lg.position.set(lx, 0.65, 0);
      const thigh = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.14, 0.12, 0.52, 10)), denimMat);
      thigh.position.y = -0.24;
      thigh.castShadow = true;
      const boot = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.24, 0.18, 0.36)), bootMat);
      boot.position.set(0, -0.56, 0.05);
      lg.add(thigh, boot);
      return lg;
    };
    const legL = makeLeg(-0.2);
    const legR = makeLeg(0.2);

    const torso = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.36, 0.42, 0.88, 12)), coatMat);
    torso.position.y = 1.04;
    torso.castShadow = true;

    const head = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.27, 12, 10)), skinMat);
    head.position.y = 1.66;
    head.castShadow = true;

    const hatBrim = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.56, 0.58, 0.06, 16)), hatMat);
    hatBrim.position.y = 1.88;
    hatBrim.castShadow = true;
    const hatCrown = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.28, 0.34, 0.28, 14)), hatMat);
    hatCrown.position.y = 2.04;

    // Walnut-stock & blued-steel double-barrel shotgun.
    const stock = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.12, 0.18, 0.58)), woodMat);
    stock.position.set(0.42, 1.06, 0.34);
    const barrelGeo = this.track(new THREE.CylinderGeometry(0.036, 0.038, 1.12, 8));
    barrelGeo.rotateX(Math.PI * 0.5);
    const barrelL = new THREE.Mesh(barrelGeo, steelMat);
    barrelL.position.set(0.38, 1.1, 0.96);
    const barrelR = new THREE.Mesh(barrelGeo, steelMat);
    barrelR.position.set(0.46, 1.1, 0.96);

    const carryMat = this.track(new THREE.MeshStandardMaterial({ color: 0x2a8f5c, roughness: 0.6 }));
    const carryMesh = new THREE.Mesh(this.track(new THREE.DodecahedronGeometry(0.28, 0)), carryMat);
    carryMesh.position.set(0, 1.12, -0.46);
    carryMesh.visible = false;

    const warnBadge = new THREE.Mesh(
      this.track(new THREE.OctahedronGeometry(0.22, 0)),
      this.track(new THREE.MeshBasicMaterial({ color: 0xd94136 })),
    );
    warnBadge.position.set(0, 2.52, 0);
    warnBadge.visible = false;

    root.add(legL, legR, torso, head, hatBrim, hatCrown, stock, barrelL, barrelR, carryMesh, warnBadge);

    // Smooth non-flashing ground telegraph cone.
    const coneGroup = new THREE.Group();
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(0, 0);
    const segs = 16;
    for (let i = 0; i <= segs; i++) {
      const a = -def.coneHalfAngle + (i / segs) * def.coneHalfAngle * 2;
      wedgeShape.lineTo(Math.sin(a) * def.blastRange, Math.cos(a) * def.blastRange);
    }
    wedgeShape.closePath();
    const coneGeo = this.track(new THREE.ShapeGeometry(wedgeShape));
    coneGeo.rotateX(Math.PI * 0.5);
    const coneMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xe08a2e, transparent: true, opacity: 0.38, side: THREE.DoubleSide }),
    );
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneGroup.add(coneMesh);
    coneGroup.visible = false;

    // Soft warm-smoke shotgun blast puffs (toned down — no blinding flash!).
    const blastGroup = new THREE.Group();
    const puffGeo = this.track(new THREE.SphereGeometry(0.38, 10, 8));
    const puffMatWarm = this.track(new THREE.MeshBasicMaterial({ color: 0xe6c88a, transparent: true, opacity: 0.65 }));
    const puffMatSmoke = this.track(new THREE.MeshBasicMaterial({ color: 0xdedbd4, transparent: true, opacity: 0.55 }));
    for (const [px, pz, mat] of [
      [0, 1.7, puffMatWarm],
      [-0.55, 2.9, puffMatSmoke],
      [0.55, 2.9, puffMatSmoke],
      [0, 4.1, puffMatSmoke],
    ] as const) {
      const puff = new THREE.Mesh(puffGeo, mat);
      puff.position.set(px, 0, pz);
      blastGroup.add(puff);
    }
    blastGroup.visible = false;

    const aimCanvas = document.createElement("canvas");
    aimCanvas.width = 280;
    aimCanvas.height = 88;
    drawBadgeCanvas(aimCanvas, "SHOTGUN", "Step Clear", "rgba(92,24,22,0.88)", "#f0b47a", "#fff4e0", "#f5d47a");
    const aimTex = this.track(new THREE.CanvasTexture(aimCanvas));
    aimTex.colorSpace = THREE.SRGBColorSpace;
    const aimSprite = new THREE.Sprite(this.track(new THREE.SpriteMaterial({ map: aimTex, transparent: true })));
    aimSprite.scale.set(2.0, 0.64, 1);
    aimSprite.visible = false;

    const shadow = createContactShadowMesh(this.shadowGeo, this.shadowMat, 0.72, 0.72);
    return { root, legL, legR, carryMesh, carryMat, warnBadge, coneGroup, coneMesh, coneMat, blastGroup, aimSprite, shadow };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 997) + 1;
}
