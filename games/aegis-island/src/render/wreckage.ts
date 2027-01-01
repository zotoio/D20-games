import * as THREE from "three";
import type { CollisionWorld } from "../world/collision.ts";

const CAP = 64;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

type ChunkKind = "metal" | "meat" | "bone";

interface Chunk {
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  w: THREE.Vector3;
  s: THREE.Vector3;
  life: number;
  max: number;
  kind: ChunkKind;
}

/** Pooled physics chunks for broken machines, bodies and props. Caps follow the draw tier. */
export class Wreckage {
  readonly group = new THREE.Group();
  private readonly metal: THREE.InstancedMesh;
  private readonly meat: THREE.InstancedMesh;
  private readonly bone: THREE.InstancedMesh;
  private readonly slots: (Chunk | null)[] = new Array(CAP).fill(null);
  private head = 0;
  private readonly m = new THREE.Matrix4();
  private readonly hide = new THREE.Matrix4().makeScale(0, 0, 0);
  detail = 1;
  gore = true;

  constructor() {
    const plate = new THREE.BoxGeometry(1, 1, 1);
    const lump = new THREE.IcosahedronGeometry(0.52, 0);
    const shaft = new THREE.CapsuleGeometry(0.22, 0.7, 3, 6);
    const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.62 });
    const meat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.02 });
    const bone = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.04 });
    this.metal = new THREE.InstancedMesh(plate, metal, CAP);
    this.meat = new THREE.InstancedMesh(lump, meat, CAP);
    this.bone = new THREE.InstancedMesh(shaft, bone, CAP);
    for (const mesh of [this.metal, this.meat, this.bone]) {
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < CAP; i++) {
        mesh.setMatrixAt(i, this.hide);
        mesh.setColorAt(i, new THREE.Color(0xffffff));
      }
      this.group.add(mesh);
    }
  }

  /** Chunks, lifetime and how many stains one break may leave. */
  budget(): { chunks: number; life: number; stains: number } {
    const d = this.detail;
    if (d < 0.15) return { chunks: 6, life: 1.8, stains: 3 };
    if (d < 0.35) return { chunks: 10, life: 2.6, stains: 5 };
    if (d < 0.8) return { chunks: 18, life: 4.2, stains: 8 };
    return { chunks: 32, life: 6.4, stains: 12 };
  }

  fling(p: THREE.Vector3Like, dir: THREE.Vector3Like, n: number, colors: readonly number[], power: number, wet: boolean): void {
    const cap = this.budget();
    const count = Math.max(2, Math.min(n, cap.chunks));
    const life = cap.life;
    for (let i = 0; i < count; i++) {
      const wetMeat = wet && this.gore;
      const boneBit = wetMeat && i % 4 === 0;
      const kind: ChunkKind = wetMeat ? (boneBit ? "bone" : "meat") : "metal";
      const s = wetMeat ? rand(boneBit ? 0.1 : 0.12, boneBit ? 0.18 : 0.24) : rand(0.16, 0.38);
      this.slots[this.head] = {
        p: new THREE.Vector3(p.x + rand(-0.18, 0.18), p.y + rand(-0.08, 0.22), p.z + rand(-0.18, 0.18)),
        v: new THREE.Vector3(dir.x * rand(0.4, 1.2) * power + rand(-2.6, 2.6), rand(2.4, 6.8) + dir.y * power * 0.3, dir.z * rand(0.4, 1.2) * power + rand(-2.6, 2.6)),
        q: new THREE.Quaternion().random(),
        w: new THREE.Vector3(rand(-10, 10), rand(-10, 10), rand(-10, 10)),
        s: boneBit
          ? new THREE.Vector3(s * 0.45, s * rand(1.6, 2.4), s * 0.45)
          : new THREE.Vector3(s * rand(0.85, 1.7), s * rand(wetMeat ? 0.7 : 0.22, wetMeat ? 1.15 : 0.55), s * rand(0.75, 1.5)),
        life,
        max: life,
        kind,
      };
      const hex = boneBit ? 0xe8dcc4 : colors[i % colors.length]!;
      const col = new THREE.Color(hex);
      if (wetMeat && !boneBit) col.offsetHSL(0, 0.05, -0.03);
      this.meshOf(kind).setColorAt(this.head, col);
      this.head = (this.head + 1) % CAP;
    }
    for (const mesh of [this.metal, this.meat, this.bone]) {
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  update(dt: number, col: CollisionWorld): void {
    let moved = false;
    for (let i = 0; i < CAP; i++) {
      const s = this.slots[i];
      if (!s) continue;
      moved = true;
      s.life -= dt;
      if (s.life <= 0) {
        this.slots[i] = null;
        this.hideAll(i);
        continue;
      }
      s.v.y -= 16 * dt;
      s.p.addScaledVector(s.v, dt);
      const g = col.groundAt(s.p.x, s.p.z, s.p.y + 0.4) + 0.05;
      if (s.p.y < g) {
        s.p.y = g;
        s.v.set(s.v.x * 0.42, Math.abs(s.v.y) > 1.8 ? -s.v.y * 0.22 : 0, s.v.z * 0.42);
        s.w.multiplyScalar(0.4);
      }
      s.q.premultiply(new THREE.Quaternion(s.w.x * dt * 0.5, s.w.y * dt * 0.5, s.w.z * dt * 0.5, 1)).normalize();
      const fade = Math.min(1, s.life / Math.min(1.1, s.max * 0.35));
      this.hideAll(i);
      this.meshOf(s.kind).setMatrixAt(i, this.m.compose(s.p, s.q, s.s.clone().multiplyScalar(fade)));
    }
    if (moved) {
      this.metal.instanceMatrix.needsUpdate = true;
      this.meat.instanceMatrix.needsUpdate = true;
      this.bone.instanceMatrix.needsUpdate = true;
    }
  }

  /** Drop every live chunk so a later shot starts from a clean field. */
  clear(): void {
    for (let i = 0; i < CAP; i++) {
      this.slots[i] = null;
      this.hideAll(i);
    }
    this.metal.instanceMatrix.needsUpdate = true;
    this.meat.instanceMatrix.needsUpdate = true;
    this.bone.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.metal, this.meat, this.bone]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }

  private meshOf(kind: ChunkKind): THREE.InstancedMesh {
    return kind === "meat" ? this.meat : kind === "bone" ? this.bone : this.metal;
  }

  private hideAll(i: number): void {
    this.metal.setMatrixAt(i, this.hide);
    this.meat.setMatrixAt(i, this.hide);
    this.bone.setMatrixAt(i, this.hide);
  }
}
