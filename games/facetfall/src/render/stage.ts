import type { AdaptiveView, QualityBudget } from "@demos/quality";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { FACE_BY_ID, FACE_IDS, RULES, SHARD_BY_ID, type EdgeId, type FaceId } from "../content/index.ts";
import { edgeReady, ghostLanding, linkOf, nearFullRows, occupies, type FacetfallSim } from "../world/index.ts";
import { bevelBarGeometry, crystalCoreGeometry, crystalGeometry } from "./crystal.ts";
import { causticTexture, cubeGlassMaterial, fakeGlassMaterial, paintCaustics, richGlass, shardGlassMaterial } from "./glass.ts";
import { FacetfallPost } from "./post.ts";
import {
  advanceShardTween,
  CORE_INSTANCE_COUNT,
  LOCKED_CORE_SLOTS,
  type ShardTweenState,
  unusedActiveCoreStart,
} from "./shard-motion.ts";

const FACE_POSE: Record<FaceId, { pos: THREE.Vector3; rot: THREE.Euler }> = {
  dawn: { pos: new THREE.Vector3(0, 0, 0.51), rot: new THREE.Euler(0, 0, 0) },
  grove: { pos: new THREE.Vector3(0, 0, -0.51), rot: new THREE.Euler(0, Math.PI, 0) },
  tide: { pos: new THREE.Vector3(0.51, 0, 0), rot: new THREE.Euler(0, Math.PI / 2, 0) },
  ember: { pos: new THREE.Vector3(-0.51, 0, 0), rot: new THREE.Euler(0, -Math.PI / 2, 0) },
  dusk: { pos: new THREE.Vector3(0, 0.51, 0), rot: new THREE.Euler(-Math.PI / 2, 0, 0) },
  void: { pos: new THREE.Vector3(0, -0.51, 0), rot: new THREE.Euler(Math.PI / 2, 0, 0) },
};

const MAX_WELL = 0.96;
const CELL_PITCH = MAX_WELL / Math.max(RULES.cols, RULES.rows);
const WELL_W = CELL_PITCH * RULES.cols;
const WELL_H = CELL_PITCH * RULES.rows;
const CELL_SIZE = CELL_PITCH * 0.9;

interface Burst {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  vel: THREE.Vector3;
  base: THREE.Vector3;
}

interface ClearFlash {
  face: FaceId;
  rows: number[];
  cells: readonly (readonly [number, number])[];
  t: number;
  dur: number;
  burstFired: boolean;
}

export class FacetfallStage {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly cube = new THREE.Group();
  reducedMotion = false;
  sculpture = false;
  cinematic = false;
  cinematicTime = 0;
  film = false;
  private burstGeo: THREE.BufferGeometry;
  private cells: THREE.InstancedMesh;
  private shards: THREE.InstancedMesh;
  private cores: THREE.InstancedMesh;
  private readonly ghosts: THREE.InstancedMesh;
  private readonly colGuides: THREE.Mesh[] = [];
  private readonly nearRowBars: THREE.Mesh[] = [];
  private readonly nearGapMarkers: THREE.Mesh[] = [];
  private readonly flashBars: THREE.Mesh[] = [];
  private readonly rings: THREE.Mesh[] = [];
  private readonly wells: THREE.Mesh[] = [];
  private readonly wellGrids: THREE.Mesh[] = [];
  private readonly plates: THREE.Mesh[] = [];
  private readonly faceBorders: THREE.Mesh[] = [];
  private readonly dangerEdgeBars: THREE.Mesh[] = [];
  private readonly beams: THREE.Mesh[] = [];
  private readonly bursts: Burst[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly targetQuat = new THREE.Quaternion();
  private readonly faceQuat = new THREE.Quaternion();
  private yawOffset = 0;
  private pitchOffset = 0;
  private lastFocus: FaceId = "dawn";
  private vfxLife = 0;
  private unlockFlash = 0;
  private readonly spin = new THREE.Vector3();
  private readonly shardVis = new Map<FaceId, ShardTweenState>();
  private squash = 0;
  private squashAge = 1;
  private arc: { from: FaceId; to: FaceId; t: number } | null = null;
  private clearFlash: ClearFlash | null = null;
  private caustic: THREE.Mesh | null = null;
  private causticMap: THREE.CanvasTexture | null = null;
  private readonly edgeGlow: THREE.Mesh[] = [];
  private arcMesh: THREE.Mesh | null = null;
  private lockCells = new Set<string>();
  private pendingLock = new Set<string>();
  private landAnim: {
    face: FaceId;
    cells: { x: number; y: number; fromX: number; fromY: number }[];
    t: number;
    dur: number;
  } | null = null;
  private readonly landPose = new Map<string, { x: number; y: number }>();
  budget: QualityBudget;
  private readonly post = new FacetfallPost();
  private envMap: THREE.Texture | null = null;
  private glass: THREE.Mesh;
  private rimShell: THREE.Mesh;
  private frame: THREE.Group;
  private key: THREE.DirectionalLight;
  private rim: THREE.DirectionalLight;
  private width = 1280;
  private height = 720;
  private pixelRatio = 1;
  private postReady = false;
  private readonly ghostMap: THREE.CanvasTexture;
  private readonly gapMap: THREE.CanvasTexture;
  private readonly guideMap: THREE.CanvasTexture;
  private readonly borderMap: THREE.CanvasTexture;

  constructor(budget: QualityBudget, renderer?: THREE.WebGLRenderer) {
    this.budget = budget;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40 * budget.farScale);
    this.camera.position.set(0.02, 0.34, 3.35);
    this.camera.lookAt(0, 0, 0);
    this.scene.background = new THREE.Color("#071018");
    this.scene.fog = new THREE.FogExp2("#071018", 0.012 * budget.fogDensityScale);

    const hemi = new THREE.HemisphereLight("#d7ecff", "#24180f", 0.56);
    this.key = new THREE.DirectionalLight("#ffe8c2", 2.9);
    this.key.position.set(2.8, 3.8, 2.8);
    this.key.castShadow = budget.id !== "low";
    this.key.shadow.mapSize.set(budget.shadowMapSize, budget.shadowMapSize);
    this.key.shadow.camera.near = 0.5;
    this.key.shadow.camera.far = 12;
    this.key.shadow.camera.left = -2.4;
    this.key.shadow.camera.right = 2.4;
    this.key.shadow.camera.top = 2.4;
    this.key.shadow.camera.bottom = -2.4;
    this.key.shadow.bias = -0.0008;
    this.key.shadow.radius = 6;
    this.rim = new THREE.DirectionalLight("#8fe4ff", 2.2);
    this.rim.position.set(-2.8, 1.1, -2.2);
    const fill = new THREE.PointLight("#f0b429", 0.32, 8, 2);
    fill.position.set(0.2, 0.4, 2.4);
    const causticA = new THREE.PointLight("#9fe7ff", 1.1, 4.6, 2);
    causticA.position.set(0.7, 0.55, 0.9);
    const causticB = new THREE.PointLight("#ffd27a", 0.65, 3.8, 2);
    causticB.position.set(-0.65, -0.4, 0.85);
    this.scene.add(hemi, this.key, this.rim, fill, causticA, causticB, this.cube);

    if (renderer) this.bindEnvironment(renderer);

    const ultra = budget.id === "ultra" || budget.id === "high";
    const rich = richGlass(budget);
    this.glass = new THREE.Mesh(this.cubeGeometry(rich), cubeGlassMaterial(budget));
    this.glass.renderOrder = 10;
    this.glass.castShadow = false;
    this.cube.add(this.glass);

    this.rimShell = new THREE.Mesh(new THREE.BoxGeometry(1.135, 1.135, 1.135), fakeGlassMaterial("#f2fbff", 0.08));
    this.rimShell.renderOrder = 11;
    this.rimShell.visible = !rich;
    this.cube.add(this.rimShell);

    const occluder = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.96, 0.96),
      new THREE.MeshBasicMaterial({ color: "#061019", transparent: true, opacity: 0.28, depthWrite: false }),
    );
    occluder.renderOrder = 1;
    this.cube.add(occluder);

    this.causticMap = causticTexture();
    this.caustic = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 1.6),
      new THREE.MeshBasicMaterial({
        map: this.causticMap,
        transparent: true,
        opacity: rich ? 0.42 : 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.caustic.rotation.x = -Math.PI / 2;
    this.caustic.position.y = -0.62;
    this.scene.add(this.caustic);

    this.frame = new THREE.Group();
    const barGeo = bevelBarGeometry();
    const barMat = new THREE.MeshPhysicalMaterial({
      color: ultra ? "#a7c8dc" : "#9db8c8",
      metalness: ultra ? 0.24 : 0.2,
      roughness: ultra ? 0.14 : 0.3,
      transmission: ultra ? 0.25 : 0,
      thickness: ultra ? 0.08 : 0,
      ior: 1.45,
      clearcoat: ultra ? 0.85 : 0.25,
      emissive: ultra ? "#5ea6c8" : "#4a768e",
      emissiveIntensity: ultra ? 0.07 : 0.04,
    });
    const edges: [number, number, number, number, number, number][] = [
      [0, 0.52, 0.52, 0, 0, 0],
      [0, 0.52, -0.52, 0, 0, 0],
      [0, -0.52, 0.52, 0, 0, 0],
      [0, -0.52, -0.52, 0, 0, 0],
      [0.52, 0, 0.52, 0, 0, Math.PI / 2],
      [0.52, 0, -0.52, 0, 0, Math.PI / 2],
      [-0.52, 0, 0.52, 0, 0, Math.PI / 2],
      [-0.52, 0, -0.52, 0, 0, Math.PI / 2],
      [0.52, 0.52, 0, 0, Math.PI / 2, 0],
      [0.52, -0.52, 0, 0, Math.PI / 2, 0],
      [-0.52, 0.52, 0, 0, Math.PI / 2, 0],
      [-0.52, -0.52, 0, 0, Math.PI / 2, 0],
    ];
    for (const [x, y, z, rx, ry, rz] of edges) {
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(x, y, z);
      bar.rotation.set(rx, ry, rz);
      this.frame.add(bar);
    }
    this.frame.visible = true;
    this.cube.add(this.frame);

    const cellGeo = crystalGeometry();
    this.burstGeo = cellGeo;
    this.cells = new THREE.InstancedMesh(cellGeo, shardGlassMaterial(budget, false), 6 * RULES.cols * RULES.rows);
    this.cells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cells.castShadow = ultra;
    this.cells.receiveShadow = ultra;
    this.shards = new THREE.InstancedMesh(cellGeo, shardGlassMaterial(budget, true), 48);
    this.shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shards.castShadow = ultra;
    this.cores = new THREE.InstancedMesh(
      crystalCoreGeometry(),
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        emissive: "#ffffff",
        emissiveIntensity: 0.42,
        roughness: 0.16,
        metalness: 0,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      }),
      CORE_INSTANCE_COUNT,
    );
    this.cores.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.cores.count; i++) this.cores.setMatrixAt(i, this.dummy.matrix);
    this.cores.instanceMatrix.needsUpdate = true;

    this.ghostMap = ghostFrameTexture();
    this.gapMap = gapMarkerTexture();
    this.guideMap = columnGuideTexture();
    this.borderMap = faceBorderTexture();

    this.ghosts = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.ghostMap,
        color: "#e6faff",
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      16,
    );
    this.ghosts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cells.renderOrder = 6;
    this.shards.renderOrder = 8;
    this.cores.renderOrder = 9;
    this.ghosts.renderOrder = 7;
    this.cube.add(this.cells, this.shards, this.cores, this.ghosts);

    for (let g = 0; g < 4; g++) {
      const guide = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: this.guideMap,
          color: "#d4f2ff",
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      guide.visible = false;
      guide.renderOrder = 4;
      this.colGuides.push(guide);
      this.cube.add(guide);
    }

    for (let r = 0; r < RULES.rows; r++) {
      const bar = new THREE.Mesh(
        new THREE.PlaneGeometry(WELL_W, CELL_PITCH * 0.96),
        new THREE.MeshBasicMaterial({
          color: "#ffe8a8",
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      bar.visible = false;
      bar.renderOrder = 5;
      this.nearRowBars.push(bar);
      this.cube.add(bar);

      const flash = new THREE.Mesh(
        new THREE.PlaneGeometry(WELL_W * 1.03, CELL_PITCH * 1.02),
        new THREE.MeshBasicMaterial({
          color: "#ffffff",
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      flash.visible = false;
      flash.renderOrder = 12;
      this.flashBars.push(flash);
      this.cube.add(flash);
    }

    for (let g = 0; g < RULES.rows * 2; g++) {
      const marker = new THREE.Mesh(
        new THREE.PlaneGeometry(CELL_PITCH * 0.94, CELL_PITCH * 0.94),
        new THREE.MeshBasicMaterial({
          map: this.gapMap,
          color: "#ffe59a",
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      marker.visible = false;
      marker.renderOrder = 5;
      this.nearGapMarkers.push(marker);
      this.cube.add(marker);
    }

    for (const id of FACE_IDS) {
      const pose = FACE_POSE[id];
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.095, 0.012, 8, 28),
        new THREE.MeshBasicMaterial({
          color: FACE_BY_ID[id].hex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      ring.position.copy(pose.pos);
      ring.rotation.copy(pose.rot);
      ring.position.add(new THREE.Vector3(0, 0.36, 0.03).applyEuler(pose.rot));
      this.rings.push(ring);
      this.cube.add(ring);

      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(WELL_W, WELL_H),
        new THREE.MeshStandardMaterial({
          map: motifTexture(id),
          color: FACE_BY_ID[id].hex,
          transparent: true,
          opacity: 0.14,
          side: THREE.FrontSide,
          roughness: 0.45,
          depthWrite: false,
        }),
      );
      plate.position.copy(pose.pos).multiplyScalar(0.985);
      plate.rotation.copy(pose.rot);
      plate.renderOrder = 2;
      this.plates.push(plate);
      this.cube.add(plate);

      const well = new THREE.Mesh(
        new THREE.PlaneGeometry(WELL_W + 0.02, WELL_H + 0.02),
        new THREE.MeshBasicMaterial({
          color: "#07131e",
          transparent: true,
          opacity: 0.64,
          side: THREE.FrontSide,
          depthWrite: false,
        }),
      );
      well.position.copy(pose.pos).multiplyScalar(0.976);
      well.rotation.copy(pose.rot);
      well.renderOrder = 1;
      this.wells.push(well);
      this.cube.add(well);

      const gridPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(WELL_W, WELL_H),
        new THREE.MeshBasicMaterial({
          map: wellGridTexture(id),
          transparent: true,
          opacity: 0.92,
          side: THREE.FrontSide,
          depthWrite: false,
        }),
      );
      gridPlane.position.copy(pose.pos).multiplyScalar(0.992);
      gridPlane.rotation.copy(pose.rot);
      gridPlane.renderOrder = 3;
      this.wellGrids.push(gridPlane);
      this.cube.add(gridPlane);

      const border = new THREE.Mesh(
        new THREE.PlaneGeometry(WELL_W + 0.085, WELL_H + 0.085),
        new THREE.MeshBasicMaterial({
          map: this.borderMap,
          color: FACE_BY_ID[id].hex,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.FrontSide,
          depthWrite: false,
        }),
      );
      border.position.copy(pose.pos).add(new THREE.Vector3(0, 0, 0.012).applyEuler(pose.rot));
      border.rotation.copy(pose.rot);
      border.renderOrder = 9;
      this.faceBorders.push(border);
      this.cube.add(border);
    }

    // 4 directional edge warning bars mounted on the focus face rim (left, right, top, bottom).
    for (let e = 0; e < 4; e++) {
      const horiz = e >= 2;
      const bar = new THREE.Mesh(
        new THREE.PlaneGeometry(horiz ? WELL_W + 0.09 : 0.058, horiz ? 0.058 : WELL_H + 0.09),
        new THREE.MeshBasicMaterial({
          color: "#ff5a3c",
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      bar.renderOrder = 11;
      bar.visible = false;
      this.dangerEdgeBars.push(bar);
      this.cube.add(bar);
    }

    for (const side of [-1, 1]) {
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.055, WELL_H),
        new THREE.MeshBasicMaterial({ color: "#b8f4ff", transparent: true, opacity: 0, depthWrite: false }),
      );
      glow.position.set(side * (WELL_W / 2 + 0.045), 0, 0.02);
      glow.renderOrder = 9;
      this.edgeGlow.push(glow);
      this.cube.add(glow);
    }

    for (let i = 0; i < 4; i++) {
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, 1, 8),
        new THREE.MeshBasicMaterial({ color: "#fff4c8", transparent: true, opacity: 0 }),
      );
      this.beams.push(beam);
      this.cube.add(beam);
    }

    const floor = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48), new THREE.ShadowMaterial({ opacity: 0.42 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.15;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const stars = new THREE.BufferGeometry();
    const count = Math.round(780 * budget.particleScale);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (hash(i) - 0.5) * 18;
      pos[i * 3 + 1] = (hash(i + 99) - 0.5) * 12;
      pos[i * 3 + 2] = (hash(i + 17) - 0.5) * 18;
    }
    stars.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: "#d5e4f2", size: 0.028, sizeAttenuation: true })));

    const sky = refractionSky();
    sky.position.set(0.0, 0.0, -1.85);
    this.scene.add(sky);

    const nebula = new THREE.Mesh(
      new THREE.SphereGeometry(16, 32, 20),
      new THREE.MeshBasicMaterial({ map: nebulaTexture(), side: THREE.BackSide }),
    );
    this.scene.add(nebula);

    const cool = softField("#1a6f9a", "#071018", 3.4, 2.4);
    cool.position.set(-1.85, 0.28, -2.7);
    const warm = softField("#8a4a22", "#071018", 2.8, 2.1);
    warm.position.set(2.05, -0.12, -2.45);
    warm.rotation.y = -0.28;
    const band = softField("#6ea4be", "#071018", 3.6, 0.55);
    band.position.set(0.15, 0.92, -2.9);
    this.scene.add(cool, warm, band);
  }

  bindEnvironment(renderer: THREE.WebGLRenderer): void {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.envMap = pmrem.fromScene(room, 0.04).texture;
    this.scene.environment = this.envMap;
    room.dispose();
    pmrem.dispose();
    renderer.shadowMap.enabled = this.budget.id !== "low";
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = this.budget.id === "ultra" ? 0.92 : 1;
    renderer.transmissionResolutionScale = 1;
  }

  applyQuality(budget: QualityBudget, view: AdaptiveView, pixelRatio: number, renderer: THREE.WebGLRenderer): void {
    const changed = this.budget.id !== budget.id || !this.postReady;
    this.budget = budget;
    this.postReady = true;
    const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    const floored = coarse ? Math.max(pixelRatio, 1.5) : pixelRatio;
    this.pixelRatio = floored;
    renderer.setPixelRatio(floored);
    this.camera.far = 40 * budget.farScale * view.farScale;
    this.camera.updateProjectionMatrix();
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = 0.02 * budget.fogDensityScale * view.fogScale;
    this.key.castShadow = budget.id !== "low";
    renderer.shadowMap.enabled = this.key.castShadow;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.transmissionResolutionScale = 1;
    if (changed) {
      this.rebuildGlass(budget);
      this.post.configure(renderer, this.scene, this.camera, budget, this.width, this.height);
    }
    this.post.resize(this.width, this.height, floored);
  }

  lookGlass(): Record<string, unknown> {
    const glass = this.glass.material as THREE.MeshPhysicalMaterial;
    const shard = this.shards.material as THREE.MeshPhysicalMaterial;
    return {
      budget: this.budget.id,
      post: this.post.enabled,
      envMap: Boolean(this.scene.environment),
      glassType: glass.type,
      transmission: glass.transmission ?? 0,
      thickness: glass.thickness ?? 0,
      ior: glass.ior ?? 0,
      roughness: glass.roughness ?? 0,
      clearcoat: glass.clearcoat ?? 0,
      geometry: this.glass.geometry.type,
      frameVisible: this.frame.visible,
      shardType: shard.type,
      shardTransmission: shard.transmission ?? 0,
      shardRoughness: shard.roughness ?? 0,
      squash: this.squash,
      squashAge: this.squashAge,
      lockCells: this.lockCells.size,
      transmissionResolutionScale: 1,
      attenuationDistance: glass.attenuationDistance ?? 0,
    };
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.camera.aspect = width / Math.max(1, height);
    const portrait = this.camera.aspect < 0.8;
    const landscapeShort = height < 460 && this.camera.aspect > 1.4;
    const shortPortrait = portrait && height < 720;
    const z = portrait ? (shortPortrait ? 6.9 : 6.75) : landscapeShort ? 2.18 : 2.78;
    this.camera.position.set(portrait ? 0.16 : 0.28, portrait ? 0.24 : landscapeShort ? 0.16 : 0.24, z);
    this.camera.lookAt(0, portrait ? (shortPortrait ? -0.68 : -0.84) : landscapeShort ? 0.0 : 0.02, 0);
    this.camera.updateProjectionMatrix();
    this.post.resize(width, height, this.pixelRatio);
  }

  setOrbit(yaw: number, pitch: number): void {
    this.yawOffset = yaw;
    this.pitchOffset = pitch;
  }

  wellScreenRect(canvas: HTMLCanvasElement, focus: FaceId = this.lastFocus): { x: number; y: number; w: number; h: number } {
    const pose = FACE_POSE[focus];
    const corners = [
      new THREE.Vector3(-WELL_W / 2, -WELL_H / 2, 0.02),
      new THREE.Vector3(WELL_W / 2, -WELL_H / 2, 0.02),
      new THREE.Vector3(-WELL_W / 2, WELL_H / 2, 0.02),
      new THREE.Vector3(WELL_W / 2, WELL_H / 2, 0.02),
    ];
    const face = new THREE.Matrix4().compose(pose.pos, new THREE.Quaternion().setFromEuler(pose.rot), new THREE.Vector3(1, 1, 1));
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const corner of corners) {
      corner.applyMatrix4(face);
      this.cube.localToWorld(corner);
      corner.project(this.camera);
      const x = (corner.x * 0.5 + 0.5) * canvas.clientWidth;
      const y = (-corner.y * 0.5 + 0.5) * canvas.clientHeight;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  cubeScreenRect(canvas: HTMLCanvasElement): { x: number; y: number; w: number; h: number } {
    const half = 0.56;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const x of [-half, half]) {
      for (const y of [-half, half]) {
        for (const z of [-half, half]) {
          const corner = new THREE.Vector3(x, y, z);
          this.cube.localToWorld(corner);
          corner.project(this.camera);
          const sx = (corner.x * 0.5 + 0.5) * canvas.clientWidth;
          const sy = (-corner.y * 0.5 + 0.5) * canvas.clientHeight;
          minX = Math.min(minX, sx);
          minY = Math.min(minY, sy);
          maxX = Math.max(maxX, sx);
          maxY = Math.max(maxY, sy);
        }
      }
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  pulse(
    kind: "clear" | "affinity" | "unlock" | "ring" | "cube" | "lock" | "edge",
    sim: FacetfallSim,
    face?: FaceId,
    cells?: readonly (readonly [number, number])[],
    rows?: readonly number[],
  ): void {
    this.vfxLife = kind === "cube" || kind === "ring" ? 1.1 : 0.7;
    if (kind === "unlock") this.unlockFlash = 1;
    if (kind === "lock" && face) {
      const landed = cells?.length ? cells : [...this.pendingLock].map((key) => key.split(":").slice(1).map(Number) as [number, number]);
      this.lockCells = new Set(landed.map(([x, y]) => `${face}:${x}:${y}`));
      const vis = this.shardVis.get(face);
      const originX = landed.length ? Math.min(...landed.map(([x]) => x)) : 0;
      const originY = landed.length ? Math.min(...landed.map(([, y]) => y)) : 0;
      const fromX = vis?.x ?? originX;
      const fromY = vis?.y ?? originY;
      const travel = Math.max(Math.abs(originX - fromX), Math.abs(originY - fromY));
      this.landAnim = {
        face,
        cells: landed.map(([x, y]) => ({
          x,
          y,
          fromX: fromX + (x - originX),
          fromY: fromY + (y - originY),
        })),
        t: 0,
        dur: Math.min(0.2, Math.max(0.06, 0.06 * Math.max(1, travel))),
      };
      this.squash = 0;
      this.squashAge = 1;
    }
    if (kind === "clear" && face) {
      const rowList =
        rows && rows.length > 0
          ? [...rows]
          : cells && cells.length > 0
            ? [...new Set(cells.map(([, y]) => y))]
            : [RULES.rows - 1];
      this.clearFlash = {
        face,
        rows: rowList,
        cells: cells ? [...cells] : [],
        t: 0,
        dur: this.reducedMotion ? 0.1 : 0.24,
        burstFired: false,
      };
      if (this.reducedMotion) {
        this.spawnBurst(face, sim, cells);
        this.clearFlash.burstFired = true;
      }
    }
    if (kind === "affinity" && face) this.aimBeams(face);
    if (kind === "edge" && face) this.arc = { from: this.lastFocus, to: face, t: 0 };
  }

  sync(sim: FacetfallSim, dt: number): void {
    this.lastFocus = sim.focus;
    if (this.cinematic) this.applyCinematic(dt);
    else if (this.sculpture) {
      this.targetQuat.setFromEuler(new THREE.Euler(0.28 + this.pitchOffset, 0.55 + this.yawOffset, 0, "YXZ"));
    } else {
      this.targetQuat.copy(this.focusQuat(sim.focus));
      if (this.yawOffset || this.pitchOffset) {
        const orbit = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitchOffset, this.yawOffset, 0, "YXZ"));
        this.targetQuat.premultiply(orbit);
      }
    }
    this.settleCube(dt);
    if (this.causticMap && !this.reducedMotion) paintCaustics(this.causticMap, sim.time);
    this.stepLandAnim(dt);
    this.squashAge += dt;
    this.squash = this.landAnim ? 0 : this.landingSquash();

    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);

    let i = 0;
    for (const id of FACE_IDS) {
      const face = sim.faces[id];
      const pose = FACE_POSE[id];
      const facing = this.faceFacing(id, camDir);
      const back = !this.sculpture && facing < 0.12;
      const isFocus = id === sim.focus;
      for (let y = 0; y < RULES.rows; y++) {
        for (let x = 0; x < RULES.cols; x++) {
          const locked = face.grid[y]![x];
          const sideMud = !this.sculpture && !isFocus && facing > -0.12 && facing < 0.28;
          const visible = Boolean(locked) && face.unlocked && !sideMud;
          const land = this.squash > 0 && this.lockCells.has(`${id}:${x}:${y}`) ? this.squash : 0;
          const falling = this.landPose.get(`${id}:${x}:${y}`);
          this.placeOnFace(
            pose,
            falling?.x ?? x,
            falling?.y ?? y,
            visible ? (isFocus ? 0.032 : 0.024) : 0.01,
            visible ? (back ? 0.88 : 1) : 0.0001,
            land,
            land * 0.035,
          );
          this.cells.setMatrixAt(i, this.dummy.matrix);
          if (locked) {
            this.color.set(FACE_BY_ID[locked.affinity].hex);
            const def = SHARD_BY_ID[locked.shardId];
            if (def) this.color.offsetHSL(def.toneShift.h, def.toneShift.s, def.toneShift.l - 0.02);
            else this.color.offsetHSL(0, 0.12, -0.02);
          } else {
            this.color.set("#101820");
          }
          if (!isFocus) {
            this.color.offsetHSL(0, -0.16, -0.04);
            this.color.multiplyScalar(0.56);
          }
          if (back && locked) {
            this.color.set("#9eb4c4");
            this.color.multiplyScalar(0.55);
          }
          this.cells.setColorAt(i, this.color);
          if (visible) {
            this.dummy.scale.multiplyScalar(0.72);
            this.dummy.updateMatrix();
            this.cores.setMatrixAt(i, this.dummy.matrix);
            this.cores.setColorAt(i, this.color);
          } else {
            this.dummy.scale.setScalar(0.0001);
            this.dummy.updateMatrix();
            this.cores.setMatrixAt(i, this.dummy.matrix);
          }
          i++;
        }
      }
      const faceIdx = FACE_IDS.indexOf(id);
      const ring = this.rings[faceIdx]!;
      const mat = ring.material as THREE.MeshBasicMaterial;
      const danger = face.pressure;
      mat.opacity = face.unlocked && facing > 0.22 && !isFocus ? 0.34 + danger * 0.56 : 0;
      const ringScale = 0.72 + danger * 0.68;
      ring.scale.setScalar(ringScale);
      mat.color.set(danger > 0.72 ? "#ff6b4a" : FACE_BY_ID[id].hex);

      const well = this.wells[faceIdx]!;
      const wellMat = well.material as THREE.MeshBasicMaterial;
      wellMat.color.set(isFocus ? "#071422" : "#060e16");
      wellMat.opacity = isFocus ? 0.72 : back ? 0.2 : 0.42;

      const gridPlane = this.wellGrids[faceIdx]!;
      const gridMat = gridPlane.material as THREE.MeshBasicMaterial;
      gridMat.opacity = face.unlocked ? (isFocus ? 0.96 : back ? 0.14 : 0.44) : 0.12;

      const border = this.faceBorders[faceIdx]!;
      const borderMat = border.material as THREE.MeshBasicMaterial;
      if (face.unlocked && !this.sculpture) {
        const p = face.pressure;
        const rate = p >= RULES.warnPressure ? 7.2 + p * 4.8 : p >= 0.45 ? 3.4 : 1.5;
        const pulse = this.reducedMotion ? 0.65 : (Math.sin(sim.time * rate + faceIdx * 1.1) + 1) * 0.5;
        const baseColor =
          p >= RULES.warnPressure
            ? "#ff5a3c"
            : p >= 0.45
              ? "#ffbf52"
              : FACE_BY_ID[id].hex;
        borderMat.color.set(baseColor);
        const vis = isFocus ? 0.34 + pulse * 0.24 + p * 0.28 : back ? 0.08 + p * 0.18 : 0.32 + pulse * 0.32 + p * 0.34;
        borderMat.opacity = Math.min(0.96, vis);
      } else {
        borderMat.opacity = 0;
      }

      const plate = this.plates[faceIdx]!;
      (plate.material as THREE.MeshStandardMaterial).opacity = face.unlocked ? (isFocus ? 0.08 : back ? 0.02 : 0.05) : 0.015;
    }
    this.cells.instanceMatrix.needsUpdate = true;
    if (this.cells.instanceColor) this.cells.instanceColor.needsUpdate = true;

    let g = 0;
    for (const id of FACE_IDS) {
      const face = sim.faces[id];
      if (!face.active) continue;
      const facing = this.faceFacing(id, camDir);
      const isFocus = id === sim.focus;
      if (isFocus) {
        this.pendingLock.clear();
        for (const [x, y] of occupies(face.active)) this.pendingLock.add(`${id}:${x}:${y}`);
      }
      if (!this.sculpture && facing < -0.15) continue;
      if (!this.sculpture && !isFocus && facing > -0.12 && facing < 0.28) continue;
      const pose = FACE_POSE[id];
      const def = SHARD_BY_ID[face.active.id];
      const vis = this.tweenShard(id, face.active.x, face.active.y, dt, face.active.id);
      const bob = this.reducedMotion ? 0 : Math.sin(sim.time * 5.2) * 0.0025;
      const squash = isFocus ? this.squash * 0.3 : 0;
      for (const [x, y] of occupies({ ...face.active, x: vis.x, y: vis.y })) {
        if (y < 0) continue;
        this.placeOnFace(pose, x, y, (isFocus ? 0.048 : 0.038) + bob, 1.02, squash);
        this.shards.setMatrixAt(g, this.dummy.matrix);
        this.color.set(FACE_BY_ID[id].hex);
        if (def) this.color.offsetHSL(def.toneShift.h, def.toneShift.s + 0.08, def.toneShift.l + 0.1);
        else this.color.offsetHSL(0, 0.2, 0.08);
        if (!isFocus) {
          this.color.offsetHSL(0, -0.15, -0.02);
          this.color.multiplyScalar(0.62);
        }
        this.shards.setColorAt(g, this.color);
        this.dummy.scale.multiplyScalar(0.7);
        this.dummy.updateMatrix();
        this.cores.setMatrixAt(LOCKED_CORE_SLOTS + g, this.dummy.matrix);
        this.cores.setColorAt(LOCKED_CORE_SLOTS + g, this.color);
        g++;
      }
    }
    const liveActiveCount = g;
    for (; g < 48; g++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.shards.setMatrixAt(g, this.dummy.matrix);
    }
    this.shards.instanceMatrix.needsUpdate = true;
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
    for (let c = unusedActiveCoreStart(liveActiveCount); c < this.cores.count; c++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.cores.setMatrixAt(c, this.dummy.matrix);
    }
    this.cores.instanceMatrix.needsUpdate = true;
    if (this.cores.instanceColor) this.cores.instanceColor.needsUpdate = true;

    this.syncGhostAndGuides(sim);
    this.syncNearFullRows(sim);
    this.syncClearFlash(sim, dt);
    this.syncEdgeGlow(sim);
    this.syncDangerEdges(sim);
    this.drawArc(dt);

    this.vfxLife = Math.max(0, this.vfxLife - dt);
    this.unlockFlash = Math.max(0, this.unlockFlash - dt);
    for (const beam of this.beams) {
      const beamMat = beam.material as THREE.MeshBasicMaterial;
      if (this.vfxLife <= 0) beamMat.opacity = 0;
      else if (beamMat.opacity > 0) beamMat.opacity = Math.min(0.85, this.vfxLife);
    }
    for (const burst of this.bursts) {
      burst.life -= dt;
      burst.vel.y -= dt * 0.42;
      burst.mesh.position.addScaledVector(burst.vel, dt);
      const fade = Math.max(0, burst.life / Math.max(0.001, burst.maxLife));
      burst.mesh.scale.copy(burst.base).multiplyScalar(Math.max(0.001, 0.72 + fade * 0.36));
      burst.mesh.visible = burst.life > 0;
      const burstMat = burst.mesh.material as THREE.MeshBasicMaterial;
      burstMat.opacity = fade * 0.72;
    }
    const glassMat = this.glass.material as THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
    if ("emissiveIntensity" in glassMat) glassMat.emissiveIntensity = 0.08 + this.unlockFlash * 0.4;
  }

  private syncGhostAndGuides(sim: FacetfallSim): void {
    const focus = sim.faces[sim.focus];
    const pose = FACE_POSE[sim.focus];
    const faceQuat = new THREE.Quaternion().setFromEuler(pose.rot);
    const faceColor = FACE_BY_ID[sim.focus].hex;
    const ghost = ghostLanding(focus);
    let gh = 0;
    const ghostMat = this.ghosts.material as THREE.MeshBasicMaterial;
    ghostMat.color.set(faceColor).lerp(new THREE.Color("#ffffff"), 0.55);
    if (ghost && !this.sculpture) {
      for (const [x, y] of occupies(ghost)) {
        if (y < 0) continue;
        this.placePlaneOnFace(pose, faceQuat, x, y, 0.022, CELL_SIZE * 0.96, CELL_SIZE * 0.96);
        this.ghosts.setMatrixAt(gh, this.dummy.matrix);
        gh++;
      }
    }
    for (; gh < 16; gh++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.ghosts.setMatrixAt(gh, this.dummy.matrix);
    }
    this.ghosts.instanceMatrix.needsUpdate = true;

    let guideIdx = 0;
    if (focus.active && ghost && !this.sculpture) {
      const topByCol = new Map<number, number>();
      const botByCol = new Map<number, number>();
      for (const [x, y] of occupies(focus.active)) {
        if (x < 0 || x >= RULES.cols) continue;
        const prev = topByCol.get(x);
        if (prev === undefined || y > prev) topByCol.set(x, y);
      }
      for (const [x, y] of occupies(ghost)) {
        if (x < 0 || x >= RULES.cols) continue;
        const prev = botByCol.get(x);
        if (prev === undefined || y > prev) botByCol.set(x, y);
      }
      for (const [col, startRow] of topByCol.entries()) {
        const endRow = botByCol.get(col);
        if (endRow === undefined || endRow <= startRow) continue;
        const guide = this.colGuides[guideIdx++];
        if (!guide) break;
        const yTop = Math.max(0, startRow) + 0.5;
        const yBot = endRow + 0.5;
        const span = Math.max(0.01, (yBot - yTop) * CELL_PITCH);
        const midRow = (yTop + yBot) * 0.5 - 0.5;
        this.placePlaneOnFace(pose, faceQuat, col, midRow, 0.009, CELL_PITCH * 0.88, span);
        guide.position.copy(this.dummy.position);
        guide.quaternion.copy(this.dummy.quaternion);
        guide.scale.copy(this.dummy.scale);
        guide.visible = true;
        const mat = guide.material as THREE.MeshBasicMaterial;
        mat.color.set(faceColor).lerp(new THREE.Color("#e8f8ff"), 0.55);
        mat.opacity = 0.34;
      }
    }
    for (; guideIdx < this.colGuides.length; guideIdx++) {
      this.colGuides[guideIdx]!.visible = false;
    }
  }

  private syncNearFullRows(sim: FacetfallSim): void {
    const focus = sim.faces[sim.focus];
    const pose = FACE_POSE[sim.focus];
    const faceQuat = new THREE.Quaternion().setFromEuler(pose.rot);
    const pulse = this.reducedMotion ? 0.5 : (Math.sin(sim.time * 5.6) + 1) * 0.5;
    const near = this.sculpture ? [] : nearFullRows(focus.grid);
    const byRow = new Map(near.map((entry) => [entry.row, entry]));

    let markerIdx = 0;
    for (let y = 0; y < RULES.rows; y++) {
      const bar = this.nearRowBars[y]!;
      const info = byRow.get(y);
      if (!info) {
        bar.visible = false;
        continue;
      }
      const lx = 0;
      const ly = WELL_H / 2 - (y + 0.5) * CELL_PITCH;
      const local = new THREE.Vector3(lx, ly, 0.014).applyEuler(pose.rot);
      bar.position.copy(pose.pos).add(local);
      bar.quaternion.copy(faceQuat);
      bar.visible = true;
      const mat = bar.material as THREE.MeshBasicMaterial;
      if (info.missing === 1) {
        mat.color.set("#fff0b8");
        mat.opacity = 0.26 + pulse * 0.16;
      } else {
        mat.color.set(FACE_BY_ID[sim.focus].hex).lerp(new THREE.Color("#ffffff"), 0.35);
        mat.opacity = 0.12 + pulse * 0.06;
      }

      if (info.missing === 1) {
        for (const col of info.emptyCols) {
          const marker = this.nearGapMarkers[markerIdx++];
          if (!marker) break;
          this.placePlaneOnFace(pose, faceQuat, col, y, 0.036, CELL_SIZE * 0.98, CELL_SIZE * 0.98);
          marker.position.copy(this.dummy.position);
          marker.quaternion.copy(this.dummy.quaternion);
          marker.scale.set(CELL_SIZE * 0.98, CELL_SIZE * 0.98, 1);
          marker.visible = true;
          const mMat = marker.material as THREE.MeshBasicMaterial;
          mMat.color.set("#fff3b8");
          mMat.opacity = 0.8 + pulse * 0.2;
        }
      }
    }
    for (; markerIdx < this.nearGapMarkers.length; markerIdx++) {
      this.nearGapMarkers[markerIdx]!.visible = false;
    }
  }

  private syncClearFlash(sim: FacetfallSim, dt: number): void {
    const flash = this.clearFlash;
    for (const bar of this.flashBars) bar.visible = false;
    if (!flash) return;
    flash.t += dt;
    if (!flash.burstFired && flash.t >= flash.dur * 0.35) {
      this.spawnBurst(flash.face, sim, flash.cells);
      flash.burstFired = true;
    }
    if (flash.t >= flash.dur) {
      this.clearFlash = null;
      return;
    }
    const pose = FACE_POSE[flash.face];
    const faceQuat = new THREE.Quaternion().setFromEuler(pose.rot);
    const u = flash.t / flash.dur;
    const envelope = u < 0.3 ? u / 0.3 : Math.max(0, 1 - (u - 0.3) / 0.7);
    const stretch = 1 + u * 0.08;
    for (let idx = 0; idx < flash.rows.length; idx++) {
      const row = flash.rows[idx]!;
      const bar = this.flashBars[idx];
      if (!bar) break;
      const ly = WELL_H / 2 - (row + 0.5) * CELL_PITCH;
      const local = new THREE.Vector3(0, ly, 0.072).applyEuler(pose.rot);
      bar.position.copy(pose.pos).add(local);
      bar.quaternion.copy(faceQuat);
      bar.scale.set(stretch, 0.85 + envelope * 0.55, 1);
      bar.visible = true;
      const mat = bar.material as THREE.MeshBasicMaterial;
      mat.color.set("#ffffff").lerp(new THREE.Color(FACE_BY_ID[flash.face].hex), u * 0.45);
      mat.opacity = 0.92 * envelope;
    }
  }

  private settleCube(dt: number): void {
    if (this.reducedMotion || dt > 0.25) {
      this.cube.quaternion.copy(this.targetQuat);
      this.spin.set(0, 0, 0);
      return;
    }
    let left = dt;
    while (left > 1e-4) {
      const h = Math.min(left, 1 / 60);
      this.integrateCube(h);
      left -= h;
    }
  }

  private integrateCube(dt: number): void {
    const delta = this.targetQuat.clone().multiply(this.cube.quaternion.clone().invert());
    if (delta.w < 0) {
      delta.x *= -1;
      delta.y *= -1;
      delta.z *= -1;
      delta.w *= -1;
    }
    const angle = 2 * Math.acos(Math.min(1, Math.abs(delta.w)));
    const s = Math.sqrt(Math.max(1e-8, 1 - delta.w * delta.w));
    const axis = angle < 1e-4 ? new THREE.Vector3() : new THREE.Vector3(delta.x / s, delta.y / s, delta.z / s);
    const accel = axis.multiplyScalar(angle * 42).addScaledVector(this.spin, -8.2);
    this.spin.addScaledVector(accel, dt);
    const step = this.spin.length() * dt;
    if (step > 1e-5) {
      const dq = new THREE.Quaternion().setFromAxisAngle(this.spin.clone().normalize(), Math.min(step, 0.28));
      this.cube.quaternion.premultiply(dq).normalize();
    }
    if (angle < 0.0015 && this.spin.length() < 0.015) this.cube.quaternion.copy(this.targetQuat);
  }

  private tweenShard(id: FaceId, x: number, y: number, dt: number, piece: string): { x: number; y: number } {
    const vis = advanceShardTween(this.shardVis.get(id), x, y, dt, piece, this.reducedMotion);
    this.shardVis.set(id, vis);
    return vis;
  }

  private stepLandAnim(dt: number): void {
    this.landPose.clear();
    const anim = this.landAnim;
    if (!anim) return;
    if (this.reducedMotion || dt > 0.25) {
      this.landAnim = null;
      this.squash = 1;
      this.squashAge = 0;
      return;
    }
    anim.t = Math.min(1, anim.t + dt / anim.dur);
    const ease = 1 - (1 - anim.t) ** 3;
    for (const cell of anim.cells) {
      this.landPose.set(`${anim.face}:${cell.x}:${cell.y}`, {
        x: cell.fromX + (cell.x - cell.fromX) * ease,
        y: cell.fromY + (cell.y - cell.fromY) * ease,
      });
    }
    if (anim.t >= 1) {
      this.landAnim = null;
      this.landPose.clear();
      this.squash = 1;
      this.squashAge = 0;
    }
  }

  private landingSquash(): number {
    if (this.reducedMotion || this.squashAge >= 0.25) return 0;
    if (this.squashAge < 0.05) return 1;
    const u = (this.squashAge - 0.05) / 0.2;
    const spring = Math.exp(-u * 2.15) * (0.5 + 0.5 * Math.cos(u * Math.PI));
    return Math.max(0, spring);
  }

  private cubeGeometry(rich: boolean): THREE.BufferGeometry {
    return rich ? new RoundedBoxGeometry(1.12, 1.12, 1.12, 8, 0.14) : new THREE.BoxGeometry(1.12, 1.12, 1.12);
  }

  private rebuildGlass(budget: QualityBudget): void {
    const rich = richGlass(budget);
    const ultra = budget.id === "ultra" || budget.id === "high";
    const prevGlass = this.glass.material;
    const prevGeo = this.glass.geometry;
    this.glass.geometry = this.cubeGeometry(rich);
    this.glass.material = cubeGlassMaterial(budget);
    prevGeo.dispose();
    if (Array.isArray(prevGlass)) prevGlass.forEach((mat) => mat.dispose());
    else prevGlass.dispose();
    this.rimShell.visible = !rich;
    this.frame.visible = true;
    const prevCells = this.cells.material;
    const prevShards = this.shards.material;
    this.cells.material = shardGlassMaterial(budget, false);
    this.shards.material = shardGlassMaterial(budget, true);
    this.cells.castShadow = ultra;
    this.cells.receiveShadow = ultra;
    this.shards.castShadow = ultra;
    if (Array.isArray(prevCells)) prevCells.forEach((mat) => mat.dispose());
    else prevCells.dispose();
    if (Array.isArray(prevShards)) prevShards.forEach((mat) => mat.dispose());
    else prevShards.dispose();
    if (this.caustic) (this.caustic.material as THREE.MeshBasicMaterial).opacity = rich ? 0.42 : 0.22;
  }

  private syncEdgeGlow(sim: FacetfallSim): void {
    const pose = FACE_POSE[sim.focus];
    const left = edgeReady(sim, "left");
    const right = edgeReady(sim, "right");
    const flags = [left, right];
    for (let i = 0; i < this.edgeGlow.length; i++) {
      const glow = this.edgeGlow[i]!;
      const side = i === 0 ? -1 : 1;
      glow.position.copy(pose.pos);
      glow.quaternion.setFromEuler(pose.rot);
      const local = new THREE.Vector3(side * (WELL_W / 2 + 0.045), 0, 0.03).applyEuler(pose.rot);
      glow.position.add(local);
      const mat = glow.material as THREE.MeshBasicMaterial;
      mat.opacity = flags[i] ? 0.78 + Math.sin(sim.time * 3.2) * 0.14 : 0;
    }
  }

  private syncDangerEdges(sim: FacetfallSim): void {
    const edges: readonly EdgeId[] = ["left", "right", "top", "bottom"];
    const threatened = FACE_IDS.filter(
      (id) => id !== sim.focus && sim.faces[id].unlocked && sim.faces[id].pressure >= RULES.warnPressure,
    );
    const edgePressure: Record<EdgeId, number> = { left: 0, right: 0, top: 0, bottom: 0 };
    if (!this.sculpture && threatened.length > 0) {
      for (const faceId of threatened) {
        const p = sim.faces[faceId].pressure;
        let matched = false;
        for (const edge of edges) {
          if (linkOf(sim.focus, edge).face === faceId) {
            edgePressure[edge] = Math.max(edgePressure[edge], p);
            matched = true;
          }
        }
        // Opposite face: gently flash all 4 edges so player still notices the rear danger.
        if (!matched) {
          for (const edge of edges) edgePressure[edge] = Math.max(edgePressure[edge], p * 0.85);
        }
      }
    }
    const pose = FACE_POSE[sim.focus];
    const offsets: readonly [number, number][] = [
      [-(WELL_W / 2 + 0.052), 0],
      [WELL_W / 2 + 0.052, 0],
      [0, WELL_H / 2 + 0.052],
      [0, -(WELL_H / 2 + 0.052)],
    ];
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i]!;
      const bar = this.dangerEdgeBars[i]!;
      const p = edgePressure[edge];
      if (p <= 0) {
        bar.visible = false;
        continue;
      }
      const [ox, oy] = offsets[i]!;
      const local = new THREE.Vector3(ox, oy, 0.052).applyEuler(pose.rot);
      bar.position.copy(pose.pos).add(local);
      bar.quaternion.setFromEuler(pose.rot);
      bar.visible = true;
      const pulse = this.reducedMotion ? 0.78 : (Math.sin(sim.time * (7.5 + p * 5.0)) + 1) * 0.5;
      const mat = bar.material as THREE.MeshBasicMaterial;
      mat.color.set(p >= RULES.dangerPressure ? "#ff3b2f" : "#ff8844");
      mat.opacity = 0.34 + pulse * 0.58;
    }
  }

  private drawArc(dt: number): void {
    if (!this.arc) return;
    this.arc.t += dt / 0.42;
    if (this.arc.t >= 1) {
      this.arc = null;
      if (this.arcMesh) this.arcMesh.visible = false;
      return;
    }
    const from = FACE_POSE[this.arc.from].pos;
    const to = FACE_POSE[this.arc.to].pos;
    const mid = from.clone().add(to).multiplyScalar(0.5).multiplyScalar(1.18);
    const t = this.arc.t;
    const p = from.clone().multiplyScalar((1 - t) * (1 - t)).add(mid.clone().multiplyScalar(2 * (1 - t) * t)).add(to.clone().multiplyScalar(t * t));
    if (!this.arcMesh) {
      this.arcMesh = new THREE.Mesh(
        crystalGeometry(),
        new THREE.MeshBasicMaterial({ color: "#d7fbff", transparent: true, opacity: 0.7, depthWrite: false }),
      );
      this.cube.add(this.arcMesh);
    }
    this.arcMesh.visible = true;
    this.arcMesh.position.copy(p);
    this.arcMesh.scale.setScalar(0.07);
    (this.arcMesh.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - t);
    if (this.arc.t >= 1) this.arcMesh.visible = false;
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.post.render(renderer, this.scene, this.camera);
  }

  dispose(): void {
    this.post.dispose();
    this.envMap?.dispose();
    this.causticMap?.dispose();
    this.causticMap = null;
    this.ghostMap.dispose();
    this.gapMap.dispose();
    this.guideMap.dispose();
    this.borderMap.dispose();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      const disposeMat = (m: THREE.Material) => {
        if ("map" in m && m.map instanceof THREE.Texture) m.map.dispose();
        m.dispose();
      };
      if (Array.isArray(mat)) mat.forEach(disposeMat);
      else if (mat) disposeMat(mat);
    });
  }

  private focusQuat(face: FaceId): THREE.Quaternion {
    const pose = FACE_POSE[face];
    this.faceQuat.setFromEuler(pose.rot);
    const upright = this.faceQuat.clone().invert();
    const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06, 0.1, 0, "YXZ"));
    return tilt.multiply(upright);
  }

  private faceFacing(id: FaceId, camDir: THREE.Vector3): number {
    const normal = new THREE.Vector3(0, 0, 1).applyEuler(FACE_POSE[id].rot).applyQuaternion(this.cube.quaternion);
    return -normal.dot(camDir);
  }

  private applyCinematic(dt: number): void {
    this.cinematicTime += dt;
    const t = this.cinematicTime;
    const yaw = t < 8 ? t * 0.08 : t < 18 ? 0.64 + (t - 8) * 0.18 : 2.44 + (t - 18) * 0.12;
    const pitch = 0.18 + Math.sin(t * 0.35) * 0.08;
    this.targetQuat.setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
    const z = t < 6 ? 4.4 - t * 0.12 : t > 30 ? 3.4 + (t - 30) * 0.08 : 3.55;
    this.camera.position.set(Math.sin(t * 0.2) * 0.25, 0.32 + Math.sin(t * 0.15) * 0.08, z);
    this.camera.lookAt(0, 0, 0);
  }

  private spawnBurst(face: FaceId, sim: FacetfallSim, cells?: readonly (readonly [number, number])[]): void {
    const pose = FACE_POSE[face];
    const shards =
      cells && cells.length > 0
        ? cells
        : Array.from({ length: RULES.cols }, (_, x) => [x, RULES.rows - 1] as [number, number]);
    for (let n = 0; n < shards.length; n++) {
      const [x, y] = shards[n]!;
      const mesh =
        this.bursts[n]?.mesh ??
        new THREE.Mesh(
          this.burstGeo,
          new THREE.MeshBasicMaterial({
            color: FACE_BY_ID[face].hex,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
      if (!this.bursts[n]) {
        this.cube.add(mesh);
        this.bursts.push({ mesh, life: 0, maxLife: 0.34, vel: new THREE.Vector3(), base: new THREE.Vector3(1, 1, 1) });
      }
      const burst = this.bursts[n]!;
      const life = 0.28 + hash(n + 11) * 0.18;
      this.placeOnFace(pose, x, y, 0.075, 0.88);
      burst.mesh.position.copy(this.dummy.position);
      burst.mesh.quaternion.copy(this.dummy.quaternion);
      burst.mesh.scale.copy(this.dummy.scale);
      burst.base.copy(this.dummy.scale);
      burst.life = life;
      burst.maxLife = life;
      burst.vel.set((hash(n + sim.time) - 0.5) * 0.42, 0.2 + hash(n + 3) * 0.24, 0.22);
      burst.mesh.visible = true;
      const burstMat = burst.mesh.material as THREE.MeshBasicMaterial;
      burstMat.color.set(FACE_BY_ID[face].hex).lerp(new THREE.Color("#ffffff"), 0.35);
      burstMat.opacity = 0.72;
    }
    for (let n = shards.length; n < this.bursts.length; n++) {
      const burst = this.bursts[n]!;
      burst.life = 0;
      burst.mesh.visible = false;
    }
  }

  private aimBeams(source: FaceId): void {
    const from = FACE_POSE[source].pos;
    let i = 0;
    for (const id of FACE_IDS) {
      if (id === source) continue;
      const to = FACE_POSE[id].pos;
      const beam = this.beams[i];
      if (!beam) break;
      const mid = from.clone().add(to).multiplyScalar(0.5);
      beam.position.copy(mid);
      beam.scale.set(1, from.distanceTo(to), 1);
      beam.lookAt(to);
      beam.rotateX(Math.PI / 2);
      (beam.material as THREE.MeshBasicMaterial).opacity = 0.85;
      i++;
      if (i >= this.beams.length) break;
    }
  }

  private placeOnFace(
    pose: { pos: THREE.Vector3; rot: THREE.Euler },
    x: number,
    y: number,
    depth: number,
    scale: number,
    squash = 0,
    lift = 0,
  ): void {
    const lx = (x + 0.5) * CELL_PITCH - WELL_W / 2;
    const ly = WELL_H / 2 - (y + 0.5) * CELL_PITCH + lift;
    this.dummy.position.set(lx, ly, depth);
    this.dummy.rotation.set(0, 0, 0);
    const size = CELL_SIZE * scale;
    const wide = 1 + squash * 0.08;
    const flat = 1 - squash * 0.1;
    this.dummy.scale.set(size * wide, size * flat, size);
    this.dummy.updateMatrix();
    const face = new THREE.Matrix4().compose(pose.pos, new THREE.Quaternion().setFromEuler(pose.rot), new THREE.Vector3(1, 1, 1));
    this.dummy.matrix.premultiply(face);
    this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale);
    this.dummy.updateMatrix();
  }

  private placePlaneOnFace(
    pose: { pos: THREE.Vector3; rot: THREE.Euler },
    faceQuat: THREE.Quaternion,
    x: number,
    y: number,
    depth: number,
    w: number,
    h: number,
  ): void {
    const lx = (x + 0.5) * CELL_PITCH - WELL_W / 2;
    const ly = WELL_H / 2 - (y + 0.5) * CELL_PITCH;
    const local = new THREE.Vector3(lx, ly, depth).applyEuler(pose.rot);
    this.dummy.position.copy(pose.pos).add(local);
    this.dummy.quaternion.copy(faceQuat);
    this.dummy.scale.set(w, h, 1);
    this.dummy.updateMatrix();
  }
}

function wellGridTexture(id: FaceId): THREE.CanvasTexture {
  const cellPx = 64;
  const w = RULES.cols * cellPx;
  const h = RULES.rows * cellPx;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);

  // Alternating faint row tint makes horizontal scanning immediate.
  for (let r = 0; r < RULES.rows; r++) {
    ctx.fillStyle = r % 2 === 0 ? "rgba(210, 236, 255, 0.032)" : "rgba(12, 26, 40, 0.03)";
    ctx.fillRect(0, r * cellPx, w, cellPx);
  }

  // Subtle column lines and clearer horizontal row lines.
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(196, 230, 250, 0.16)";
  for (let c = 1; c < RULES.cols; c++) {
    const x = c * cellPx;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  for (let r = 1; r < RULES.rows; r++) {
    const y = r * cellPx;
    ctx.strokeStyle = r % 4 === 0 ? "rgba(220, 244, 255, 0.30)" : "rgba(196, 230, 250, 0.21)";
    ctx.lineWidth = r % 4 === 0 ? 2.2 : 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Crisp outer glass bezel around the well plus subtle floor column ticks.
  ctx.strokeStyle = FACE_BY_ID[id].hex;
  ctx.globalAlpha = 0.52;
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, w - 5, h - 5);

  ctx.globalAlpha = 0.34;
  ctx.fillStyle = FACE_BY_ID[id].hex;
  for (let c = 0; c < RULES.cols; c++) {
    ctx.fillRect(c * cellPx + cellPx * 0.38, h - 8, cellPx * 0.24, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function ghostFrameTexture(): THREE.CanvasTexture {
  const s = 128;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(8, 8, s - 16, s - 16);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, s - 16, s - 16);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function gapMarkerTexture(): THREE.CanvasTexture {
  const s = 128;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, s, s);
  ctx.setLineDash([16, 10]);
  ctx.strokeStyle = "rgba(255, 244, 184, 0.95)";
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, s - 20, s - 20);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function columnGuideTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.04)");
  grad.addColorStop(0.75, "rgba(255, 255, 255, 0.22)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0.34)");
  ctx.fillStyle = grad;
  ctx.fillRect(6, 0, w - 12, h);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(6, h);
  ctx.moveTo(w - 6, 0);
  ctx.lineTo(w - 6, h);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function faceBorderTexture(): THREE.CanvasTexture {
  const s = 256;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, s, s);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.lineWidth = 18;
  ctx.strokeRect(10, 10, s - 20, s - 20);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.96)";
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, s - 20, s - 20);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function refractionSky(): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  const sky = ctx.createLinearGradient(0, 0, 0, 1024);
  sky.addColorStop(0, "#0a1c30");
  sky.addColorStop(0.5, "#16344c");
  sky.addColorStop(1, "#0b1824");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 16; i++) {
    const x = hash(i + 3) * 1024;
    const y = hash(i + 19) * 1024;
    const r = 70 + hash(i + 41) * 180;
    const glow = ctx.createRadialGradient(x, y, 6, x, y, r);
    const hue = i % 3 === 0 ? "90, 170, 220" : i % 3 === 1 ? "196, 128, 72" : "88, 96, 168";
    glow.addColorStop(0, `rgba(${hue}, 0.62)`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(182, 222, 248, 0.42)";
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(20, 430);
  ctx.bezierCurveTo(260, 360, 520, 560, 1000, 470);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 206, 140, 0.42)";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(30, 690);
  ctx.bezierCurveTo(300, 610, 640, 790, 1000, 680);
  ctx.stroke();
  ctx.strokeStyle = "rgba(168, 206, 255, 0.36)";
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(40, 250);
  ctx.bezierCurveTo(280, 180, 620, 340, 980, 220);
  ctx.stroke();
  for (let i = 0; i < 180; i++) {
    const x = 24 + hash(i + 4) * 976;
    const y = 24 + hash(i + 21) * 976;
    const r = (i % 9 === 0 ? 3.2 : 1.5) + hash(i + 8) * 1.9;
    ctx.fillStyle = i % 5 === 0 ? "rgba(255, 226, 164, 0.9)" : "rgba(226, 240, 252, 0.9)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(9.2, 9.2), new THREE.MeshBasicMaterial({ map, transparent: false }));
}

function softField(inner: string, outer: string, width: number, height: number): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const glow = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  glow.addColorStop(0, inner);
  glow.addColorStop(0.42, inner);
  glow.addColorStop(1, "rgba(7, 16, 24, 0)");
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);
  void outer;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
}

function motifTexture(id: FaceId): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = FACE_BY_ID[id].hex;
  ctx.fillStyle = FACE_BY_ID[id].hex;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 6;
  ctx.translate(128, 128);
  if (id === "dawn") {
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(0, -92);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === "tide") {
    for (let y = -60; y <= 60; y += 30) {
      ctx.beginPath();
      for (let x = -90; x <= 90; x += 6) ctx.lineTo(x, y + Math.sin(x * 0.08) * 10);
      ctx.stroke();
    }
  } else if (id === "ember") {
    ctx.beginPath();
    ctx.moveTo(0, 70);
    ctx.quadraticCurveTo(50, 10, 0, -80);
    ctx.quadraticCurveTo(-50, 10, 0, 70);
    ctx.fill();
  } else if (id === "grove") {
    ctx.beginPath();
    ctx.ellipse(0, 0, 36, 70, 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === "dusk") {
    ctx.beginPath();
    ctx.arc(0, 0, 54, 0.4, Math.PI * 1.7);
    ctx.arc(18, -8, 40, Math.PI * 1.6, 0.5, true);
    ctx.fill();
  } else {
    for (let i = 0; i < 5; i++) {
      ctx.rotate((Math.PI * 2) / 5);
      ctx.beginPath();
      ctx.moveTo(0, -70);
      ctx.lineTo(12, -18);
      ctx.lineTo(-12, -18);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function nebulaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#071422");
  sky.addColorStop(0.45, "#10263a");
  sky.addColorStop(1, "#081018");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 18; i++) {
    const x = hash(i + 3) * 1024;
    const y = hash(i + 19) * 512;
    const r = 40 + hash(i + 41) * 120;
    const glow = ctx.createRadialGradient(x, y, 4, x, y, r);
    const hue = i % 3 === 0 ? "90, 170, 220" : i % 3 === 1 ? "180, 120, 70" : "80, 90, 160";
    glow.addColorStop(0, `rgba(${hue}, 0.28)`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}
