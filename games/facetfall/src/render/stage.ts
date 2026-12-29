import type { AdaptiveView, QualityBudget } from "@demos/quality";
import * as THREE from "three";
import { FACE_BY_ID, FACE_IDS, RULES, SHARD_BY_ID, type FaceId } from "../content/index.ts";
import { edgeReady, ghostLanding, occupies, type FacetfallSim } from "../world/index.ts";
import { bevelBarGeometry, crystalGeometry } from "./crystal.ts";
import { causticTexture, cubeGlassMaterial, fakeGlassMaterial, paintCaustics, richGlass, shardGlassMaterial } from "./glass.ts";
import { FacetfallPost } from "./post.ts";

const FACE_POSE: Record<FaceId, { pos: THREE.Vector3; rot: THREE.Euler }> = {
  dawn: { pos: new THREE.Vector3(0, 0, 0.51), rot: new THREE.Euler(0, 0, 0) },
  grove: { pos: new THREE.Vector3(0, 0, -0.51), rot: new THREE.Euler(0, Math.PI, 0) },
  tide: { pos: new THREE.Vector3(0.51, 0, 0), rot: new THREE.Euler(0, Math.PI / 2, 0) },
  ember: { pos: new THREE.Vector3(-0.51, 0, 0), rot: new THREE.Euler(0, -Math.PI / 2, 0) },
  dusk: { pos: new THREE.Vector3(0, 0.51, 0), rot: new THREE.Euler(-Math.PI / 2, 0, 0) },
  void: { pos: new THREE.Vector3(0, -0.51, 0), rot: new THREE.Euler(Math.PI / 2, 0, 0) },
};

const WELL_W = 0.985;
const WELL_H = 0.985;
const PITCH_X = WELL_W / RULES.cols;
const PITCH_Y = WELL_H / RULES.rows;
const CELL_X = PITCH_X * 0.86;
const CELL_Y = PITCH_Y * 0.86;
const CELL_Z = Math.min(CELL_X, CELL_Y) * 0.72;

interface Burst {
  mesh: THREE.Mesh;
  life: number;
  vel: THREE.Vector3;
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
  private readonly cells: THREE.InstancedMesh;
  private readonly shards: THREE.InstancedMesh;
  private readonly ghosts: THREE.InstancedMesh;
  private readonly rings: THREE.Mesh[] = [];
  private readonly wells: THREE.Mesh[] = [];
  private readonly plates: THREE.Mesh[] = [];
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
  private readonly shardVis = new Map<FaceId, { x: number; y: number; vx: number; vy: number; piece: string }>();
  private squash = 0;
  private arc: { from: FaceId; to: FaceId; t: number } | null = null;
  private caustic: THREE.Mesh | null = null;
  private causticMap: THREE.CanvasTexture | null = null;
  private readonly edgeGlow: THREE.Mesh[] = [];
  private arcMesh: THREE.Mesh | null = null;
  private lockCells = new Set<string>();
  private pendingLock = new Set<string>();
  budget: QualityBudget;
  private readonly post = new FacetfallPost();
  private envMap: THREE.Texture | null = null;
  private glass: THREE.Mesh;
  private frame: THREE.Group;
  private key: THREE.DirectionalLight;
  private width = 1280;
  private height = 720;
  private pixelRatio = 1;
  private postReady = false;

  constructor(budget: QualityBudget, renderer?: THREE.WebGLRenderer) {
    this.budget = budget;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40 * budget.farScale);
    this.camera.position.set(0.02, 0.38, 3.55);
    this.camera.lookAt(0, 0, 0);
    this.scene.background = new THREE.Color("#071018");
    this.scene.fog = new THREE.FogExp2("#071018", 0.012 * budget.fogDensityScale);

    const hemi = new THREE.HemisphereLight("#d7ecff", "#24180f", 0.38);
    this.key = new THREE.DirectionalLight("#ffe2b0", 2.7);
    this.key.position.set(2.8, 3.8, 2.4);
    this.key.castShadow = budget.id !== "low";
    this.key.shadow.mapSize.set(budget.shadowMapSize, budget.shadowMapSize);
    this.key.shadow.camera.near = 0.5;
    this.key.shadow.camera.far = 12;
    this.key.shadow.camera.left = -2.4;
    this.key.shadow.camera.right = 2.4;
    this.key.shadow.camera.top = 2.4;
    this.key.shadow.camera.bottom = -2.4;
    this.key.shadow.bias = -0.0008;
    const rim = new THREE.DirectionalLight("#8fe4ff", 2.15);
    rim.position.set(-2.8, 1.1, -2.2);
    const fill = new THREE.PointLight("#f0b429", 0.55, 8, 2);
    fill.position.set(0.2, 0.4, 2.4);
    const causticA = new THREE.PointLight("#9fe7ff", 2.1, 4.6, 2);
    causticA.position.set(0.7, 0.55, 0.9);
    const causticB = new THREE.PointLight("#ffd27a", 1.35, 3.8, 2);
    causticB.position.set(-0.65, -0.4, 0.85);
    this.scene.add(hemi, this.key, rim, fill, causticA, causticB, this.cube);

    if (renderer) this.bindEnvironment(renderer);

    const ultra = budget.id === "ultra" || budget.id === "high";
    const rich = richGlass(budget);
    this.glass = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.12, 1.12), cubeGlassMaterial(budget));
    this.glass.renderOrder = 2;
    this.cube.add(this.glass);

    const rimShell = new THREE.Mesh(new THREE.BoxGeometry(1.148, 1.148, 1.148), fakeGlassMaterial("#f2fbff", 0.09));
    rimShell.renderOrder = 3;
    this.cube.add(rimShell);

    const occluder = new THREE.Mesh(
      new THREE.BoxGeometry(0.97, 0.97, 0.97),
      new THREE.MeshBasicMaterial({ color: "#071018", transparent: true, opacity: 0.015, depthWrite: false }),
    );
    this.cube.add(occluder);

    this.causticMap = causticTexture();
    this.caustic = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 1.6),
      new THREE.MeshBasicMaterial({
        map: this.causticMap,
        transparent: true,
        opacity: rich ? 0.78 : 0.28,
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
      color: ultra ? "#d9f3ff" : "#c5d4de",
      metalness: ultra ? 0.08 : 0.18,
      roughness: ultra ? 0.06 : 0.34,
      transmission: ultra ? 0.62 : 0,
      thickness: ultra ? 0.12 : 0,
      ior: 1.45,
      clearcoat: ultra ? 1 : 0.2,
      emissive: ultra ? "#9fe7ff" : "#8aa8b8",
      emissiveIntensity: ultra ? 0.22 : 0.04,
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
    this.cube.add(this.frame);

    const cellGeo = crystalGeometry();
    this.cells = new THREE.InstancedMesh(cellGeo, shardGlassMaterial(budget, false), 6 * RULES.cols * RULES.rows);
    this.cells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cells.castShadow = ultra;
    this.cells.receiveShadow = ultra;
    this.shards = new THREE.InstancedMesh(cellGeo, shardGlassMaterial(budget, true), 48);
    this.ghosts = new THREE.InstancedMesh(
      cellGeo,
      new THREE.MeshBasicMaterial({ color: "#d7fbff", transparent: true, opacity: 0.22, depthWrite: false }),
      16,
    );
    this.cells.renderOrder = 6;
    this.shards.renderOrder = 7;
    this.ghosts.renderOrder = 8;
    this.cube.add(this.cells, this.shards, this.ghosts);

    for (const id of FACE_IDS) {
      const pose = FACE_POSE[id];
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.11, 0.012, 8, 28),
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
        new THREE.PlaneGeometry(0.995, 0.995),
        new THREE.MeshStandardMaterial({
          map: motifTexture(id),
          color: FACE_BY_ID[id].hex,
          transparent: true,
          opacity: 0.22,
          side: THREE.FrontSide,
          roughness: 0.38,
          depthWrite: false,
        }),
      );
      plate.position.copy(pose.pos).multiplyScalar(0.992);
      plate.rotation.copy(pose.rot);
      plate.renderOrder = 5;
      this.plates.push(plate);
      this.cube.add(plate);

      const well = new THREE.Mesh(
        new THREE.PlaneGeometry(WELL_W, WELL_H),
        new THREE.MeshStandardMaterial({
          color: "#0d1c2c",
          roughness: 0.82,
          metalness: 0.02,
          transparent: true,
          opacity: 0.72,
          side: THREE.FrontSide,
          depthWrite: false,
        }),
      );
      well.position.copy(pose.pos).multiplyScalar(0.978);
      well.rotation.copy(pose.rot);
      well.renderOrder = 4;
      this.wells.push(well);
      this.cube.add(well);
    }

    for (const side of [-1, 1]) {
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.055, 0.94),
        new THREE.MeshBasicMaterial({ color: "#b8f4ff", transparent: true, opacity: 0, depthWrite: false }),
      );
      glow.position.set(side * 0.5, 0, 0.02);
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

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 48),
      new THREE.ShadowMaterial({ opacity: 0.28 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.15;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const stars = new THREE.BufferGeometry();
    const count = Math.round(520 * budget.particleScale);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (hash(i) - 0.5) * 18;
      pos[i * 3 + 1] = (hash(i + 99) - 0.5) * 12;
      pos[i * 3 + 2] = (hash(i + 17) - 0.5) * 18;
    }
    stars.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: "#d7ecff", size: 0.026 })));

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
    const studio = new THREE.Scene();
    studio.add(new THREE.HemisphereLight("#f4fbff", "#1a120c", 0.4));
    const panel = (color: string, x: number, y: number, z: number, w: number, h: number) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color }));
      mesh.position.set(x, y, z);
      mesh.lookAt(0, 0, 0);
      studio.add(mesh);
    };
    panel("#fff6e4", 4, 3, 2, 3.2, 2.2);
    panel("#9fe7ff", -4, 1.2, -1, 2.6, 3.4);
    panel("#ffd2a1", 0, -3, 2, 4, 1.4);
    this.envMap = pmrem.fromScene(studio, 0.02).texture;
    this.scene.environment = this.envMap;
    pmrem.dispose();
    studio.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material;
      if (mat && !Array.isArray(mat)) mat.dispose();
    });
    renderer.shadowMap.enabled = this.budget.id !== "low";
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = this.budget.id === "ultra" ? 1.02 : 1;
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
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = 0.022 * budget.fogDensityScale * view.fogScale;
    this.key.castShadow = budget.id !== "low";
    renderer.shadowMap.enabled = this.key.castShadow;
    if (changed) this.post.configure(renderer, this.scene, this.camera, budget, this.width, this.height);
    this.post.resize(this.width, this.height, floored);
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.camera.aspect = width / Math.max(1, height);
    const portrait = this.camera.aspect < 0.8;
    const landscapeShort = height < 460 && this.camera.aspect > 1.4;
    const shortPortrait = portrait && height < 720;
    const z = portrait ? (shortPortrait ? 7.2 : 7.15) : landscapeShort ? 2.22 : 2.92;
    this.camera.position.set(portrait ? 0.42 : 0.68, portrait ? 0.36 : landscapeShort ? 0.22 : 0.34, z);
    this.camera.position.x = portrait && shortPortrait ? 0.28 : this.camera.position.x;
    this.camera.lookAt(0, portrait ? (shortPortrait ? -0.55 : -0.66) : landscapeShort ? 0.0 : 0.02, 0);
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

  pulse(kind: "clear" | "affinity" | "unlock" | "ring" | "cube" | "lock" | "edge", sim: FacetfallSim, face?: FaceId): void {
    this.vfxLife = kind === "cube" || kind === "ring" ? 1.1 : 0.7;
    if (kind === "unlock") this.unlockFlash = 1;
    if (kind === "lock" && face) {
      this.squash = 1;
      this.lockCells = new Set(this.pendingLock);
    }
    if (kind === "clear" && face) this.spawnBurst(face, sim);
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
    this.squash = Math.max(0, this.squash - dt * 1.55);

    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);

    let i = 0;
    for (const id of FACE_IDS) {
      const face = sim.faces[id];
      const pose = FACE_POSE[id];
      const facing = this.faceFacing(id, camDir);
      const back = !this.sculpture && facing < 0.12;
      for (let y = 0; y < RULES.rows; y++) {
        for (let x = 0; x < RULES.cols; x++) {
          const locked = face.grid[y]![x];
          const sideMud = !this.sculpture && id !== sim.focus && facing > -0.12 && facing < 0.28;
          const visible = Boolean(locked) && face.unlocked && !sideMud;
          const land = this.squash > 0 && this.lockCells.has(`${id}:${x}:${y}`) ? this.squash : 0;
          this.placeOnFace(pose, x, y, visible ? 0.03 : 0.01, visible ? (back ? 0.9 : 1) : 0.0001, land, land * 0.045);
          this.cells.setMatrixAt(i, this.dummy.matrix);
          if (locked) this.color.set(FACE_BY_ID[locked.affinity].hex);
          else this.color.set("#101820");
          if (id === sim.focus && locked) this.color.offsetHSL(0, 0.04, 0.04);
          if (id !== sim.focus) {
            this.color.offsetHSL(0, -0.42, 0.04);
            this.color.multiplyScalar(0.26);
          }
          if (back && locked) {
            this.color.set("#9eb4c4");
            this.color.offsetHSL(0, -0.2, 0.08);
            this.color.multiplyScalar(0.62);
          }
          this.cells.setColorAt(i, this.color);
          i++;
        }
      }
      const ring = this.rings[FACE_IDS.indexOf(id)]!;
      const mat = ring.material as THREE.MeshBasicMaterial;
      const danger = face.pressure;
      mat.opacity = face.unlocked && facing > 0.22 && id !== sim.focus ? 0.28 + danger * 0.62 : 0;
      const ringScale = 0.72 + danger * 0.7;
      ring.scale.setScalar(ringScale);
      (ring.material as THREE.MeshBasicMaterial).color.set(danger > 0.72 ? "#ff6b4a" : FACE_BY_ID[id].hex);
      const well = this.wells[FACE_IDS.indexOf(id)]!;
      const wellMat = well.material as THREE.MeshStandardMaterial;
      wellMat.color.set(id === sim.focus ? "#102033" : "#0b141e");
      wellMat.opacity = id === sim.focus ? 0.26 : back ? 0.05 : 0.08;
      const plate = this.plates[FACE_IDS.indexOf(id)]!;
      (plate.material as THREE.MeshStandardMaterial).opacity = face.unlocked ? (id === sim.focus ? 0.28 : back ? 0.04 : 0.05) : 0.03;
    }
    this.cells.instanceMatrix.needsUpdate = true;
    if (this.cells.instanceColor) this.cells.instanceColor.needsUpdate = true;

    let g = 0;
    for (const id of FACE_IDS) {
      const face = sim.faces[id];
      if (!face.active) continue;
      const facing = this.faceFacing(id, camDir);
      if (id === sim.focus) {
        this.pendingLock.clear();
        for (const [x, y] of occupies(face.active)) this.pendingLock.add(`${id}:${x}:${y}`);
      }
      if (!this.sculpture && facing < -0.15) continue;
      if (!this.sculpture && id !== sim.focus && facing > -0.12 && facing < 0.28) continue;
      const pose = FACE_POSE[id];
      const def = SHARD_BY_ID[face.active.id]!;
      const vis = this.springShard(id, face.active.x, face.active.y, dt, face.active.id);
      const bob = this.reducedMotion ? 0 : Math.sin(sim.time * 6) * 0.004;
      const squash = id === sim.focus ? this.squash * 0.55 : 0;
      for (const [x, y] of occupies({ ...face.active, x: vis.x, y: vis.y })) {
        if (y < 0) continue;
        this.placeOnFace(pose, x, y, 0.045 + bob, 1, squash);
        this.shards.setMatrixAt(g, this.dummy.matrix);
        this.color.set(FACE_BY_ID[def.affinity].hex);
        this.color.offsetHSL(0, 0.08, 0.18);
        if (id !== sim.focus) {
          this.color.offsetHSL(0, -0.4, 0.02);
          this.color.multiplyScalar(0.3);
        }
        this.shards.setColorAt(g, this.color);
        g++;
      }
    }
    for (; g < 48; g++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.shards.setMatrixAt(g, this.dummy.matrix);
    }
    this.shards.instanceMatrix.needsUpdate = true;
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;

    let gh = 0;
    const focus = sim.faces[sim.focus];
    const ghost = ghostLanding(focus);
    if (ghost && !this.sculpture) {
      const pose = FACE_POSE[sim.focus];
      for (const [x, y] of occupies(ghost)) {
        if (y < 0) continue;
        this.placeOnFace(pose, x, y, 0.055, 1.02);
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
    this.syncEdgeGlow(sim);
    this.drawArc(dt);

    this.vfxLife = Math.max(0, this.vfxLife - dt);
    this.unlockFlash = Math.max(0, this.unlockFlash - dt);
    for (const beam of this.beams) {
      (beam.material as THREE.MeshBasicMaterial).opacity = this.vfxLife > 0 ? Math.min(0.85, this.vfxLife) : 0;
    }
    for (const burst of this.bursts) {
      burst.life -= dt;
      burst.vel.y -= dt * 0.55;
      burst.mesh.position.addScaledVector(burst.vel, dt);
      burst.mesh.scale.setScalar(Math.max(0.001, burst.life * 0.9));
      burst.mesh.visible = burst.life > 0;
      const burstMat = burst.mesh.material as THREE.MeshBasicMaterial;
      burstMat.opacity = Math.max(0, burst.life * 1.4);
    }
    const glassMat = this.glass.material as THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
    if ("emissiveIntensity" in glassMat) glassMat.emissiveIntensity = 0.04 + this.unlockFlash * 0.4;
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
    const accel = axis.multiplyScalar(angle * 22).addScaledVector(this.spin, -5.2);
    this.spin.addScaledVector(accel, dt);
    const step = this.spin.length() * dt;
    if (step > 1e-5) {
      const dq = new THREE.Quaternion().setFromAxisAngle(this.spin.clone().normalize(), Math.min(step, angle + 0.02));
      this.cube.quaternion.premultiply(dq).normalize();
    }
    if (angle < 0.002 && this.spin.length() < 0.02) this.cube.quaternion.copy(this.targetQuat);
  }

  private springShard(id: FaceId, x: number, y: number, dt: number, piece: string): { x: number; y: number } {
    let vis = this.shardVis.get(id);
    if (!vis || vis.piece !== piece || y < vis.y - 1.5) {
      vis = { x, y, vx: 0, vy: 0, piece };
      this.shardVis.set(id, vis);
    }
    if (this.reducedMotion || dt > 0.25) {
      vis.x = x;
      vis.y = y;
      vis.vx = 0;
      vis.vy = 0;
      return vis;
    }
    let left = dt;
    while (left > 1e-4) {
      const h = Math.min(left, 1 / 60);
      vis.vx += (x - vis.x) * 42 * h;
      vis.vy += (y - vis.y) * 36 * h;
      vis.vx *= Math.exp(-h * 6.5);
      vis.vy *= Math.exp(-h * 6);
      vis.x += vis.vx * h;
      vis.y += vis.vy * h;
      left -= h;
    }
    return vis;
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
      const local = new THREE.Vector3(side * 0.49, 0, 0.03).applyEuler(pose.rot);
      glow.position.add(local);
      const mat = glow.material as THREE.MeshBasicMaterial;
      mat.opacity = flags[i] ? 0.78 + Math.sin(sim.time * 3.2) * 0.1 : 0;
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
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  }

  private focusQuat(face: FaceId): THREE.Quaternion {
    const pose = FACE_POSE[face];
    this.faceQuat.setFromEuler(pose.rot);
    const upright = this.faceQuat.clone().invert();
    const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, 0.32, 0, "YXZ"));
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

  private spawnBurst(face: FaceId, sim: FacetfallSim): void {
    const pose = FACE_POSE[face];
    for (let n = 0; n < 10; n++) {
      const mesh =
        this.bursts[n]?.mesh ??
        new THREE.Mesh(
          crystalGeometry(),
          new THREE.MeshBasicMaterial({ color: FACE_BY_ID[face].hex, transparent: true, opacity: 0.9 }),
        );
      if (!this.bursts[n]) {
        this.cube.add(mesh);
        this.bursts.push({ mesh, life: 0, vel: new THREE.Vector3() });
      }
      const burst = this.bursts[n]!;
      this.placeOnFace(pose, n % RULES.cols, RULES.rows - 2, 0.08, 0.45);
      burst.mesh.position.copy(this.dummy.position);
      burst.mesh.quaternion.copy(this.dummy.quaternion);
      burst.life = 0.55;
      burst.vel.set((hash(n + sim.time) - 0.5) * 0.8, 0.4 + hash(n + 3) * 0.5, 0.3);
      burst.mesh.visible = true;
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
    const lx = (x + 0.5) * PITCH_X - WELL_W / 2;
    const ly = WELL_H / 2 - (y + 0.5) * PITCH_Y + lift;
    this.dummy.position.set(lx, ly, depth);
    this.dummy.rotation.set(0, 0, 0);
    const gem = Math.min(CELL_X, CELL_Y) * 0.94 * scale;
    const wide = 1 + squash * 0.62;
    const flat = 1 - squash * 0.58;
    this.dummy.scale.set(gem * wide, gem * flat, gem * 0.85 * wide);
    void CELL_Z;
    this.dummy.updateMatrix();
    const face = new THREE.Matrix4().compose(pose.pos, new THREE.Quaternion().setFromEuler(pose.rot), new THREE.Vector3(1, 1, 1));
    this.dummy.matrix.premultiply(face);
    this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale);
    this.dummy.updateMatrix();
  }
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
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
}

function motifTexture(id: FaceId): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = FACE_BY_ID[id].hex;
  ctx.fillStyle = FACE_BY_ID[id].hex;
  ctx.globalAlpha = 0.85;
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
