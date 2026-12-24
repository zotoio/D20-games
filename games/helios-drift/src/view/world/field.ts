import * as THREE from "three";
import type { CommodityId } from "../../content/commodities.ts";
import type { Place } from "../../game/place.ts";
import { asteroidOre, asteroidShapes } from "../../render/models/minerals.ts";
import type { Rock } from "../../world/asteroids.ts";
import type { Stage } from "../stage.ts";

/** Rocks larger than this share of the distance to them are drawn in full. */
const CLOSE = 0.02;
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const axis = new THREE.Vector3();

/** An asteroid field: every rock turning, with its ore showing. */
export class Field {
  readonly group = new THREE.Group();
  private readonly rocks: readonly Rock[];
  private readonly fine: THREE.InstancedMesh[];
  private readonly coarse: THREE.InstancedMesh[];
  private readonly ore = new Map<CommodityId, THREE.InstancedMesh>();

  constructor(place: Place, stage: Stage) {
    this.rocks = place.rocks;
    const { ground } = place.biome!;
    const make = (g: THREE.BufferGeometry, n: number) => {
      const mesh = new THREE.InstancedMesh(g, stage.lib.stone, Math.max(1, n));
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    const color = ground.mid;
    const by = (i: number) => this.rocks.filter((r) => r.shape === i).length;
    this.fine = asteroidShapes(color, 18).map((g, i) => make(g, by(i)));
    this.coarse = asteroidShapes(color, 5).map((g, i) => make(g, by(i)));
    for (const mesh of this.coarse) mesh.castShadow = false;
    for (const item of new Set(this.rocks.flatMap((r) => (r.item ? [r.item] : [])))) this.ore.set(item, make(asteroidOre(item), this.rocks.filter((r) => r.item === item).length));
  }

  /** `spent` holds the ids of rocks with nothing left in them. */
  update(time: number, eye: THREE.Vector3, spent: ReadonlySet<string>): void {
    const n = { fine: this.fine.map(() => 0), coarse: this.coarse.map(() => 0) };
    const ores = new Map<CommodityId, number>();
    for (const r of this.rocks) {
      p.set(r.pos.x, r.pos.y, r.pos.z);
      const near = r.r / p.distanceTo(eye) > CLOSE;
      q.setFromAxisAngle(axis.set(r.axis.x, r.axis.y, r.axis.z).normalize(), time * r.spin * 0.6);
      m.compose(p, q, s.setScalar(r.r));
      const set = near ? "fine" : "coarse";
      this[set][r.shape]!.setMatrixAt(n[set][r.shape]!++, m);
      if (!r.item || spent.has(r.id) || r.r / p.distanceTo(eye) < CLOSE * 0.4) continue;
      const i = ores.get(r.item) ?? 0;
      ores.set(r.item, i + 1);
      this.ore.get(r.item)!.setMatrixAt(i, m);
    }
    this.fine.forEach((mesh, i) => this.show(mesh, n.fine[i]!));
    this.coarse.forEach((mesh, i) => this.show(mesh, n.coarse[i]!));
    for (const [item, mesh] of this.ore) this.show(mesh, ores.get(item) ?? 0);
  }

  private show(mesh: THREE.InstancedMesh, n: number): void {
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [...this.fine, ...this.coarse, ...this.ore.values()]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
}
