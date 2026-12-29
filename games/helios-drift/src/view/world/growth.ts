import * as THREE from "three";
import { QUALITY } from "../../content/settings.ts";
import type { ScatterKind } from "../../content/biomes/index.ts";
import type { Place } from "../../game/place.ts";
import { growthShapes } from "../../render/models/scatter/index.ts";
import { cellsAround, type CellRef } from "../../world/scatter.ts";
import type { Stage } from "../stage.ts";

const NEAR = 2;
const FAR = 6;
/** Metres past which growths with many parts use their lighter build. */
const LITE: Partial<Record<ScatterKind, number>> = { canopy: 200, fern: 45, spore: 55 };
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const up = new THREE.Vector3();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const frustum = new THREE.Frustum();
const eye = new THREE.Vector3();
const focus = new THREE.Vector3();
const sunward = new THREE.Vector3();

/** One version of one growth. The three meshes share its instances out by what each has to be drawn for. */
interface Shape {
  /** Every instance in the ring, as metres from its base. */
  readonly all: Float32Array;
  count: number;
  readonly radius: number;
  /** Close enough to drop a shadow on what the player sees. */
  readonly caster: THREE.InstancedMesh;
  readonly plain: THREE.InstancedMesh;
  readonly lite: THREE.InstancedMesh | null;
}

interface Row {
  readonly far: boolean;
  readonly casts: boolean;
  readonly lite: number;
  readonly shapes: readonly Shape[];
  /** Edible forage variants with soft glow marks; same length/order as `shapes`. */
  readonly ripe: readonly Shape[] | null;
}

/** Plants, rocks and ruins round the player. */
export class Growths {
  readonly group = new THREE.Group();
  private readonly place: Place;
  private readonly stage: Stage;
  private readonly rows: readonly Row[];
  /** Instances are placed from a spot nearby, as metres from the core would be too coarse. */
  private readonly base = { near: new THREE.Vector3(), far: new THREE.Vector3() };
  private at = { near: "", far: "" };
  /** Harvested forage ids; skipped when filling instance buffers. */
  gone: ReadonlySet<string> = new Set();

  constructor(place: Place, stage: Stage) {
    this.place = place;
    this.stage = stage;
    this.rows = place.biome!.scatter.map((d, i) => {
      const cells = d.far ? (FAR * 2 + 1) ** 2 : (NEAR * 2 + 1) ** 2;
      const room = Math.ceil(d.count * 1.3 * cells);
      const ripeRoom = d.forage ? Math.ceil(room * Math.min(1, d.forage.chance * 1.4 + 0.08)) : 0;
      const seed = place.planet!.seed + i;
      const casts = (d.scale[1] ?? 1) > 0.5;
      const lite = LITE[d.kind] !== undefined ? LITE[d.kind]! * QUALITY[stage.quality].lodBias * stage.adaptiveLodBias : undefined;
      const light = lite ? growthShapes(d, seed, true) : null;
      const ripeLight = d.forage && lite ? growthShapes(d, seed, true, true) : null;
      const mesh = (g: THREE.BufferGeometry, shadow: boolean, slots: number) => {
        const mesh = new THREE.InstancedMesh(g, stage.lib.stone, slots);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return mesh;
      };
      const make = (geos: THREE.BufferGeometry[], farGeos: THREE.BufferGeometry[] | null, slots: number): Shape[] =>
        geos.map((g, k) => {
          g.computeBoundingSphere();
          const ball = g.boundingSphere!;
          return { all: new Float32Array(slots * 16), count: 0, radius: ball.center.length() + ball.radius, caster: mesh(g, true, slots), plain: mesh(g, false, slots), lite: farGeos && mesh(farGeos[k]!, false, slots) };
        });
      const shapes = make(growthShapes(d, seed), light, room);
      const ripe = d.forage ? make(growthShapes(d, seed, false, true), ripeLight, Math.max(8, ripeRoom)) : null;
      return { far: d.far ?? false, casts, lite: lite ?? Number.POSITIVE_INFINITY, shapes, ripe };
    });
  }

  /** Forces the next update to rebuild near and far rings (after forage depletes or regrows). */
  invalidate(): void {
    this.at = { near: "", far: "" };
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
    const base = this.base[far ? "far" : "near"].copy(eye).setLength(radius);
    for (const row of this.rows)
      if (row.far === far)
        for (const shape of [...row.shapes, ...(row.ripe ?? [])]) {
          shape.count = 0;
          for (const mesh of [shape.caster, shape.plain, shape.lite]) mesh?.position.copy(base);
        }
    for (const c of cells) {
      for (const g of grove.cell(c, far).items) {
        if (g.edible && this.gone.has(g.id)) continue;
        const row = this.rows[g.def]!;
        const bank = g.edible && row.ripe ? row.ripe : row.shapes;
        const shape = bank[Math.floor(g.turn * 97) % bank.length]!;
        if (shape.count * 16 >= shape.all.length) continue;
        up.set(g.up.x, g.up.y, g.up.z);
        p.set(g.dir.x, g.dir.y, g.dir.z).multiplyScalar(radius + g.h).sub(base);
        q.setFromUnitVectors(Y, up).multiply(turn.setFromAxisAngle(Y, g.turn));
        m.compose(p, q, s.setScalar(g.scale)).toArray(shape.all, shape.count++ * 16);
      }
    }
  }

  /** Picks what this frame has to draw: what the camera sees, and what could drop a shadow into the lit box. */
  cull(): void {
    if (!this.group.visible) return;
    const { camera, sun } = this.stage;
    camera.updateMatrixWorld();
    // The shadow box is `reach` either side of the line from the ground it covers to the sun, and longer than it is wide.
    const reach = sun.castShadow ? sun.shadow.camera.right * Math.SQRT2 : -1;
    const depth = sun.shadow.camera.far / 2;
    sunward.copy(sun.position).sub(sun.target.position).normalize();
    for (const far of [false, true]) {
      const base = this.base[far ? "far" : "near"];
      frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(new THREE.Matrix4().makeTranslation(base)));
      eye.copy(camera.position).sub(base);
      focus.copy(sun.target.position).sub(base);
      for (const row of this.rows) if (row.far === far) for (const shape of [...row.shapes, ...(row.ripe ?? [])]) this.sort(row, shape, row.casts ? reach : -1, depth);
    }
  }

  private sort(row: Row, shape: Shape, reach: number, depth: number): void {
    const { all, caster, plain, lite } = shape;
    const { planes } = frustum;
    const far = row.lite ** 2;
    caster.count = plain.count = 0;
    if (lite) lite.count = 0;
    for (let i = 0, o = 0; i < shape.count; i++, o += 16) {
      const [x, y, z] = [all[o + 12]!, all[o + 13]!, all[o + 14]!];
      const r = shape.radius * Math.hypot(all[o]!, all[o + 1]!, all[o + 2]!);
      let into: THREE.InstancedMesh | null = null;
      if (reach > 0) {
        const [dx, dy, dz] = [x - focus.x, y - focus.y, z - focus.z];
        const along = dx * sunward.x + dy * sunward.y + dz * sunward.z;
        if (Math.abs(along) < depth + r && dx * dx + dy * dy + dz * dz - along * along < (reach + r) ** 2) into = caster;
      }
      if (!into) {
        if (planes.some((f) => f.normal.x * x + f.normal.y * y + f.normal.z * z + f.constant < -r)) continue;
        into = lite && (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 > far ? lite : plain;
      }
      const to = into.instanceMatrix.array;
      const at = into.count++ * 16;
      for (let k = 0; k < 16; k++) to[at + k] = all[o + k]!;
    }
    for (const mesh of [caster, plain, lite]) {
      if (!mesh) continue;
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const row of this.rows)
      for (const shape of [...row.shapes, ...(row.ripe ?? [])])
        for (const mesh of [shape.caster, shape.plain, shape.lite]) {
          mesh?.geometry.dispose();
          mesh?.dispose();
        }
  }
}
