import * as THREE from "three";
import type { EnemyId } from "../../../content/enemies.ts";
import { PAINT, SIGNAL } from "../../../content/palette.ts";
import { Kit, octagon } from "../../kit.ts";
import type { Library } from "../../materials.ts";
import { bell, clutter } from "../ships/parts.ts";

/** Machines come apart into what stands, what aims and what walks. */
export interface EnemyModel {
  body: THREE.BufferGeometry;
  /** Turns to aim, around a point this high. */
  head?: THREE.BufferGeometry;
  neck?: number;
  /** One leg, hanging from the hip at the origin, and where the hips are. */
  leg?: { upper: THREE.BufferGeometry; lower: THREE.BufferGeometry; hips: readonly (readonly [number, number, number])[]; thigh: number };
  /** Drive nozzles, for flames. */
  nozzles: readonly (readonly [number, number, number, number])[];
}

const EYE = SIGNAL.hostile;
const RED = 0x7c2f27;

/** Two hooked wings round a stub of a cockpit, all patched. */
function raider(): EnemyModel {
  const k = new Kit();
  k.of("paint").loft([
    { z: -5.4, pts: octagon(-0.2, 0.2, -0.15, 0.15, 0.08) },
    { z: -3, pts: octagon(-0.75, 0.75, -0.45, 0.55, 0.3) },
    { z: 0.5, pts: octagon(-1.1, 1.1, -0.6, 0.85, 0.4) },
    { z: 3.4, pts: octagon(-0.8, 0.8, -0.5, 0.7, 0.35) },
  ], 0x4a433c);
  k.of("crystal", 0.8).loft([{ z: -3.2, pts: [[-0.4, 0.5], [0.4, 0.5], [0.3, 0.62], [-0.3, 0.62]] }, { z: -1.9, pts: [[-0.55, 0.62], [0.55, 0.62], [0.36, 1.05], [-0.36, 1.05]] }, { z: -0.2, pts: [[-0.6, 0.8], [0.6, 0.8], [0.4, 1.12], [-0.4, 1.12]] }], 0x3a100a);
  k.both((s) => {
    k.of("paint").slab([[-1.6, 0], [2.2, 0], [1, 3.6], [-2.6, 4.6], [-1.4, 3]], 0.26, RED, [s * 0.9, 0, 0.9], [Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2], 0.08);
    k.slab([[-3.8, 0], [0.6, 0], [1.6, 1.9], [-0.6, 1.5]], 0.2, 0x38332f, [s * 4.2, -0.2, -0.4], [0, -Math.PI / 2, s * 0.3], 0.06);
    k.of("metal").cyl(0.09, 0.11, 3.2, 0x55585a, [s * 1.9, -0.2, -2.4], [Math.PI / 2, 0, 0], 10);
    k.of("dark").box(0.42, 0.4, 1.8, PAINT.graphite, [s * 1.9, -0.2, -0.8], undefined, 0.1);
    k.of("paint").box(0.8, 0.06, 0.9, PAINT.ochre, [s * 2.4, 0.16, 0.9], [0, s * 0.3, 0]);
    k.of("lit", 5).box(0.06, 0.05, 0.9, EYE, [s * 0.92, 0.42, -2], [0, s * 0.12, 0], 0);
    bell(k, s * 0.85, 0.05, 3.9, 0.52, 0x38332f);
  });
  clutter(k, [0, 0.8, 1.8], [0, 0, 0], 1, 2.4, 8, 3, RED);
  return { body: k.build(), nozzles: [[-0.85, 0.05, 4, 0.5], [0.85, 0.05, 4, 0.5]] };
}

/** A slab-sided gunship with a bridge set back like a brow. */
function corvette(): EnemyModel {
  const k = new Kit();
  const plate = 0x3e4247;
  k.of("paint").loft([
    { z: -14, pts: octagon(-1, 1, -1.6, 0.4, 0.4) },
    { z: -8, pts: octagon(-3.2, 3.2, -2.6, 1.6, 1) },
    { z: 5, pts: octagon(-4, 4, -3, 2.4, 1.2) },
    { z: 12, pts: octagon(-3.2, 3.2, -2.4, 2, 1) },
  ], plate);
  k.box(4.6, 2, 5.6, 0x50555a, [0, 3, 4.6], undefined, 0.6).box(3.2, 1.2, 3, plate, [0, 4.3, 5.4], undefined, 0.4);
  k.of("crystal", 1).box(4.2, 0.5, 0.2, 0x4a140c, [0, 3.4, 1.8], undefined, 0.05).box(2.8, 0.36, 0.2, 0x4a140c, [0, 4.4, 3.86], undefined, 0.05);
  k.both((s) => {
    k.of("paint").loft([
      { z: -9, pts: octagon(s * 5.6 - 0.7, s * 5.6 + 0.7, -1.2, 0.8, 0.4) },
      { z: -4, pts: octagon(s * 5.4 - 1.3, s * 5.4 + 1.3, -2.2, 1.8, 0.8) },
      { z: 11, pts: octagon(s * 5.2 - 1.3, s * 5.2 + 1.3, -2, 1.6, 0.8) },
    ], 0x50555a);
    for (let i = 0; i < 4; i++) k.box(0.3, 2.2, 2.6, i % 2 ? RED : plate, [s * 6.75, -0.2, -2 + i * 3], [0, 0, s * 0.08], 0.1);
    k.of("dark").cyl(0.8, 1, 0.7, PAINT.graphite, [s * 4, 2.1, -6], undefined, 14).box(1.3, 0.8, 1.9, PAINT.slate, [s * 4, 2.6, -6.2], undefined, 0.2);
    for (const x of [-0.3, 0.3]) k.of("metal").cyl(0.1, 0.12, 2.8, 0x55585a, [s * 4 + x, 2.6, -8], [Math.PI / 2, 0, 0], 10);
    k.of("lit", 4).box(0.06, 0.12, 5, EYE, [s * 3.8, 0.4, -3], [0, s * 0.03, 0], 0);
    bell(k, s * 2, -0.4, 12.6, 1.5, plate);
    bell(k, s * 5.2, -0.2, 11.6, 1, plate);
  });
  k.of("metal").cyl(0.2, 0.26, 4, 0x55585a, [0, -2.4, -8], [Math.PI / 2, 0, 0], 12).rod([0.8, 5, 6], [0.8, 8.6, 6.6], 0.08, PAINT.steel, 6);
  k.of("paint").slab([[-3, 0], [2.4, 0], [3.4, 2.8], [1.4, 2.8]], 0.3, RED, [0, 2.2, 9.6], [0, -Math.PI / 2, 0]);
  clutter(k, [0, 2.45, -2], [0, 0, 0], 4, 7, 16, 8, plate);
  return { body: k.build(), nozzles: [[-2, -0.4, 12.9, 1.4], [2, -0.4, 12.9, 1.4], [-5.2, -0.2, 11.9, 0.9], [5.2, -0.2, 11.9, 0.9]] };
}

/** An eye in a cage of vanes. */
function drone(): EnemyModel {
  const k = new Kit();
  k.of("paint").ball(1.25, 0x8b8f8c, [0, 0, 0], undefined, 20);
  k.of("dark").torus(1.32, 0.14, PAINT.slate, [0, 0, 0], undefined, 30).torus(1.32, 0.1, PAINT.slate, [0, 0, 0], [0, Math.PI / 2, 0], 30).cyl(0.62, 0.8, 0.5, PAINT.graphite, [0, 0, -1.1], [-Math.PI / 2, 0, 0], 20);
  k.of("lit", 7).ball(0.36, EYE, [0, 0, -1.3], [1, 1, 0.5], 14);
  for (let i = 0; i < 4; i++) k.at([0, 0, 0], [0, 0, Math.PI / 4 + (i * Math.PI) / 2], () => {
    k.of("metal").rod([0, 1.1, 0], [0, 2.6, 0.4], 0.07, PAINT.steel, 6);
    k.of("paint").slab([[-0.5, 0], [0.5, 0], [0.3, 1.6], [-0.7, 1.3]], 0.1, 0x5e6466, [0, 1.9, 0.4], [0, Math.PI / 2, 0]).box(0.12, 0.4, 0.5, PAINT.warn, [0, 2.2, 0.4]);
  });
  k.of("metal").cyl(0.08, 0.1, 1.3, 0x55585a, [0, -0.75, -1.6], [Math.PI / 2, 0, 0], 10);
  return { body: k.build(), nozzles: [[0, 0, 1.3, 0.4]] };
}

/** A gun on a post that somebody forgot to switch off. */
function sentry(): EnemyModel {
  const base = new Kit();
  base.of("dark");
  for (let i = 0; i < 3; i++) base.at([0, 0, 0], [0, (i / 3) * Math.PI * 2, 0], () => base.rod([0, 0.95, 0.2], [0, 0.05, 1.05], 0.09, PAINT.slate, 8).cyl(0.2, 0.26, 0.12, PAINT.graphite, [0, 0.03, 1.05], undefined, 10));
  base.of("paint").cyl(0.24, 0.34, 1.1, 0x8b8f8c, [0, 0.95, 0], undefined, 12).of("dark").cyl(0.36, 0.3, 0.18, PAINT.graphite, [0, 1.5, 0], undefined, 16);
  base.of("lit", 2).torus(0.33, 0.02, EYE, [0, 1.42, 0], [Math.PI / 2, 0, 0], 20);
  const head = new Kit();
  head.of("paint").box(0.64, 0.54, 0.98, 0x8b8f8c, [0, 0, 0.05], undefined, 0.12).box(1.14, 0.36, 0.54, 0x5e6466, [0, 0.02, 0.1], undefined, 0.08).box(0.66, 0.08, 0.32, PAINT.warn, [0, 0.28, 0.1], undefined, 0.02);
  // Sensor ear dish & dorsal heat-sink fins give the sentry an unmistakable military turret silhouette.
  head.of("dark").box(0.36, 0.14, 0.06, PAINT.ink, [0, 0.06, -0.42], undefined, 0.015);
  head.of("metal").rod([-0.42, 0.26, 0.22], [-0.52, 0.66, 0.28], 0.024, PAINT.steel, 6).cyl(0.18, 0.04, 0.08, PAINT.ash, [-0.52, 0.62, 0.2], [Math.PI / 2 - 0.25, 0.2, 0], 12);
  head.both((s) => head.of("metal").cyl(0.055, 0.065, 1.24, 0x44484b, [s * 0.34, 0, -0.62], [Math.PI / 2, 0, 0], 10).of("dark").box(0.24, 0.28, 0.66, PAINT.slate, [s * 0.36, 0, 0], undefined, 0.05).cyl(0.088, 0.088, 0.22, PAINT.graphite, [s * 0.34, 0, -1.16], [Math.PI / 2, 0, 0], 10));
  head.of("lit", 5.5).box(0.3, 0.055, 0.03, EYE, [0, 0.06, -0.448], undefined, 0);
  return { body: base.build(), head: head.build(), neck: 1.9, nozzles: [] };
}

/** Four jointed legs under an armoured spider-carapace hull. */
function walker(): EnemyModel {
  const body = new Kit();
  body.of("paint").loft([
    { z: -1.08, pts: octagon(-0.28, 0.28, 1.18, 1.62, 0.12) },
    { z: -0.52, pts: octagon(-0.56, 0.56, 1.04, 1.84, 0.22) },
    { z: 0.52, pts: octagon(-0.6, 0.6, 1.04, 1.94, 0.24) },
    { z: 1.06, pts: octagon(-0.38, 0.38, 1.14, 1.72, 0.16) },
  ], 0x6f7a72);
  // Sloped dorsal carapace hood, cooling louvers, and recessed optic brow.
  body.box(0.62, 0.2, 1.06, 0x515b55, [0, 1.96, 0.16], undefined, 0.06).box(0.64, 0.04, 0.24, PAINT.warn, [0, 2.08, 0.14], undefined, 0.01);
  body.of("dark").box(0.54, 0.14, 0.14, PAINT.ink, [0, 1.52, -0.96], undefined, 0.025).box(0.38, 0.32, 0.66, PAINT.graphite, [0, 1.05, -0.32], undefined, 0.06);
  body.of("metal").cyl(0.072, 0.1, 0.98, 0x44484b, [0, 1.26, -0.96], [Math.PI / 2, 0, 0], 10).torus(0.095, 0.02, PAINT.brass, [0, 1.26, -1.28], undefined, 12);
  body.both((s) => {
    body.of("lit", 6).ball(0.068, EYE, [s * 0.16, 1.52, -1.03], undefined, 8);
    body.of("dark").box(0.14, 0.12, 0.56, PAINT.slate, [s * 0.42, 1.88, 0.22], [0, 0, -s * 0.22], 0.03);
  });
  body.of("metal").rod([0.32, 1.95, 0.62], [0.46, 2.8, 0.84], 0.02, PAINT.steel, 5);
  const upper = new Kit();
  upper.of("dark").ball(0.18, PAINT.slate, [0, 0, 0], undefined, 12);
  upper.of("paint").box(0.19, 0.9, 0.24, 0x6f7a72, [0, -0.45, 0], undefined, 0.05).of("metal").rod([0.08, -0.1, -0.12], [0.08, -0.82, -0.09], 0.026, PAINT.steel, 6).of("dark").ball(0.14, PAINT.graphite, [0, -0.9, 0], undefined, 10);
  const lower = new Kit();
  lower.of("dark").rod([0, 0, 0], [0, -1.05, 0], 0.082, PAINT.slate, 8, 0.045).box(0.18, 0.52, 0.17, 0x515b55, [0, -0.35, 0.02], undefined, 0.04).cyl(0.05, 0.16, 0.12, PAINT.graphite, [0, -1.05, 0], undefined, 8);
  return { body: body.build(), leg: { upper: upper.build(), lower: lower.build(), hips: [[-0.58, 1.35, -0.45], [0.58, 1.35, -0.45], [-0.58, 1.35, 0.55], [0.58, 1.35, 0.55]], thigh: 0.9 }, nozzles: [] };
}

const BUILD: Readonly<Record<EnemyId, () => EnemyModel>> = { raider, corvette, drone, sentry, walker };
export const enemyModel = (id: EnemyId): EnemyModel => BUILD[id]();

export interface EnemyRig {
  group: THREE.Group;
  head: THREE.Object3D | null;
  legs: { hip: THREE.Object3D; knee: THREE.Object3D; phase: number }[];
  model: EnemyModel;
}

/** One of them, ready to pose. Geometry is shared between all of a kind. */
export function rigEnemy(model: EnemyModel, lib: Library): EnemyRig {
  const group = new THREE.Group();
  const add = (g: THREE.BufferGeometry, to: THREE.Object3D) => {
    const m = new THREE.Mesh(g, lib.prop);
    m.castShadow = m.receiveShadow = true;
    to.add(m);
    return m;
  };
  add(model.body, group);
  let head: THREE.Object3D | null = null;
  if (model.head) {
    head = new THREE.Object3D();
    head.position.y = model.neck!;
    add(model.head, head);
    group.add(head);
  }
  const legs = (model.leg?.hips ?? []).map((h, i) => {
    const hip = new THREE.Object3D();
    hip.position.set(...h);
    hip.rotation.order = "YXZ";
    hip.rotation.y = Math.atan2(h[0], h[2] * 1.6);
    add(model.leg!.upper, hip);
    const knee = new THREE.Object3D();
    knee.position.y = -model.leg!.thigh;
    add(model.leg!.lower, knee);
    hip.add(knee);
    group.add(hip);
    return { hip, knee, phase: i === 0 || i === 3 ? 0 : Math.PI };
  });
  return { group, head, legs, model };
}

export function disposeEnemy(m: EnemyModel): void {
  for (const g of [m.body, m.head, m.leg?.upper, m.leg?.lower]) g?.dispose();
}
