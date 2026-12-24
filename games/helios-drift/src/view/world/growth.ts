import * as THREE from "three";
import type { Place } from "../../game/place.ts";
import { growthShapes, HAS_LITE } from "../../render/models/scatter/index.ts";
import { cellsAround, type CellRef } from "../../world/scatter.ts";
import type { Stage } from "../stage.ts";

const NEAR = 2;
const FAR = 6;
/** Metres past which a growth with a lighter build uses it. A cell more than looks needed, as rings refill once a cell. */
const LITE = 260;
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const up = new THREE.Vector3();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

/** Plants, rocks and ruins round the player, one instanced mesh for each shape. */
export class Growths {
  readonly group = new THREE.Group();
  private readonly place: Place;
  /** By scatter row, then by variation. A row with lighter builds has them after the full ones. */
  private readonly meshes: THREE.InstancedMesh[][];
  private readonly rows: readonly { far: boolean }[];
  /** How many variations each row has, not counting lighter builds. */
  private readonly kinds: number[] = [];
  private at = { near: "", far: "" };

  constructor(place: Place, stage: Stage) {
    this.place = place;
    const biome = place.biome!;
    this.rows = biome.scatter.map((d) => ({ far: d.far ?? false }));
    this.meshes = biome.scatter.map((d, i) => {
      const cells = d.far ? (FAR * 2 + 1) ** 2 : (NEAR * 2 + 1) ** 2;
      const room = Math.ceil(d.count * 1.3 * cells);
      const seed = place.planet!.seed + i;
      const shapes = growthShapes(d, seed);
      this.kinds.push(shapes.length);
      if (HAS_LITE.has(d.kind)) shapes.push(...growthShapes(d, seed, true));
      return shapes.map((g) => {
        const mesh = new THREE.InstancedMesh(g, stage.lib.stone, room);
        mesh.count = 0;
        mesh.castShadow = (d.scale[1] ?? 1) > 0.5;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return mesh;
      });
    });
  }

  /** Grows missing cells for up to `ms`, and only shows a new ring once it is whole. */
  update(eye: THREE.Vector3, altitude: number, ms: number): boolean {
    this.group.visible = altitude < 5000;
    if (!this.group.visible) return true;
    const until = performance.now() + ms;
    return this.ring(eye, true, until) && this.ring(eye, false, until);
  }

  private ring(eye: THREE.Vector3, far: boolean, until: number): boolean {
    const grove = this.place.grove!;
    const { radius } = grove.planet;
    const l = eye.length();
    const cells = cellsAround(radius, { x: eye.x / l, y: eye.y / l, z: eye.z / l }, far ? FAR : NEAR);
    const mid = cellsAround(radius, { x: eye.x / l, y: eye.y / l, z: eye.z / l }, 0)[0]!;
    const key = `${mid.face}/${mid.i}/${mid.j}`;
    const which = far ? "far" : "near";
    if (this.at[which] === key) return true;
    for (const c of cells) {
      if (grove.has(c, far)) continue;
      if (performance.now() > until) return false;
      grove.cell(c, far);
    }
    this.fill(cells, far, eye);
    this.at[which] = key;
    return true;
  }

  private fill(cells: readonly CellRef[], far: boolean, eye: THREE.Vector3): void {
    const grove = this.place.grove!;
    const { radius } = grove.planet;
    // Instances are placed from a spot nearby, as metres from the core would be too coarse.
    const base = eye.clone().setLength(radius);
    const n = this.meshes.map((v) => v.map(() => 0));
    this.meshes.forEach((v, i) => {
      if (this.rows[i]!.far === far) for (const mesh of v) mesh.position.copy(base);
    });
    for (const c of cells) {
      for (const g of grove.cell(c, far).items) {
        up.set(g.up.x, g.up.y, g.up.z);
        p.set(g.dir.x, g.dir.y, g.dir.z).multiplyScalar(radius + g.h);
        const row = this.meshes[g.def]!;
        const kinds = this.kinds[g.def]!;
        const k = (Math.floor(g.turn * 97) % kinds) + (row.length > kinds && p.distanceTo(eye) > LITE ? kinds : 0);
        const mesh = row[k]!;
        const i = n[g.def]![k]!;
        if (i >= mesh.instanceMatrix.count) continue;
        n[g.def]![k] = i + 1;
        p.sub(base);
        q.setFromUnitVectors(Y, up).multiply(turn.setFromAxisAngle(Y, g.turn));
        mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(g.scale)));
      }
    }
    this.meshes.forEach((v, i) => {
      if (this.rows[i]!.far !== far) return;
      v.forEach((mesh, k) => {
        mesh.count = n[i]![k]!;
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
      });
    });
  }

  dispose(): void {
    for (const mesh of this.meshes.flat()) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
}
