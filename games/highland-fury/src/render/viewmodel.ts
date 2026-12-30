import {
  CARRY_POSE,
  WRAP_POSE,
  attachHeldArms,
  disposeSkinnedArms,
  markGripSocket,
  poseHeldArms,
  viewmodelFov,
} from "@demos/fps-arms";
import { configureGlbDecoders, loadGlb, publicAssetUrl } from "@demos/render";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { FoodKind } from "../content/foods.ts";
import { BRUSHES, type BrushKind } from "../content/weird.ts";
import { stepDampedSpring } from "./stop-motion.ts";

export interface ViewModelInput {
  dt: number;
  renderTime: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  playerPitch: number;
  brushSwingTimer: number;
  activeBrush: BrushKind;
  carryingFood: readonly FoodKind[];
  carryingSeeds: number;
  reducedMotion: boolean;
  anomalyTintHex: number | null;
  anomalyStrength: number;
}

export interface ViewModelDiagnostics {
  ready: boolean;
  usingLod: boolean;
  loadedParts: number;
  totalTris: number;
  activeSlot: "boar" | "static" | "kelp";
}

type BrushSlot = "boar" | "static" | "kelp";

const SLOT_FILES: Record<BrushSlot, { ultra: string; lod: string }> = {
  boar: { ultra: "fp-brush-boar.glb", lod: "fp-brush-boar-lod.glb" },
  static: { ultra: "fp-brush-amber.glb", lod: "fp-brush-amber-lod.glb" },
  kelp: { ultra: "fp-brush-kelp.glb", lod: "fp-brush-kelp-lod.glb" },
};

function resolveModelBaseUrl(): string {
  if (typeof window !== "undefined" && window.location?.pathname?.includes("/play")) {
    return "../assets/models/";
  }
  return "./assets/models/";
}

function shouldUseLod(): boolean {
  if (typeof window === "undefined") return false;
  const search = window.location?.search ?? "";
  if (search.includes("vm=ultra")) return false;
  if (search.includes("vm=lod")) return true;
  const w = window.innerWidth || 1280;
  const dpr = window.devicePixelRatio || 1;
  return Math.min(w, window.innerHeight || 720) < 520 && dpr < 1.5;
}

function countSceneTris(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const idx = obj.geometry.index;
      if (idx) tris += idx.count / 3;
      else if (obj.geometry.attributes.position) tris += obj.geometry.attributes.position.count / 3;
    }
  });
  return Math.round(tris);
}

/** Enhances exported glTF PBR materials with wool/felt sheen, amber clearcoat, and crisp colour space. */
function upgradeDioramaMaterials(root: THREE.Object3D, role: "hand" | BrushSlot | "forage"): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = false;
    obj.frustumCulled = false;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const upgraded = mats.map((raw) => {
      if (!(raw instanceof THREE.MeshStandardMaterial)) return raw;
      const name = (raw.name || "").toLowerCase();

      if (raw.map) {
        raw.map.colorSpace = THREE.SRGBColorSpace;
        raw.map.anisotropy = 4;
      }

      if (
        role === "hand" &&
        (name.includes("knit") || name.includes("wool") || name.includes("cuff") || name.includes("sleeve") || name.includes("glove"))
      ) {
        const phys = new THREE.MeshPhysicalMaterial({
          name: raw.name,
          color: raw.color.clone(),
          map: raw.map,
          normalMap: raw.normalMap,
          normalScale: raw.normalScale.clone(),
          roughnessMap: raw.roughnessMap,
          aoMap: raw.aoMap,
          aoMapIntensity: 0.75,
          roughness: Math.max(0.84, raw.roughness),
          metalness: 0.0,
          sheen: 0.92,
          sheenRoughness: 0.84,
          sheenColor: new THREE.Color(0xf6e9d2),
        });
        return phys;
      }

      if (role === "static" && name.includes("amber")) {
        return new THREE.MeshPhysicalMaterial({
          name: raw.name,
          color: raw.color.clone(),
          map: raw.map,
          normalMap: raw.normalMap,
          normalScale: raw.normalScale.clone(),
          roughnessMap: raw.roughnessMap,
          emissive: new THREE.Color(0x5c2e04),
          emissiveIntensity: 0.28,
          roughness: 0.16,
          metalness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
          transmission: 0.28,
          thickness: 0.08,
          ior: 1.54,
        });
      }

      if (role === "kelp" && name.includes("kelp")) {
        return new THREE.MeshPhysicalMaterial({
          name: raw.name,
          color: raw.color.clone(),
          map: raw.map,
          normalMap: raw.normalMap,
          normalScale: raw.normalScale.clone(),
          roughnessMap: raw.roughnessMap,
          emissive: new THREE.Color(0x0b3a25),
          emissiveIntensity: 0.26,
          roughness: 0.36,
          metalness: 0.04,
          clearcoat: 0.52,
          clearcoatRoughness: 0.26,
          sheen: 0.32,
          sheenColor: new THREE.Color(0x9ff5d4),
        });
      }

      if (role === "boar" && name.includes("bristle")) {
        return new THREE.MeshPhysicalMaterial({
          name: raw.name,
          color: raw.color.clone(),
          map: raw.map,
          normalMap: raw.normalMap,
          normalScale: raw.normalScale.clone().multiplyScalar(1.25),
          roughnessMap: raw.roughnessMap,
          roughness: 0.88,
          metalness: 0.0,
          sheen: 0.65,
          sheenRoughness: 0.78,
          sheenColor: new THREE.Color(0xf4dfb8),
        });
      }

      if (name.includes("skin")) {
        return new THREE.MeshPhysicalMaterial({
          name: raw.name,
          color: raw.color.clone(),
          map: raw.map,
          normalMap: raw.normalMap,
          normalScale: raw.normalScale.clone().multiplyScalar(0.85),
          roughnessMap: raw.roughnessMap,
          roughness: Math.min(0.68, Math.max(0.46, raw.roughness)),
          metalness: 0.0,
          sheen: 0.22,
          sheenRoughness: 0.6,
          sheenColor: new THREE.Color(0xffdfd2),
        });
      }

      if (name.includes("nail")) {
        return new THREE.MeshPhysicalMaterial({
          name: raw.name,
          color: raw.color.clone(),
          roughness: 0.26,
          metalness: 0.0,
          clearcoat: 0.55,
          clearcoatRoughness: 0.22,
        });
      }

      if (name.includes("brass") || name.includes("gold")) {
        raw.metalness = Math.max(0.82, raw.metalness);
        raw.roughness = Math.min(0.38, raw.roughness);
      }

      return raw;
    });
    obj.material = Array.isArray(obj.material) ? upgraded : upgraded[0]!;
  });
}

/**
 * Isolated first-person viewmodel layer for Highland Fury:
 * - Separate Three.js scene + camera (near 0.02, far 8) drawn AFTER the miniature tilt-shift pass
 *   with `clearDepth()`, guaranteeing zero clipping into terrain/cows, zero z-fighting, and razor-sharp hands.
 * - Aspect-aware portrait & landscape layout that stays clear of mobile touch controls.
 * - Full procedural animation: idle breathing, velocity-driven walk/hop bob, brush swap dip/roll,
 *   spring-damped grooming strokes with bristle flex/sway, and sculpted palm-up carry poses.
 */
export class FirstPersonViewModel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.02, 8);

  private readonly rigRoot = new THREE.Group();
  private readonly leftPivot = new THREE.Group();
  private readonly rightPivot = new THREE.Group();
  private readonly brushMount = new THREE.Group();
  private readonly carryFoodMount = new THREE.Group();
  private readonly carrySeedMount = new THREE.Group();

  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly lightAnchor = new THREE.Group();

  private readonly brushRoots: Partial<Record<BrushSlot, THREE.Group>> = {};
  private readonly bristleBeds: Partial<Record<BrushSlot, THREE.Object3D>> = {};
  private readonly forageProtos = new Map<string, THREE.Object3D>();
  private seedProto: THREE.Object3D | null = null;
  private armsReady = false;
  private readonly gripL = new THREE.Object3D();
  private readonly gripR = new THREE.Object3D();
  private restLeftQ: THREE.Quaternion | null = null;
  private restBrushQ: THREE.Quaternion | null = null;
  private restBrushSlot: BrushSlot | null = null;
  private readonly carriedFoodSlots: { key: string; obj: THREE.Object3D }[] = [];
  private readonly carriedSeedSlots: THREE.Object3D[] = [];

  private readonly ownedGeo = new Set<THREE.BufferGeometry>();
  private readonly ownedMat = new Set<THREE.Material>();
  private readonly ownedTex = new Set<THREE.Texture>();

  private readonly usingLod: boolean;
  private loadedParts = 0;
  private totalTris = 0;
  private ready = false;
  private disposed = false;

  private activeSlot: BrushSlot = "boar";
  private visibleSlot: BrushSlot = "boar";
  private swapPhase = 0;
  private swapState: "idle" | "out" | "in" = "idle";

  private brushSpringPos = 0;
  private brushSpringVel = 0;
  private bobPhase = 0;
  private walkEnergy = 0;
  private hasLastPos = false;
  private lastX = 0;
  private lastZ = 0;
  private lastYaw = 0;
  private swayYaw = 0;
  private swayPitch = 0;
  private lastPitch = 0;
  private lastFoodSig = "";
  private lastSeedCount = -1;

  private readonly baseHemiSky = new THREE.Color(0x9bc0da);
  private readonly tempTint = new THREE.Color();

  constructor(worldEnv: THREE.Texture | null) {
    this.usingLod = shouldUseLod();
    if (worldEnv) {
      this.scene.environment = worldEnv;
    }

    // Match the diorama's sunlit coastal key + cool marine hemisphere + warm wool rim backlight
    this.keyLight = new THREE.DirectionalLight(0xffe7be, 2.35);
    this.keyLight.position.set(1.8, 2.4, -1.2);
    this.rimLight = new THREE.DirectionalLight(0xffd796, 1.15);
    this.rimLight.position.set(-2.2, 1.3, 1.8);
    this.hemiLight = new THREE.HemisphereLight(0x9bc0da, 0x5c503c, 1.05);
    this.lightAnchor.add(this.keyLight, this.rimLight);
    this.scene.add(this.lightAnchor, this.hemiLight);

    this.rightPivot.add(this.brushMount);
    this.leftPivot.add(this.carryFoodMount, this.carrySeedMount);
    markGripSocket(this.gripL, "GripSocket_L", [0.18, 0.92, 0.34], [0.22, 0.18, -0.96]);
    markGripSocket(this.gripR, "GripSocket_R", [-0.94, 0.08, 0.32], [0.06, -0.42, -0.90]);
    this.rigRoot.add(this.leftPivot, this.rightPivot, this.gripL, this.gripR);
    this.scene.add(this.rigRoot);
    configureGlbDecoders({ dracoDecoderPath: publicAssetUrl("assets/draco/") });

    this.camera.position.set(0, 0, 0);
    this.camera.rotation.set(0, 0, 0);

    void this.loadAll();
  }

  private trackSubtree(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry) this.ownedGeo.add(obj.geometry);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          this.ownedMat.add(m);
          const std = m as THREE.MeshStandardMaterial;
          if (std.map) this.ownedTex.add(std.map);
          if (std.normalMap) this.ownedTex.add(std.normalMap);
          if (std.roughnessMap) this.ownedTex.add(std.roughnessMap);
          if (std.aoMap) this.ownedTex.add(std.aoMap);
        }
      }
    });
  }

  private async loadAll(): Promise<void> {
    const base = resolveModelBaseUrl();
    const loader = new GLTFLoader();
    const forageFile = this.usingLod ? "fp-forage-lod.glb" : "fp-forage.glb";

    const loadOne = async (file: string): Promise<THREE.Group | null> => {
      try {
        const gltf = await loader.loadAsync(`${base}${file}`);
        return gltf.scene;
      } catch {
        return null;
      }
    };

    const armsFile = this.usingLod ? "fp-arms-lod.glb" : "fp-arms.glb";
    const [armsGltf, boarGltf, staticGltf, kelpGltf, forageGltf] = await Promise.all([
      loadGlb(`${base}${armsFile}`).catch(() => null),
      loadOne(this.usingLod ? SLOT_FILES.boar.lod : SLOT_FILES.boar.ultra),
      loadOne(this.usingLod ? SLOT_FILES.static.lod : SLOT_FILES.static.ultra),
      loadOne(this.usingLod ? SLOT_FILES.kelp.lod : SLOT_FILES.kelp.ultra),
      loadOne(forageFile),
    ]);

    if (this.disposed) return;

    if (armsGltf) {
      attachHeldArms(armsGltf, this.rigRoot, "skin", 0.96);
      this.armsReady = true;
      this.loadedParts++;
    }

    const mountBrush = (slot: BrushSlot, sceneObj: THREE.Group | null): void => {
      if (!sceneObj) return;
      upgradeDioramaMaterials(sceneObj, slot);
      this.trackSubtree(sceneObj);
      sceneObj.position.set(-0.015, 0.024, -0.095);
      sceneObj.rotation.set(0.32, 0.24, 0.14);
      sceneObj.visible = slot === this.visibleSlot;
      const bed = sceneObj.getObjectByName("BristleBed");
      if (bed) {
        this.bristleBeds[slot] = bed;
      }
      this.brushRoots[slot] = sceneObj;
      this.brushMount.add(sceneObj);
      if (slot === this.visibleSlot) {
        this.totalTris += countSceneTris(sceneObj);
      }
      this.loadedParts++;
    };

    mountBrush("boar", boarGltf);
    mountBrush("static", staticGltf);
    mountBrush("kelp", kelpGltf);

    if (forageGltf) {
      upgradeDioramaMaterials(forageGltf, "forage");
      this.trackSubtree(forageGltf);
      for (const child of [...forageGltf.children]) {
        if (child.name === "Forage_goldenSeed") {
          child.position.set(0, 0, 0);
          this.seedProto = child;
        } else if (child.name.startsWith("Forage_")) {
          const key = child.name.slice("Forage_".length);
          child.position.set(0, 0, 0);
          this.forageProtos.set(key, child);
        }
      }
      this.loadedParts++;
    }

    this.ready = this.armsReady && this.loadedParts >= 4;
    this.lastFoodSig = "";
    this.lastSeedCount = -1;
  }

  get isReady(): boolean {
    return this.ready;
  }

  getDiagnostics(): ViewModelDiagnostics {
    return {
      ready: this.ready,
      usingLod: this.usingLod,
      loadedParts: this.loadedParts,
      totalTris: this.totalTris,
      activeSlot: this.visibleSlot,
    };
  }

  setEnvironment(env: THREE.Texture | null): void {
    this.scene.environment = env;
  }

  resize(width: number, height: number): void {
    const aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.aspect = aspect;
    // Slightly wider vertical FOV on mobile portrait so sculpted hands stay clear of thumb controls
    this.camera.fov = viewmodelFov(aspect, 56);
    this.camera.updateProjectionMatrix();
  }

  private resolveBrushSlot(kind: BrushKind): BrushSlot {
    const def = BRUSHES[kind];
    if (def.staticChargeBoost > 0) return "static";
    if (def.wideSweepRadius > 0) return "kelp";
    return "boar";
  }

  private syncCarriedItems(carryingFood: readonly FoodKind[], carryingSeeds: number): void {
    const sig = carryingFood.join(",");
    if (sig !== this.lastFoodSig) {
      this.lastFoodSig = sig;
      for (const item of this.carriedFoodSlots) {
        this.carryFoodMount.remove(item.obj);
      }
      this.carriedFoodSlots.length = 0;

      for (let i = 0; i < carryingFood.length; i++) {
        const key = carryingFood[i]!;
        const proto = this.forageProtos.get(key);
        if (!proto) continue;
        const clone = proto.clone(true);
        clone.position.set(-0.025 + i * 0.042, 0.036 + (i % 2) * 0.018, -0.055 - i * 0.016);
        clone.rotation.set(0.18, i * 1.15, -0.14 + i * 0.12);
        clone.scale.setScalar(0.88);
        this.carryFoodMount.add(clone);
        this.carriedFoodSlots.push({ key, obj: clone });
      }
    }

    if (carryingSeeds !== this.lastSeedCount) {
      this.lastSeedCount = carryingSeeds;
      for (const s of this.carriedSeedSlots) {
        this.carrySeedMount.remove(s);
      }
      this.carriedSeedSlots.length = 0;
      if (this.seedProto) {
        for (let i = 0; i < carryingSeeds; i++) {
          const clone = this.seedProto.clone(true);
          clone.position.set(0.038 - i * 0.026, 0.038, -0.028 - (i % 2) * 0.022);
          clone.scale.setScalar(0.76);
          this.carrySeedMount.add(clone);
          this.carriedSeedSlots.push(clone);
        }
      }
    }
  }

  update(input: ViewModelInput): void {
    if (!this.ready) return;
    const { dt, renderTime, reducedMotion } = input;
    const motion = reducedMotion ? 0.18 : 1.0;

    // 1. Rotate directional lights gently with player facing so sunlight glints across oak grain & brass
    this.lightAnchor.rotation.y = -input.playerYaw * 0.85;
    if (input.anomalyTintHex !== null && input.anomalyStrength > 0.01) {
      this.tempTint.setHex(input.anomalyTintHex);
      this.hemiLight.color.copy(this.baseHemiSky).lerp(this.tempTint, input.anomalyStrength * 0.3);
    } else {
      this.hemiLight.color.copy(this.baseHemiSky);
    }

    // 2. Velocity-derived walk/hop bob + look inertia sway
    let speed = 0;
    let yawDelta = 0;
    let pitchDelta = 0;
    if (this.hasLastPos && dt > 1e-4) {
      const dist = Math.hypot(input.playerX - this.lastX, input.playerZ - this.lastZ);
      speed = Math.min(10, dist / dt);
      yawDelta = input.playerYaw - this.lastYaw;
      if (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      pitchDelta = input.playerPitch - this.lastPitch;
    }
    this.lastX = input.playerX;
    this.lastZ = input.playerZ;
    this.lastYaw = input.playerYaw;
    this.lastPitch = input.playerPitch;
    this.hasLastPos = true;

    const targetWalk = Math.min(1, speed / 4.2);
    this.walkEnergy += (targetWalk - this.walkEnergy) * Math.min(1, dt * 8);
    this.bobPhase += dt * (2.0 + this.walkEnergy * 6.8);

    const bobX = Math.cos(this.bobPhase * 0.5) * (0.004 + this.walkEnergy * 0.018) * motion;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * (0.006 + this.walkEnergy * 0.022) * motion;
    const idleBreath = Math.sin(renderTime * 2.15) * 0.008 * motion;

    const targetSwayYaw = THREE.MathUtils.clamp(-yawDelta * 0.6, -0.05, 0.05) * motion;
    const targetSwayPitch = THREE.MathUtils.clamp(-pitchDelta * 0.45, -0.035, 0.035) * motion;
    this.swayYaw += (targetSwayYaw - this.swayYaw) * Math.min(1, dt * 9);
    this.swayPitch += (targetSwayPitch - this.swayPitch) * Math.min(1, dt * 9);

    // 3. Brush swap dip-and-roll animation
    const desiredSlot = this.resolveBrushSlot(input.activeBrush);
    if (desiredSlot !== this.activeSlot) {
      this.activeSlot = desiredSlot;
      this.swapState = "out";
      this.swapPhase = 0;
    }
    let swapDip = 0;
    let swapRoll = 0;
    if (this.swapState === "out") {
      this.swapPhase += dt * 7.2;
      if (this.swapPhase >= 1) {
        this.visibleSlot = this.activeSlot;
        for (const s of ["boar", "static", "kelp"] as const) {
          const g = this.brushRoots[s];
          if (g) g.visible = s === this.visibleSlot;
        }
        this.swapState = "in";
        this.swapPhase = 0;
      }
      const ease = Math.min(1, this.swapPhase);
      swapDip = ease * ease * 0.24;
      swapRoll = -ease * 0.55;
    } else if (this.swapState === "in") {
      this.swapPhase += dt * 5.8;
      if (this.swapPhase >= 1) {
        this.swapState = "idle";
        this.swapPhase = 1;
      }
      const remain = 1 - Math.min(1, this.swapPhase);
      swapDip = remain * remain * 0.24;
      swapRoll = remain * 0.42;
    } else if (this.visibleSlot !== desiredSlot) {
      this.visibleSlot = desiredSlot;
      for (const s of ["boar", "static", "kelp"] as const) {
        const g = this.brushRoots[s];
        if (g) g.visible = s === this.visibleSlot;
      }
    }

    // 4. Spring-damped grooming stroke + wrist follow-through
    const targetSwing = input.brushSwingTimer > 0 ? Math.sin((input.brushSwingTimer / 0.42) * Math.PI) : 0;
    if (dt > 0) {
      const sp = stepDampedSpring(this.brushSpringPos, this.brushSpringVel, targetSwing, 138, 13.5, dt);
      this.brushSpringPos = sp.pos;
      this.brushSpringVel = sp.vel;
    } else {
      this.brushSpringPos = targetSwing;
      this.brushSpringVel = 0;
    }
    const swing = this.brushSpringPos;
    const follow = this.brushSpringVel * 0.018;

    // 5. Aspect-aware framing so hands sit gracefully clear of mobile portrait & landscape touch controls
    const aspect = this.camera.aspect;
    const isPortrait = aspect < 0.85;
    const isNarrow = aspect < 1.25;
    const carryLift = input.carryingFood.length > 0 || input.carryingSeeds > 0 ? 0.036 : 0.0;
    const handScale = isPortrait ? 1.90 : isNarrow ? 1.50 : 1.50;
    const armScale = isPortrait ? 0.62 : isNarrow ? 0.78 : 0.78;

    const leftX = isPortrait ? -0.14 : -0.22;
    const leftY = (isPortrait ? -0.22 : -0.20) + carryLift;
    const leftZ = isPortrait ? -0.34 : -0.30;

    const rightX = isPortrait ? 0.13 : 0.21;
    const rightY = isPortrait ? -0.205 : -0.165;
    const rightZ = isPortrait ? -0.31 : -0.27;

    this.leftPivot.scale.setScalar(handScale);
    this.leftPivot.position.set(
      leftX + bobX * 0.8 + this.swayYaw * 0.65,
      leftY + bobY * 0.72 + idleBreath * 0.85 + this.swayPitch * 0.45,
      leftZ,
    );
    this.leftPivot.rotation.set(
      0.18 + carryLift * 0.8 - bobY * 0.8,
      0.22 - this.swayYaw * 1.1,
      -0.06 + Math.sin(renderTime * 1.6) * 0.025 * motion,
    );

    this.rightPivot.scale.setScalar(handScale);
    this.rightPivot.position.set(
      rightX - bobX - swing * 0.19 + this.swayYaw * 0.8,
      rightY + bobY + idleBreath + swing * 0.105 - swapDip + this.swayPitch * 0.55,
      rightZ - swing * 0.145,
    );
    this.rightPivot.rotation.set(
      0.08 + swing * 0.34 + follow * 1.15 - swapDip * 1.4,
      -0.18 + swing * 0.52 - this.swayYaw * 1.25,
      0.06 + swing * 0.28 + idleBreath * 1.2 + swapRoll,
    );

    // 6. Bristle / kelp-strand dynamic deformation during strokes & idle breeze
    const activeBed = this.bristleBeds[this.visibleSlot];
    if (activeBed) {
      if (this.visibleSlot === "kelp") {
        const wave = Math.sin(renderTime * 3.1) * 0.09 * motion;
        const flare = 1 + swing * 0.18;
        activeBed.rotation.set(wave * 0.65 + swing * 0.32 + follow, wave * 1.1, Math.cos(renderTime * 2.4) * 0.08 * motion);
        activeBed.scale.set(flare, 1 - swing * 0.08, flare);
      } else {
        // Compress & flex boar bristles or static comb teeth slightly along stroke vector
        activeBed.rotation.set(-swing * 0.24 - follow * 1.6, 0, swing * 0.16);
        activeBed.scale.set(1 + swing * 0.08, 1 - swing * 0.14, 1 + swing * 0.1);
      }
    }

    // 7. Carry poses for sculpted forage treats & glowing golden seeds
    this.syncCarriedItems(input.carryingFood, input.carryingSeeds);
    if (this.armsReady) {
      this.rigRoot.updateMatrixWorld(true);
      const leftWorld = this.leftPivot.getWorldPosition(new THREE.Vector3());
      const brush = this.brushRoots[this.visibleSlot];
      const handleLocal = new THREE.Vector3(0.0, 0.01, 0.08);
      const rightWorld = brush
        ? brush.localToWorld(handleLocal)
        : this.brushMount.getWorldPosition(handleLocal);
      const brushObj = brush ?? this.brushMount;
      if (this.restBrushSlot !== this.visibleSlot) {
        this.restBrushQ = null;
        this.restBrushSlot = this.visibleSlot;
      }
      this.seatGrip(this.gripL, this.leftPivot, leftWorld, "left");
      this.seatGrip(this.gripR, brushObj, rightWorld, "brush");
      this.rigRoot.updateMatrixWorld(true);
      const carrying = input.carryingFood.length > 0 || input.carryingSeeds > 0;
      const leftArm = this.rigRoot.getObjectByName("Armature_L");
      if (leftArm) {
        leftArm.scale.setScalar(armScale);
        leftArm.visible = carrying;
      }
      this.rigRoot.getObjectByName("Armature_R")?.scale.setScalar(armScale);
      poseHeldArms(this.rigRoot, carrying ? WRAP_POSE : CARRY_POSE, WRAP_POSE);
    }
    for (let i = 0; i < this.carriedSeedSlots.length; i++) {
      const s = this.carriedSeedSlots[i]!;
      s.rotation.y = renderTime * 1.9 + i * 1.3;
      s.position.y = 0.038 + Math.sin(renderTime * 3.2 + i * 1.1) * 0.008 * motion;
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (!this.ready) return;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prevAutoClear;
  }

  private seatGrip(
    socket: THREE.Object3D,
    source: THREE.Object3D,
    worldPos: THREE.Vector3,
    rest: "left" | "brush",
  ): void {
    socket.position.copy(this.rigRoot.worldToLocal(worldPos.clone()));
    const sourceQ = source.getWorldQuaternion(new THREE.Quaternion());
    const restQ = rest === "left" ? this.restLeftQ : this.restBrushQ;
    if (!restQ) {
      if (rest === "left") this.restLeftQ = sourceQ.clone();
      else this.restBrushQ = sourceQ.clone();
      socket.quaternion.identity();
      return;
    }
    // Palm/finger axes were authored for an unrotated socket. Apply only the
    // stroke/swap delta so the hip wrap stays put and the hand follows the brush.
    const delta = sourceQ.multiply(restQ.clone().invert());
    const rigQ = this.rigRoot.getWorldQuaternion(new THREE.Quaternion());
    socket.quaternion.copy(rigQ.clone().invert().multiply(delta).multiply(rigQ));
  }

  dispose(): void {
    this.disposed = true;
    disposeSkinnedArms(this.rigRoot);
    for (const g of this.ownedGeo) g.dispose();
    for (const m of this.ownedMat) m.dispose();
    for (const t of this.ownedTex) t.dispose();
    this.ownedGeo.clear();
    this.ownedMat.clear();
    this.ownedTex.clear();
    this.scene.environment = null;
    this.scene.clear();
  }
}
