import type { AdaptiveView, QualityBudget } from "@demos/quality";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { FACE_BY_ID, FACE_IDS, RULES, SHARD_BY_ID, type FaceId } from "../content/index.ts";
import { ghostLanding, occupies, type FacetfallSim } from "../world/index.ts";
import { bevelBarGeometry, crystalGeometry } from "./crystal.ts";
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
    this.scene.fog = new THREE.FogExp2("#071018", 0.028 * budget.fogDensityScale);

    const hemi = new THREE.HemisphereLight("#cfe6ff", "#1a120c", 0.55);
    this.key = new THREE.DirectionalLight("#fff1d2", 1.85);
    this.key.position.set(2.4, 3.6, 3.2);
    this.key.castShadow = budget.id === "ultra" || budget.id === "high";
    this.key.shadow.mapSize.set(budget.shadowMapSize, budget.shadowMapSize);
    this.key.shadow.camera.near = 0.5;
    this.key.shadow.camera.far = 12;
    this.key.shadow.camera.left = -2.4;
    this.key.shadow.camera.right = 2.4;
    this.key.shadow.camera.top = 2.4;
    this.key.shadow.camera.bottom = -2.4;
    this.key.shadow.bias = -0.0008;
    const rim = new THREE.DirectionalLight("#7ad7ff", 1.15);
    rim.position.set(-2.6, 0.4, -1.6);
    const fill = new THREE.PointLight("#f0b429", 0.85, 8, 2);
    fill.position.set(0.4, 0.8, 2.2);
    const causticA = new THREE.PointLight("#9fe7ff", 1.6, 4.2, 2);
    causticA.position.set(0.7, 0.55, 0.9);
    const causticB = new THREE.PointLight("#ffd27a", 1.1, 3.8, 2);
    causticB.position.set(-0.65, -0.4, 0.85);
    this.scene.add(hemi, this.key, rim, fill, causticA, causticB, this.cube);

    if (renderer) this.bindEnvironment(renderer);

    const ultra = budget.id === "ultra" || budget.id === "high";
    this.glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 1.12, 1.12),
      ultra
        ? new THREE.MeshPhysicalMaterial({
            color: "#d7f1ff",
            metalness: 0,
            roughness: 0.02,
            transmission: 0.92,
            thickness: 0.32,
            ior: 1.48,
            attenuationColor: new THREE.Color("#7eb6d4"),
            attenuationDistance: 4.2,
            transparent: true,
            opacity: 1,
            clearcoat: 1,
            clearcoatRoughness: 0.03,
            envMapIntensity: 0.95,
            emissive: "#0b2233",
            emissiveIntensity: 0.03,
            depthWrite: false,
          })
        : new THREE.MeshStandardMaterial({
            color: "#6aa0c0",
            transparent: true,
            opacity: 0.12,
            roughness: 0.32,
            metalness: 0.08,
            depthWrite: false,
          }),
    );
    this.glass.renderOrder = 2;
    this.cube.add(this.glass);

    const occluder = new THREE.Mesh(
      new THREE.BoxGeometry(0.97, 0.97, 0.97),
      new THREE.MeshBasicMaterial({ color: "#05080e" }),
    );
    this.cube.add(occluder);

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
    this.cells = new THREE.InstancedMesh(
      cellGeo,
      ultra
        ? new THREE.MeshPhysicalMaterial({
            roughness: 0.16,
            metalness: 0.06,
            transmission: 0.28,
            thickness: 0.14,
            ior: 1.42,
            clearcoat: 0.85,
            emissive: "#9ec8e8",
            emissiveIntensity: 0.16,
            envMapIntensity: 1.15,
          })
        : new THREE.MeshStandardMaterial({
            roughness: 0.38,
            metalness: 0.1,
            emissive: "#ffffff",
            emissiveIntensity: 0.08,
            envMapIntensity: 0.4,
          }),
      6 * RULES.cols * RULES.rows,
    );
    this.cells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cells.castShadow = ultra;
    this.cells.receiveShadow = ultra;
    this.shards = new THREE.InstancedMesh(
      cellGeo,
      ultra
        ? new THREE.MeshPhysicalMaterial({
            roughness: 0.12,
            metalness: 0.08,
            transmission: 0.34,
            thickness: 0.16,
            ior: 1.44,
            clearcoat: 0.9,
            emissive: "#c8e8ff",
            emissiveIntensity: 0.28,
          })
        : new THREE.MeshStandardMaterial({
            roughness: 0.18,
            metalness: 0.12,
            emissive: "#ffffff",
            emissiveIntensity: 0.28,
          }),
      48,
    );
    this.ghosts = new THREE.InstancedMesh(
      cellGeo,
      new THREE.MeshBasicMaterial({ color: "#d7fbff", transparent: true, opacity: 0.88, depthWrite: false }),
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
          side: THREE.FrontSide,
        }),
      );
      well.position.copy(pose.pos).multiplyScalar(0.978);
      well.rotation.copy(pose.rot);
      well.renderOrder = 4;
      this.wells.push(well);
      this.cube.add(well);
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
  }

  bindEnvironment(renderer: THREE.WebGLRenderer): void {
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMap;
    pmrem.dispose();
    renderer.shadowMap.enabled = this.budget.id === "ultra" || this.budget.id === "high";
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = this.budget.id === "ultra" ? 0.94 : 1;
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
    this.key.castShadow = budget.id === "ultra" || budget.id === "high";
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

  wellScreenRect(canvas: HTMLCanvasElement): { x: number; y: number; w: number; h: number } {
    const pose = FACE_POSE[this.lastFocus];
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

  pulse(kind: "clear" | "affinity" | "unlock" | "ring" | "cube", sim: FacetfallSim, face?: FaceId): void {
    this.vfxLife = kind === "cube" || kind === "ring" ? 1.1 : 0.7;
    if (kind === "unlock") this.unlockFlash = 1;
    if (kind === "clear" && face) this.spawnBurst(face, sim);
    if (kind === "affinity" && face) this.aimBeams(face);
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
    const k = this.reducedMotion || dt > 0.2 ? 1 : 1 - Math.exp(-dt * 10);
    this.cube.quaternion.slerp(this.targetQuat, k);

    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);

    let i = 0;
    for (const id of FACE_IDS) {
      const face = sim.faces[id];
      const pose = FACE_POSE[id];
      const facing = this.faceFacing(id, camDir);
      const hideBack = !this.sculpture && facing < 0.18;
      for (let y = 0; y < RULES.rows; y++) {
        for (let x = 0; x < RULES.cols; x++) {
          const locked = face.grid[y]![x];
          const visible = Boolean(locked) && !hideBack;
          this.placeOnFace(pose, x, y, visible ? 0.03 : 0.01, visible ? 1 : 0.0001);
          this.cells.setMatrixAt(i, this.dummy.matrix);
          if (locked) this.color.set(FACE_BY_ID[locked.affinity].hex);
          else this.color.set("#101820");
          if (id === sim.focus && locked) this.color.offsetHSL(0, 0.04, 0.04);
          if (id !== sim.focus) this.color.multiplyScalar(0.42 + Math.max(0, facing) * 0.22);
          if (hideBack) this.color.set("#000000");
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
      (well.material as THREE.MeshStandardMaterial).color.set(id === sim.focus ? "#102033" : "#0b141e");
      const plate = this.plates[FACE_IDS.indexOf(id)]!;
      (plate.material as THREE.MeshStandardMaterial).opacity = face.unlocked ? (id === sim.focus ? 0.42 : 0.14) : 0.05;
    }
    this.cells.instanceMatrix.needsUpdate = true;
    if (this.cells.instanceColor) this.cells.instanceColor.needsUpdate = true;

    let g = 0;
    for (const id of FACE_IDS) {
      const face = sim.faces[id];
      if (!face.active) continue;
      if (!this.sculpture && this.faceFacing(id, camDir) < 0.18) continue;
      const pose = FACE_POSE[id];
      const def = SHARD_BY_ID[face.active.id]!;
      const bob = this.reducedMotion ? 0 : Math.sin(sim.time * 6) * 0.004;
      for (const [x, y] of occupies(face.active)) {
        if (y < 0) continue;
        this.placeOnFace(pose, x, y, 0.045 + bob, 1);
        this.shards.setMatrixAt(g, this.dummy.matrix);
        this.color.set(FACE_BY_ID[def.affinity].hex);
        this.color.offsetHSL(0, 0.04, 0.12);
        if (id !== sim.focus) this.color.multiplyScalar(0.62);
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

    this.vfxLife = Math.max(0, this.vfxLife - dt);
    this.unlockFlash = Math.max(0, this.unlockFlash - dt);
    for (const beam of this.beams) {
      (beam.material as THREE.MeshBasicMaterial).opacity = this.vfxLife > 0 ? Math.min(0.85, this.vfxLife) : 0;
    }
    for (const burst of this.bursts) {
      burst.life -= dt;
      burst.mesh.position.addScaledVector(burst.vel, dt);
      burst.mesh.scale.setScalar(Math.max(0.001, burst.life));
      burst.mesh.visible = burst.life > 0;
    }
    const glassMat = this.glass.material as THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
    if ("emissiveIntensity" in glassMat) glassMat.emissiveIntensity = 0.04 + this.unlockFlash * 0.4;
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.post.render(renderer, this.scene, this.camera);
  }

  dispose(): void {
    this.post.dispose();
    this.envMap?.dispose();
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
  ): void {
    const lx = (x + 0.5) * PITCH_X - WELL_W / 2;
    const ly = WELL_H / 2 - (y + 0.5) * PITCH_Y;
    this.dummy.position.set(lx, ly, depth);
    this.dummy.rotation.set(0, 0, 0);
    const gem = Math.min(CELL_X, CELL_Y) * 0.94 * scale;
    this.dummy.scale.set(gem, gem, gem * 0.85);
    void CELL_Z;
    this.dummy.updateMatrix();
    const face = new THREE.Matrix4().compose(pose.pos, new THREE.Quaternion().setFromEuler(pose.rot), new THREE.Vector3(1, 1, 1));
    this.dummy.matrix.premultiply(face);
    this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale);
    this.dummy.updateMatrix();
  }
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
