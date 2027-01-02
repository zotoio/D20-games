import * as THREE from "three";
import { FIRE_CELL, cellCentre, type FireGrid } from "../world/fire.ts";

const FLAME = 0xff7a32;
const SMOKE = 0x6a6560;
const EMBER = 0xffc56a;

interface DropView {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life?: number;
}

/** Instanced flames, smoke, embers, heat shimmer, stream drops and a few spreading lights. */
export class WildfireView {
  readonly group = new THREE.Group();
  private readonly flames: THREE.InstancedMesh;
  private readonly smoke: THREE.InstancedMesh;
  private readonly embers: THREE.InstancedMesh;
  private readonly drops: THREE.InstancedMesh;
  private readonly shimmer: THREE.Mesh;
  private readonly lights: THREE.PointLight[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly cap: number;

  constructor(cap: number, lightCount: number) {
    this.cap = cap;
    const flameGeo = new THREE.ConeGeometry(0.28, 1.1, 5);
    flameGeo.translate(0, 0.55, 0);
    this.flames = new THREE.InstancedMesh(flameGeo, new THREE.MeshBasicMaterial({ color: FLAME, transparent: true, opacity: 0.82, depthWrite: false }), cap);
    this.flames.frustumCulled = false;
    this.flames.count = 0;
    const smokeGeo = new THREE.SphereGeometry(0.55, 6, 5);
    this.smoke = new THREE.InstancedMesh(smokeGeo, new THREE.MeshBasicMaterial({ color: SMOKE, transparent: true, opacity: 0.28, depthWrite: false }), cap);
    this.smoke.frustumCulled = false;
    this.smoke.count = 0;
    const emberGeo = new THREE.SphereGeometry(0.06, 4, 3);
    this.embers = new THREE.InstancedMesh(emberGeo, new THREE.MeshBasicMaterial({ color: EMBER, transparent: true, opacity: 0.9, depthWrite: false }), cap);
    this.embers.frustumCulled = false;
    this.embers.count = 0;
    const dropGeo = new THREE.SphereGeometry(0.13, 6, 5);
    this.drops = new THREE.InstancedMesh(dropGeo, new THREE.MeshBasicMaterial({ color: 0xff8a32, transparent: true, opacity: 0.9, depthWrite: false }), 120);
    this.drops.frustumCulled = false;
    this.drops.count = 0;
    this.shimmer = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.4),
      new THREE.MeshBasicMaterial({ color: 0xffd2a0, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.shimmer.visible = false;
    this.group.add(this.flames, this.smoke, this.embers, this.drops, this.shimmer);
    for (let i = 0; i < lightCount; i++) {
      const light = new THREE.PointLight(FLAME, 0, 16, 2);
      this.lights.push(light);
      this.group.add(light);
    }
  }

  sync(grid: FireGrid, time: number, ground: (x: number, z: number) => number, stream: readonly DropView[] = [], puddles: readonly DropView[] = []): void {
    let n = 0;
    let lit = 0;
    let hx = 0;
    let hy = 0;
    let hz = 0;
    for (const cell of grid.cells.values()) {
      if (!cell.burning || n >= this.cap) continue;
      const c = cellCentre(cell.ix, cell.iz);
      const y = ground(c.x, c.z);
      const flicker = 0.85 + Math.sin(time * 11 + cell.ix) * 0.15;
      this.dummy.position.set(c.x, y, c.z);
      this.dummy.scale.set(0.9 + cell.heat * 0.6, flicker * (1.35 + cell.heat * 1.1), 0.9 + cell.heat * 0.6);
      this.dummy.rotation.set(0, time * 0.4 + cell.iz, 0);
      this.dummy.updateMatrix();
      this.flames.setMatrixAt(n, this.dummy.matrix);
      this.dummy.position.y = y + 1.3 + cell.heat * 0.4;
      this.dummy.scale.setScalar(0.8 + cell.heat * 0.6);
      this.dummy.updateMatrix();
      this.smoke.setMatrixAt(n, this.dummy.matrix);
      this.dummy.position.set(c.x + Math.sin(time * 7 + cell.iz) * 0.4, y + 0.8 + ((time * 1.6 + cell.ix) % 1.4), c.z);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.embers.setMatrixAt(n, this.dummy.matrix);
      if (n === 0) {
        hx = c.x;
        hy = y + 1.2;
        hz = c.z;
      }
      if (lit < this.lights.length && n % Math.max(1, Math.floor(this.cap / this.lights.length)) === 0) {
        const light = this.lights[lit++]!;
        light.position.set(c.x, y + 1.1, c.z);
        light.intensity = 18 + cell.heat * 22;
      }
      n++;
    }
    this.flames.count = n;
    this.smoke.count = n;
    this.embers.count = n;
    this.flames.instanceMatrix.needsUpdate = true;
    this.smoke.instanceMatrix.needsUpdate = true;
    this.embers.instanceMatrix.needsUpdate = true;
    let d = 0;
    for (const drop of stream) {
      if (d >= 120) break;
      this.dummy.position.set(drop.x, drop.y, drop.z);
      const speed = Math.hypot(drop.vx ?? 0, drop.vy ?? 0, drop.vz ?? 0) || 1;
      this.dummy.lookAt(drop.x + (drop.vx ?? 0) / speed, drop.y + (drop.vy ?? 0) / speed, drop.z + (drop.vz ?? 0) / speed);
      const grow = 0.72 + Math.min(0.45, (drop.life ?? 0.4) * 0.5);
      this.dummy.scale.set(grow, grow, grow * 1.7);
      this.dummy.updateMatrix();
      this.drops.setMatrixAt(d++, this.dummy.matrix);
    }
    for (const puddle of puddles) {
      if (d >= 120) break;
      this.dummy.position.set(puddle.x, puddle.y + 0.12, puddle.z);
      this.dummy.scale.set(2.2, 0.35, 2.2);
      this.dummy.updateMatrix();
      this.drops.setMatrixAt(d++, this.dummy.matrix);
    }
    this.drops.count = d;
    this.drops.instanceMatrix.needsUpdate = true;
    this.shimmer.visible = n > 0;
    if (n > 0) {
      this.shimmer.position.set(hx, hy + Math.sin(time * 9) * 0.08, hz);
      this.shimmer.rotation.y = time * 0.4;
      (this.shimmer.material as THREE.MeshBasicMaterial).opacity = 0.06 + Math.min(0.1, n * 0.002);
    }
    for (let i = lit; i < this.lights.length; i++) this.lights[i]!.intensity = 0;
  }

  dispose(): void {
    this.flames.geometry.dispose();
    (this.flames.material as THREE.Material).dispose();
    this.smoke.geometry.dispose();
    (this.smoke.material as THREE.Material).dispose();
    this.embers.geometry.dispose();
    (this.embers.material as THREE.Material).dispose();
    this.drops.geometry.dispose();
    (this.drops.material as THREE.Material).dispose();
    this.shimmer.geometry.dispose();
    (this.shimmer.material as THREE.Material).dispose();
    this.group.removeFromParent();
  }
}

export { FIRE_CELL };
