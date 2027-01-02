import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CollisionWorld } from "../world/collision.ts";

function joined(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error("gib geometry failed to merge");
  return merged;
}

const CAP = 72;
export const GIB_GRAVITY = 18;
/** Extra seconds a chunk still falling at the end of its life gets to reach the ground. */
const GIB_FALL_GRACE = 2.5;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export type ChunkKind = "plate" | "limb" | "head" | "servo" | "cable" | "bolt" | "meat" | "bone" | "prop";
export type FlingStyle = "machine" | "organic" | "prop";

interface Chunk {
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  w: THREE.Vector3;
  s: THREE.Vector3;
  life: number;
  max: number;
  age: number;
  kind: ChunkKind;
  /** True once it lies still on the ground. */
  settled: boolean;
}

/** Screen fraction a single gib may cover. */
export const GIB_SCREEN = 0.08;

/** World size that covers about 8% of a 70° view at this camera distance. */
export function chunkScreenLimit(dist: number): number {
  return Math.max(0.035, dist * 0.112);
}

/** Cap the speed of a chunk flying toward the camera so it cannot fill the view. */
export function clampTowardCamera(
  vx: number,
  vy: number,
  vz: number,
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  maxToward = 1.7,
): { x: number; y: number; z: number } {
  const dx = cx - px;
  const dy = cy - py;
  const dz = cz - pz;
  const len = Math.hypot(dx, dy, dz) || 1;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;
  const toward = vx * nx + vy * ny + vz * nz;
  if (toward <= maxToward) return { x: vx, y: vy, z: vz };
  const extra = toward - maxToward;
  return { x: vx - nx * extra, y: vy - ny * extra, z: vz - nz * extra };
}

const MACHINE_KINDS: readonly ChunkKind[] = ["plate", "limb", "servo", "cable", "bolt", "plate", "limb", "bolt"];

/** Pooled physics chunks for broken machines, bodies and props. Caps follow the draw tier. */
export class Wreckage {
  readonly group = new THREE.Group();
  private readonly meshes: Record<ChunkKind, THREE.InstancedMesh>;
  private readonly slots: (Chunk | null)[] = new Array(CAP).fill(null);
  private head = 0;
  private readonly m = new THREE.Matrix4();
  private readonly hide = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly cam = new THREE.Vector3(0, 1e4, 0);
  private readonly euler = new THREE.Euler();
  private readonly spin = new THREE.Quaternion();
  detail = 1;
  gore = true;

  constructor() {
    const hull = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.22, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.06, flatShading: true });
    const steel = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.55, flatShading: true });
    const meat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.46, metalness: 0.02, flatShading: true });
    const bone = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0.04, flatShading: true });
    const prop = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.08, flatShading: true });
    this.meshes = {
      plate: this.make(joined([
        new THREE.BoxGeometry(1.05, 0.07, 0.72),
        new THREE.BoxGeometry(1.05, 0.045, 0.07).translate(0, 0.05, 0.32),
        new THREE.BoxGeometry(1.05, 0.045, 0.07).translate(0, 0.05, -0.32),
        new THREE.BoxGeometry(0.07, 0.045, 0.72).translate(0.48, 0.05, 0),
        new THREE.BoxGeometry(0.22, 0.05, 0.16).translate(-0.28, 0.055, 0.08),
      ]), hull),
      limb: this.make(joined([
        new THREE.BoxGeometry(0.18, 0.16, 0.82),
        new THREE.BoxGeometry(0.28, 0.26, 0.2).translate(0, 0, 0.42),
        new THREE.BoxGeometry(0.14, 0.14, 0.18).translate(0, 0, -0.46),
        new THREE.CylinderGeometry(0.07, 0.07, 0.3, 6).rotateZ(Math.PI / 2).translate(0, 0, 0.42),
      ]), hull),
      head: this.make(joined([
        new THREE.BoxGeometry(0.52, 0.34, 0.42),
        new THREE.BoxGeometry(0.38, 0.08, 0.08).translate(0, 0.04, -0.22),
        new THREE.BoxGeometry(0.1, 0.1, 0.08).translate(-0.2, 0.14, 0.04),
        new THREE.BoxGeometry(0.1, 0.1, 0.08).translate(0.2, 0.14, 0.04),
        new THREE.BoxGeometry(0.16, 0.12, 0.16).translate(0, -0.2, 0.04),
      ]), hull),
      servo: this.make(joined([
        new THREE.CylinderGeometry(0.16, 0.18, 0.26, 8),
        new THREE.CylinderGeometry(0.055, 0.055, 0.22, 6).translate(0, 0.2, 0),
        new THREE.BoxGeometry(0.22, 0.08, 0.12).translate(0.12, 0, 0),
      ]), steel),
      cable: this.make(joined([
        new THREE.BoxGeometry(0.055, 0.055, 1.05),
        new THREE.BoxGeometry(0.08, 0.08, 0.08).translate(0, 0, 0.48),
        new THREE.BoxGeometry(0.08, 0.08, 0.08).translate(0, 0, -0.48),
      ]), dark),
      bolt: this.make(joined([
        new THREE.CylinderGeometry(0.085, 0.085, 0.05, 6).translate(0, 0.045, 0),
        new THREE.CylinderGeometry(0.038, 0.038, 0.13, 6).translate(0, -0.035, 0),
      ]), steel),
      meat: this.make(joined([
        new THREE.BoxGeometry(0.52, 0.34, 0.44),
        new THREE.BoxGeometry(0.3, 0.26, 0.34).translate(0.18, 0.08, 0.06),
        new THREE.BoxGeometry(0.24, 0.2, 0.26).translate(-0.16, -0.06, 0.1),
      ]), meat),
      bone: this.make(joined([
        new THREE.BoxGeometry(0.14, 0.12, 0.86),
        new THREE.BoxGeometry(0.22, 0.18, 0.16).translate(0, 0, 0.4),
        new THREE.BoxGeometry(0.2, 0.16, 0.14).translate(0, 0, -0.4),
      ]), bone),
      prop: this.make(new THREE.BoxGeometry(1, 0.18, 0.7), prop),
    };
    for (const mesh of Object.values(this.meshes)) this.group.add(mesh);
  }

  /** Where every live chunk is and whether it has come to rest. */
  live(): { y: number; settled: boolean }[] {
    return this.slots.flatMap((s) => (s ? [{ y: s.p.y, settled: s.settled }] : []));
  }

  lookFrom(cam: THREE.Vector3Like): void {
    this.cam.set(cam.x, cam.y, cam.z);
  }

  /** Chunks, lifetime and how many stains one break may leave. */
  budget(): { chunks: number; life: number; stains: number } {
    const d = this.detail;
    if (d < 0.15) return { chunks: 6, life: 1.6, stains: 3 };
    if (d < 0.35) return { chunks: 10, life: 2.2, stains: 5 };
    if (d < 0.8) return { chunks: 16, life: 2.4, stains: 8 };
    return { chunks: 22, life: 2.8, stains: 12 };
  }

  fling(p: THREE.Vector3Like, dir: THREE.Vector3Like, n: number, colors: readonly number[], power: number, wet: boolean, style: FlingStyle = wet ? "organic" : "prop"): void {
    const cap = this.budget();
    const count = Math.max(2, Math.min(n, cap.chunks));
    const life = cap.life;
    let heads = 0;
    for (let i = 0; i < count; i++) {
      const kind = this.kindFor(style, wet, i, heads);
      if (kind === "head") heads++;
      const scale = this.scaleFor(kind, style);
      const spread = style === "machine" ? 0.78 : style === "organic" ? 0.55 : 0.34;
      const vel = clampTowardCamera(
        dir.x * rand(0.45, 1.15) * power + rand(-4.2, 4.2),
        rand(1.4, 3.8) + dir.y * power * 0.18,
        dir.z * rand(0.45, 1.15) * power + rand(-4.2, 4.2),
        p.x,
        p.y,
        p.z,
        this.cam.x,
        this.cam.y,
        this.cam.z,
      );
      // A reused slot starts clean: hide whatever it drew and build fresh state.
      this.hideAll(this.head);
      this.slots[this.head] = {
        p: new THREE.Vector3(p.x + rand(-spread, spread), p.y + rand(-0.12, 0.38), p.z + rand(-spread, spread)),
        v: new THREE.Vector3(vel.x, vel.y, vel.z),
        q: new THREE.Quaternion().random(),
        w: new THREE.Vector3(rand(-8, 8), rand(-8, 8), rand(-8, 8)),
        s: scale,
        life,
        max: life,
        age: 0,
        kind,
        settled: false,
      };
      const hex = kind === "bone" ? 0xe8dcc4
        : kind === "cable" ? 0x1c1a18
        : kind === "bolt" ? 0xc5ced4
        : kind === "head" ? 0x2a3036
        : kind === "plate" ? (i % 3 === 0 ? 0xd6dfe6 : i % 3 === 1 ? 0x9c2f1c : 0x525c65)
        : kind === "limb" ? 0xc5ced4
        : kind === "servo" ? 0x6d767c
        : kind === "meat" ? (i % 2 === 0 ? 0x8a1814 : 0x6a1210)
        : colors[i % colors.length]!;
      const col = new THREE.Color(hex);
      if (style === "organic" && kind === "meat") col.offsetHSL(0, 0.05, -0.03);
      this.meshes[kind].setColorAt(this.head, col);
      this.head = (this.head + 1) % CAP;
    }
    for (const mesh of Object.values(this.meshes)) {
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt: number, col: Pick<CollisionWorld, "raycast" | "groundAt">): void {
    let moved = false;
    for (let i = 0; i < CAP; i++) {
      const s = this.slots[i];
      if (!s) continue;
      moved = true;
      s.life -= dt;
      s.age += dt;
      if (!s.settled && s.age < s.max + GIB_FALL_GRACE) s.life = Math.max(s.life, Math.min(0.6, s.max * 0.4));
      if (!(s.life > 0) || !Number.isFinite(s.p.x + s.p.y + s.p.z)) {
        this.slots[i] = null;
        this.hideAll(i);
        continue;
      }
      if (!s.settled) this.fall(s, dt, col);
      const fade = Math.min(1, s.life / Math.min(0.9, s.max * 0.28));
      const dist = Math.hypot(s.p.x - this.cam.x, s.p.y - this.cam.y, s.p.z - this.cam.z);
      const limit = chunkScreenLimit(dist);
      const longest = Math.max(s.s.x, s.s.y, s.s.z, 0.001);
      const fit = Math.min(1, limit / longest) * fade;
      this.hideAll(i);
      this.meshes[s.kind].setMatrixAt(i, this.m.compose(s.p, s.q, s.s.clone().multiplyScalar(fit)));
    }
    if (moved) {
      for (const mesh of Object.values(this.meshes)) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private fall(s: Chunk, dt: number, col: Pick<CollisionWorld, "raycast" | "groundAt">): void {
    const from = s.p.y;
    s.v.y -= GIB_GRAVITY * dt;
    // Only sideways speed is held back, so the clamp never slows a fall.
    const clamped = clampTowardCamera(s.v.x, 0, s.v.z, s.p.x, 0, s.p.z, this.cam.x, 0, this.cam.z);
    s.v.set(clamped.x, s.v.y, clamped.z);
    s.p.addScaledVector(s.v, dt);
    // Probe from where the chunk was, so a long frame cannot carry it through a floor.
    const top = Math.max(from, s.p.y) + 0.3;
    const down = col.raycast(s.p.x, top, s.p.z, 0, -1, 0, top - s.p.y + 0.5);
    const g = (down ? down.y : col.groundAt(s.p.x, s.p.z, top, 0)) + 0.06;
    if (s.p.y <= g) {
      s.p.y = g;
      const bounce = s.v.y < -4 ? -s.v.y * 0.15 : 0;
      s.v.set(s.v.x * 0.4, bounce, s.v.z * 0.4);
      s.w.multiplyScalar(0.3);
      if (bounce === 0 && s.v.lengthSq() < 0.5) {
        s.v.set(0, 0, 0);
        s.w.set(0, 0, 0);
        s.settled = true;
        // Lie flat, keeping the heading it landed with.
        this.euler.setFromQuaternion(s.q, "YXZ");
        s.q.setFromEuler(this.euler.set(rand(-0.2, 0.2), this.euler.y, rand(-0.2, 0.2), "YXZ"));
        return;
      }
    }
    s.q.premultiply(this.spin.set(s.w.x * dt * 0.5, s.w.y * dt * 0.5, s.w.z * dt * 0.5, 1)).normalize();
  }

  /** Drop every live chunk so a later shot starts from a clean field. */
  clear(): void {
    for (let i = 0; i < CAP; i++) {
      this.slots[i] = null;
      this.hideAll(i);
    }
    for (const mesh of Object.values(this.meshes)) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of Object.values(this.meshes)) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }

  private make(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, CAP);
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < CAP; i++) {
      mesh.setMatrixAt(i, this.hide);
      mesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    return mesh;
  }

  private kindFor(style: FlingStyle, wet: boolean, i: number, heads: number): ChunkKind {
    if (style === "organic" || wet) {
      if (!this.gore) return "bone";
      return i % 5 === 0 ? "bone" : "meat";
    }
    if (style === "prop") return "prop";
    if (i === 0 && heads === 0) return "head";
    return MACHINE_KINDS[i % MACHINE_KINDS.length]!;
  }

  private scaleFor(kind: ChunkKind, style: FlingStyle): THREE.Vector3 {
    if (kind === "plate") return new THREE.Vector3(rand(0.62, 0.78), rand(0.82, 0.98), rand(0.64, 0.82));
    if (kind === "limb") return new THREE.Vector3(rand(0.82, 0.98), rand(0.82, 0.98), rand(0.7, 0.9));
    if (kind === "head") return new THREE.Vector3(rand(0.78, 0.94), rand(0.74, 0.9), rand(0.78, 0.94));
    if (kind === "servo") return new THREE.Vector3(rand(0.78, 0.96), rand(0.78, 0.96), rand(0.78, 0.96));
    if (kind === "cable") return new THREE.Vector3(1.05, 1.05, rand(0.7, 1.0));
    if (kind === "bolt") return new THREE.Vector3(rand(0.7, 0.92), rand(0.7, 0.92), rand(0.7, 0.92));
    if (kind === "meat") {
      const s = style === "organic" ? rand(1.15, 1.55) : rand(0.16, 0.26);
      return new THREE.Vector3(s * rand(1.05, 1.4), s * rand(0.7, 1.05), s * rand(0.9, 1.3));
    }
    if (kind === "bone") return new THREE.Vector3(rand(1.05, 1.35), rand(1.05, 1.35), rand(0.48, 0.68));
    const s = rand(0.16, 0.3);
    return new THREE.Vector3(s * rand(0.9, 1.6), s * rand(0.7, 1.2), s * rand(0.8, 1.4));
  }

  private hideAll(i: number): void {
    for (const mesh of Object.values(this.meshes)) mesh.setMatrixAt(i, this.hide);
  }
}
