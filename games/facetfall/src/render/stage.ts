import type { AdaptiveView, QualityBudget } from "@demos/quality";
import * as THREE from "three";
import { FACE_BY_ID, FACE_IDS, RULES, SHARD_BY_ID, type FaceId } from "../content/index.ts";
import { occupies, type FacetfallSim } from "../world/index.ts";

const FACE_POSE: Record<FaceId, { pos: THREE.Vector3; rot: THREE.Euler }> = {
  dawn: { pos: new THREE.Vector3(0, 0, 0.51), rot: new THREE.Euler(0, 0, 0) },
  grove: { pos: new THREE.Vector3(0, 0, -0.51), rot: new THREE.Euler(0, Math.PI, 0) },
  tide: { pos: new THREE.Vector3(0.51, 0, 0), rot: new THREE.Euler(0, Math.PI / 2, 0) },
  ember: { pos: new THREE.Vector3(-0.51, 0, 0), rot: new THREE.Euler(0, -Math.PI / 2, 0) },
  dusk: { pos: new THREE.Vector3(0, 0.51, 0), rot: new THREE.Euler(-Math.PI / 2, 0, 0) },
  void: { pos: new THREE.Vector3(0, -0.51, 0), rot: new THREE.Euler(Math.PI / 2, 0, 0) },
};

const FOCUS_EULER: Record<FaceId, THREE.Euler> = {
  dawn: new THREE.Euler(0.16, 0.38, 0),
  tide: new THREE.Euler(0.16, 0.38 - Math.PI / 2, 0),
  grove: new THREE.Euler(0.16, 0.38 - Math.PI, 0),
  ember: new THREE.Euler(0.16, 0.38 + Math.PI / 2, 0),
  dusk: new THREE.Euler(0.16 + Math.PI / 2, 0.38, 0),
  void: new THREE.Euler(0.16 - Math.PI / 2, 0.38, 0),
};

const WELL_H = 0.9;
const WELL_W = WELL_H * (RULES.cols / RULES.rows);
const PITCH_X = WELL_W / RULES.cols;
const PITCH_Y = WELL_H / RULES.rows;
const CELL = Math.min(PITCH_X, PITCH_Y) * 0.86;

export class FacetfallStage {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly cube = new THREE.Group();
  reducedMotion = false;
  sculpture = false;
  private readonly cells: THREE.InstancedMesh;
  private readonly shards: THREE.InstancedMesh;
  private readonly rings: THREE.Mesh[] = [];
  private readonly wells: THREE.Mesh[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private targetEuler = new THREE.Euler();
  private yawOffset = 0;
  private pitchOffset = 0;
  budget: QualityBudget;

  constructor(budget: QualityBudget) {
    this.budget = budget;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 40 * budget.farScale);
    this.camera.position.set(0.03, 0.42, 3.78);
    this.camera.lookAt(0, 0, 0);
    this.scene.background = new THREE.Color("#1b2a40");
    this.scene.fog = new THREE.FogExp2("#1b2a40", 0.018 * budget.fogDensityScale);

    const hemi = new THREE.HemisphereLight("#f7fbff", "#4a3420", 1.55);
    const key = new THREE.DirectionalLight("#fff6e0", 2.4);
    key.position.set(2.2, 3.4, 3.1);
    const rim = new THREE.DirectionalLight("#7ad7ff", 0.85);
    rim.position.set(-2.4, 0.6, -1.8);
    this.scene.add(hemi, key, rim, this.cube);

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({
        color: "#8ec8ee",
        transparent: true,
        opacity: 0.14,
        roughness: 0.22,
        metalness: 0.12,
      }),
    );
    this.cube.add(glass);

    const cellGeo = new THREE.BoxGeometry(1, 1, 0.42);
    this.cells = new THREE.InstancedMesh(
      cellGeo,
      new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.08 }),
      6 * RULES.cols * RULES.rows,
    );
    this.cells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shards = new THREE.InstancedMesh(
      cellGeo,
      new THREE.MeshStandardMaterial({
        roughness: 0.22,
        metalness: 0.18,
        emissive: "#ffffff",
        emissiveIntensity: 0.28,
      }),
      32,
    );
    this.cube.add(this.cells, this.shards);

    for (const id of FACE_IDS) {
      const pose = FACE_POSE[id];
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.545, 0.568, 48),
        new THREE.MeshBasicMaterial({
          color: FACE_BY_ID[id].hex,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
        }),
      );
      ring.position.copy(pose.pos).multiplyScalar(1.03);
      ring.rotation.copy(pose.rot);
      this.rings.push(ring);
      this.cube.add(ring);

      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(0.98, 0.98),
        new THREE.MeshStandardMaterial({
          color: FACE_BY_ID[id].hex,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
        }),
      );
      plate.position.copy(pose.pos);
      plate.rotation.copy(pose.rot);
      this.cube.add(plate);

      const well = new THREE.Mesh(
        new THREE.PlaneGeometry(WELL_W + 0.04, WELL_H + 0.04),
        new THREE.MeshStandardMaterial({
          color: "#0d1622",
          roughness: 0.7,
          metalness: 0.05,
          side: THREE.DoubleSide,
        }),
      );
      well.position.copy(pose.pos).multiplyScalar(1.012);
      well.rotation.copy(pose.rot);
      this.wells.push(well);
      this.cube.add(well);
    }

    const stars = new THREE.BufferGeometry();
    const count = Math.round(400 * budget.particleScale);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (hash(i) - 0.5) * 18;
      pos[i * 3 + 1] = (hash(i + 99) - 0.5) * 12;
      pos[i * 3 + 2] = (hash(i + 17) - 0.5) * 18;
    }
    stars.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: "#d7ecff", size: 0.028 })));
  }

  applyQuality(budget: QualityBudget, view: AdaptiveView, pixelRatio: number, renderer: THREE.WebGLRenderer): void {
    this.budget = budget;
    renderer.setPixelRatio(pixelRatio);
    this.camera.far = 40 * budget.farScale * view.farScale;
    this.camera.updateProjectionMatrix();
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = 0.018 * budget.fogDensityScale * view.fogScale;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    const portrait = this.camera.aspect < 0.8;
    const landscapeShort = height < 460 && this.camera.aspect > 1.4;
    const z = portrait ? 4.55 : landscapeShort ? 5.05 : 4.22;
    this.camera.position.set(0.02, portrait ? 0.5 : 0.42, z);
    this.camera.lookAt(0, landscapeShort ? -0.04 : -0.08, 0);
    this.camera.updateProjectionMatrix();
  }

  setOrbit(yaw: number, pitch: number): void {
    this.yawOffset = yaw;
    this.pitchOffset = pitch;
  }

  sync(sim: FacetfallSim, dt: number): void {
    const want = FOCUS_EULER[sim.focus];
    this.targetEuler.set(want.x + this.pitchOffset, want.y + this.yawOffset, 0);
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 10);
    this.cube.rotation.x += (this.targetEuler.x - this.cube.rotation.x) * k;
    this.cube.rotation.y += (this.targetEuler.y - this.cube.rotation.y) * k;

    let i = 0;
    for (const id of FACE_IDS) {
      const face = sim.faces[id];
      const pose = FACE_POSE[id];
      for (let y = 0; y < RULES.rows; y++) {
        for (let x = 0; x < RULES.cols; x++) {
          const locked = face.grid[y]![x];
          this.placeOnFace(pose, x, y, locked ? 0.028 : 0.01);
          this.cells.setMatrixAt(i, this.dummy.matrix);
          if (locked) this.color.set(FACE_BY_ID[locked.affinity].hex);
          else this.color.set(face.unlocked ? (id === sim.focus ? "#3d5674" : "#2a3c52") : "#17202c");
          if (id === sim.focus && locked) this.color.offsetHSL(0, 0.06, 0.12);
          if (id !== sim.focus) this.color.multiplyScalar(0.78);
          this.cells.setColorAt(i, this.color);
          i++;
        }
      }
      const ring = this.rings[FACE_IDS.indexOf(id)]!;
      const mat = ring.material as THREE.MeshBasicMaterial;
      mat.opacity = face.unlocked ? 0.45 + face.pressure * 0.5 : 0;
      ring.scale.setScalar(1);
      const well = this.wells[FACE_IDS.indexOf(id)]!;
      (well.material as THREE.MeshStandardMaterial).color.set(id === sim.focus ? "#122033" : "#0c141e");
    }
    this.cells.instanceMatrix.needsUpdate = true;
    if (this.cells.instanceColor) this.cells.instanceColor.needsUpdate = true;

    let g = 0;
    for (const id of FACE_IDS) {
      const face = sim.faces[id];
      if (!face.active) continue;
      const pose = FACE_POSE[id];
      const def = SHARD_BY_ID[face.active.id]!;
      for (const [x, y] of occupies(face.active)) {
        if (y < 0) continue;
        this.placeOnFace(pose, x, y, 0.04);
        this.shards.setMatrixAt(g, this.dummy.matrix);
        this.color.set(FACE_BY_ID[def.affinity].hex);
        this.color.offsetHSL(0, 0.05, 0.1);
        if (id !== sim.focus) this.color.multiplyScalar(0.62);
        this.shards.setColorAt(g, this.color);
        g++;
      }
    }
    for (; g < 32; g++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.shards.setMatrixAt(g, this.dummy.matrix);
    }
    this.shards.instanceMatrix.needsUpdate = true;
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  }

  private placeOnFace(pose: { pos: THREE.Vector3; rot: THREE.Euler }, x: number, y: number, depth: number): void {
    const lx = (x + 0.5) * PITCH_X - WELL_W / 2;
    const ly = WELL_H / 2 - (y + 0.5) * PITCH_Y;
    this.dummy.position.set(lx, ly, depth);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(CELL, CELL, CELL);
    this.dummy.updateMatrix();
    const face = new THREE.Matrix4().compose(pose.pos, new THREE.Quaternion().setFromEuler(pose.rot), new THREE.Vector3(1, 1, 1));
    this.dummy.matrix.premultiply(face);
    this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale);
    this.dummy.updateMatrix();
  }
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}
