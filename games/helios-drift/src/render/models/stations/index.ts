import { SeededRng } from "@demos/core";
import * as THREE from "three";
import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { StationKind } from "../../../content/stations.ts";
import { Kit, type P3 } from "../../kit.ts";
import type { Library } from "../../materials.ts";
import { lump } from "../forms.ts";
import { buildStationAgents, type StationAgents } from "../agents.ts";
import { clinging, dockArm, drum, pad, truss, WARM, windowRow, type StationModel } from "./parts.ts";

const TAU = Math.PI * 2;

/** A wheel somebody keeps adding to. */
const freeport: StationModel = (k, rim, lights) => {
  const bodies = [0x8c7a62, 0x6d7479, PAINT.bone, PAINT.clay, 0x5b6872] as const;
  drum(k, [0, 0, -4], 17, 96, 0x8c7a62, 6);
  clinging(k, 16.6, -46, 40, 34, 4, bodies);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    windowRow(lights, [Math.cos(a) * 17.2, Math.sin(a) * 17.2, 28], [0, Math.PI / 2, a], 14, 8, 7, 4, i);
  }
  // The wheel: habitats strung round a reinforced truss rim, varied with domes, pipes, and docking pods.
  const R = 92;
  rim.of("dark").torus(R, 2.5, PAINT.slate, [0, 0, -14], undefined, 96, 8);
  rim.torus(R - 9.5, 1.2, PAINT.slate, [0, 0, -14], undefined, 96, 6);
  rim.of("metal").torus(R + 3.6, 0.85, PAINT.steel, [0, 0, -14], undefined, 96, 6);
  const rng = new SeededRng(8);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    rim.at([Math.cos(a) * (R - 2), Math.sin(a) * (R - 2), -14], [0, 0, a - Math.PI / 2], () => {
      const h = rng.range(8, 17);
      const w = rng.range(15, 21);
      const d = rng.range(15, 26);
      rim.of("paint").box(w, h, d, rng.pick(bodies), [0, -h * 0.32, 0], undefined, 1.2);
      rim.of("dark").box(w * 0.84, 1.1, d * 0.84, PAINT.graphite, [0, h * 0.18, 0], undefined, 0.25);
      // Connecting pressurized spine tube & varied rooftop domes/tanks break up the silhouette.
      rim.of("metal").cyl(1.4, 1.4, w + 4, PAINT.steel, [0, -h * 0.12, -d * 0.32], [0, 0, Math.PI / 2], 10);
      if (i % 5 === 1) rim.of("gloss").ball(d * 0.24, PAINT.bone, [0, h * 0.22, 0], [1, 0.65, 1], 14);
      else if (i % 5 === 3) rim.of("paint").cyl(2.6, 2.6, d * 0.62, PAINT.ochre, [-w * 0.22, h * 0.28, 0], [Math.PI / 2, 0, 0], 12);
      windowRow(rim, [0, -h * 0.32, d / 2 + 0.02], [0, 0, 0], w * 0.8, h * 0.6, 6, 3, i);
      if (i % 4 === 0) rim.of("metal").rod([3, h * 0.2, 2], [4, h * 0.2 + 12, 3], 0.25, PAINT.steel, 5).of("lit", 9).ball(0.6, 0xff5a3c, [4, h * 0.2 + 12, 3], undefined, 6);
      if (i % 3 === 0) rim.of("lit", 2.4).box(w * 0.6, 1.5, 0.3, rng.pick([SIGNAL.instrument, 0x5fc0d8, 0xe0569c, SIGNAL.resource]), [0, h * 0.1, d / 2 + 0.6], undefined, 0);
    });
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.2;
    truss(rim, [Math.cos(a) * 16, Math.sin(a) * 16, -14], [Math.cos(a) * (R - 8), Math.sin(a) * (R - 8), -14], 5);
    rim.of("paint").rod([Math.cos(a) * 16, Math.sin(a) * 16, -14], [Math.cos(a) * (R - 8), Math.sin(a) * (R - 8), -14], 1.7, 0x6d7479, 10);
  }
  // Paired thermal/solar radiator wing arrays aft of the wheel give unmistakable orbital scale.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    k.at([0, 0, -64], [0, 0, a], () => {
      truss(k, [10, 0, 0], [66, 0, 0], 2.4, PAINT.slate);
      for (const s of [-1, 1]) {
        k.of("crystal", 0.22).box(46, 0.35, 11, 0x1a2c3d, [39, 0, s * 7.5], undefined, 0.1);
        k.of("metal").box(46, 0.45, 0.5, PAINT.brass, [39, 0, s * 13.1], undefined, 0.06);
      }
    });
  }
  // A market lit from inside, hanging under the hub.
  k.of("paint").box(30, 9, 34, 0x6d5a48, [0, -23, 20], undefined, 1.4);
  windowRow(lights, [0, -23, 37.1], [0, 0, 0], 26, 6, 13, 3, 3);
  lights.of("lit", 3).box(18, 1.8, 0.4, SIGNAL.instrument, [0, -17.6, 37.6], undefined, 0);
  drum(k, [0, 0, -72], 9, 30, PAINT.ash, 3);
  k.of("gloss").lathe([[0, 0], [9, 1.4], [15, 5], [19, 10], [18.4, 10.2], [14, 5.6], [8, 2], [0, 0.8]], PAINT.bone, [0, 4, -90], [-Math.PI / 2 - 0.4, 0, 0], 36);
};

/** A needle in rings of glass, white and quiet. */
const spire: StationModel = (k, _rim, lights) => {
  const white = 0xd7d4ca;
  k.of("gloss").lathe([[0, -128], [1.2, -100], [3, -78], [9, -52], [13, -18], [15, 6], [12, 34], [6, 66], [2.4, 96], [0.8, 124], [0, 138]], white, [0, 0, 0], undefined, 24);
  k.of("dark");
  for (const [y, r] of [[-40, 11], [-18, 13.4], [6, 15.4], [22, 13.8], [46, 10]] as const) k.torus(r, 0.7, PAINT.slate, [0, y, 0], [Math.PI / 2, 0, 0], 40, 6);
  for (const [y, r, n] of [[-8, 62, 12], [26, 44, 9]] as const) {
    k.of("gloss").torus(r, 3.4, white, [0, y, 0], [Math.PI / 2, 0, 0], 80, 10);
    k.of("crystal", 0.5).torus(r, 2.6, 0x3c5a58, [0, y + 1.7, 0], [Math.PI / 2, 0, 0], 80, 8);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const p = (q: number, h: number): P3 => [Math.cos(a) * q, h, Math.sin(a) * q];
      k.of("metal").rod(p(12, y - 4), p(r - 3, y), 0.5, PAINT.steel, 6);
      // Gardens under glass.
      k.of("paint").cyl(5, 5.6, 3, white, p(r, y + 1.5), undefined, 16);
      k.of("crystal", 0.9).ball(4.6, i % 3 ? 0x2c6a4a : 0x6a3a5c, p(r, y + 3), [1, 0.8, 1], 14);
      lights.of("lit", 4).ball(0.5, i % 2 ? 0x7fd8c0 : WARM, p(r + 4.4, y), undefined, 6);
    }
  }
  for (let i = 0; i < 6; i++) windowRow(lights, [Math.cos((i / 6) * TAU) * 14.6, 12, Math.sin((i / 6) * TAU) * 14.6], [0, Math.PI / 2 - (i / 6) * TAU, 0], 8, 16, 5, 9, i + 2);
  // Petals of dark glass that follow the star.
  for (let i = 0; i < 8; i++) k.at([0, 72, 0], [0, (i / 8) * TAU, 0], () => {
    k.of("dark").slab([[-3, 6], [3, 6], [6, 46], [0, 54], [-6, 46]], 0.5, 0x1c2833, [0, 0, 0], [-1.1, 0, 0], 0.1).of("metal").rod([0, 0, 0], [0, 24, -46], 0.4, PAINT.brass, 5);
  });
};

/** Drums, conveyors and a rock half eaten. */
const hub: StationModel = (k, _rim, lights) => {
  const c: number = 0xa07a42;
  k.of("stone").add(lump(74, { seed: 41, detail: 14, rough: 0.34, craters: 16, smooth: true, scale: [1.1, 0.8, 0.9] }), 0x5e5448, [-18, -46, -50]);
  drum(k, [0, 8, 6], 20, 62, c, 5);
  drum(k, [44, 16, -8], 15, 44, 0x6d7479, 4);
  drum(k, [-46, 20, 0], 15, 44, PAINT.ash, 4);
  for (const x of [20, -20]) truss(k, [x * 0.9, 12, 2], [x * 1.7, 17, -2], 7);
  clinging(k, 19.6, -22, 30, 22, 7, [c, PAINT.slate, PAINT.bone, PAINT.rust]);
  // Conveyors run from the workings to the crushers.
  for (const [a, b] of [[[-52, -14, -60], [-46, 6, -18]], [[10, -8, -84], [4, -6, -26]], [[40, -22, -58], [44, 2, -26]]] as [P3, P3][]) {
    truss(k, a, b, 5, PAINT.ochre);
    k.of("rubber").rod([a[0], a[1] + 2.6, a[2]], [b[0], b[1] + 2.6, b[2]], 1.6, PAINT.ink, 6);
    lights.of("lit", 8).ball(0.7, 0xffd9a0, [a[0], a[1] + 6, a[2]], undefined, 6);
  }
  for (let i = 0; i < 5; i++) k.of("dark").cyl(5, 7, 11, PAINT.slate, [-30 + i * 15, 33 + (i % 2) * 3, 4], undefined, 8).of("metal").cyl(5.4, 5.4, 1.4, PAINT.ochre, [-30 + i * 15, 39 + (i % 2) * 3, 4], undefined, 8);
  truss(k, [-44, 44, 4], [44, 44, 4], 6);
  for (let i = 0; i < 6; i++) windowRow(lights, [Math.cos((i / 6) * TAU) * 20.4, 8 + Math.sin((i / 6) * TAU) * 20.4, 22], [0, Math.PI / 2, (i / 6) * TAU], 12, 8, 6, 3, i + 9);
  k.of("paint").box(26, 7, 12, 0x6d7479, [0, 8, 42], undefined, 1);
  windowRow(lights, [0, 8, 48.1], [0, 0, 0], 22, 4, 11, 2, 5);
  for (const x of [-9, 9]) k.of("metal").rod([x, 40, 6], [x, 76, 6], 0.6, PAINT.steel, 6).of("lit", 10).ball(0.9, 0xff4a30, [x, 77, 6], undefined, 6);
};

/** Stacks, furnaces and a gantry you could park a corvette under. */
const foundry: StationModel = (k, _rim, lights) => {
  const c = 0x6b4a3a;
  const fire = 0xff7a22;
  k.of("paint").box(96, 26, 66, c, [0, -6, -16], undefined, 3).box(70, 16, 54, 0x4e4944, [0, 14, -18], undefined, 2);
  k.of("dark").box(100, 3, 70, PAINT.graphite, [0, -20, -16], undefined, 0.8).box(98, 2, 68, PAINT.graphite, [0, 6, -16], undefined, 0.6);
  for (let i = 0; i < 5; i++) {
    const x = -36 + i * 18;
    k.of("metal").cyl(4.4, 6.4, 62, i % 2 ? 0x7a5a48 : 0x5c5650, [x, 44, -34], undefined, 20);
    k.of("dark");
    for (const y of [24, 42, 60, 73]) k.torus(5.9 - (y - 20) * 0.026, 0.6, PAINT.slate, [x, y, -34], [Math.PI / 2, 0, 0], 24, 5);
    k.of("paint").cyl(4.6, 4.6, 5, i % 2 ? PAINT.bone : PAINT.clay, [x, 66, -34], undefined, 20);
    lights.of("lit", 5).cyl(3.6, 3.6, 0.4, fire, [x, 75.2, -34], undefined, 16).of("lit", 9).ball(0.7, 0xff4a30, [x + 5, 72, -34], undefined, 6);
  }
  // Furnace mouths down the front, with what they pour running in channels.
  for (let i = 0; i < 4; i++) {
    const x = -33 + i * 22;
    k.of("dark").box(15, 16, 6, PAINT.slate, [x, -8, 18], undefined, 1);
    lights.of("lit", 4.6).box(9, 7, 0.4, fire, [x, -8, 21.1], undefined, 0);
    for (let j = 0; j < 4; j++) k.of("metal").box(0.7, 7.6, 0.8, 0x2c2622, [x - 3.6 + j * 2.4, -8, 21.5], undefined, 0.1);
    lights.of("lit", 3.6).box(1.6, 0.3, 14, fire, [x, -17.6, 27], undefined, 0);
    k.of("dark").box(3.4, 1.6, 15, PAINT.graphite, [x, -18.6, 27], undefined, 0.2);
  }
  for (const s of [-1, 1]) {
    for (const z of [-30, 30]) truss(k, [s * 60, -20, z], [s * 60, 44, z], 6, PAINT.ochre);
    k.of("gloss").ball(13, 0x8f8a80, [s * 62, 0, -44], undefined, 24).of("dark").torus(13.2, 0.8, PAINT.slate, [s * 62, 0, -44], [Math.PI / 2, 0, 0], 30, 5);
  }
  truss(k, [-62, 46, 30], [62, 46, 30], 7, PAINT.ochre);
  truss(k, [-62, 46, -30], [62, 46, -30], 7, PAINT.ochre);
  k.of("dark").box(8, 5, 66, PAINT.slate, [18, 43, 0], undefined, 0.6).of("metal").rod([18, 41, 10], [18, 20, 10], 0.4, PAINT.steel, 5).of("paint").box(9, 6, 12, PAINT.ochre, [18, 18, 10], undefined, 0.5);
  windowRow(lights, [0, 15, 9.2], [0, 0, 0], 60, 9, 26, 4, 14);
  for (let i = 0; i < 6; i++) k.of("metal").pipe([[-46 + i * 4, 7, 17], [-46 + i * 4, 13 + i, 19], [-10 + i * 9, 13 + i, 19], [-10 + i * 9, 22, 8]], 1, i % 2 ? PAINT.brass : PAINT.steel, 8);
};

/** Where the docking arm leaves the hull and what colour it is, and how high the thing sits when it is built on the ground. */
const KINDS: Readonly<Record<StationKind, { build: StationModel; arm: readonly [z: number, color: number]; stand: number }>> = {
  hub: { build: hub, arm: [44, 0xa07a42], stand: 15 },
  spire: { build: spire, arm: [14, 0xd7d4ca], stand: 30 },
  freeport: { build: freeport, arm: [40, 0x8c7a62], stand: 60 },
  foundry: { build: foundry, arm: [17, 0x6b4a3a], stand: 15 },
};

export interface StationRig {
  group: THREE.Group;
  rim: THREE.Object3D | null;
  agents: StationAgents;
  dispose(): void;
}

/** A station centred on the origin with its dock towards +z. On the ground it brings its own foundations and pad. */
export function buildStation(kind: StationKind, surface: boolean, lib: Library): StationRig {
  const body = new Kit();
  const rim = new Kit();
  const lights = new Kit();
  const group = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const add = (k: Kit, at: THREE.Object3D, y = 0, z = 0, s = 1) => {
    if (k.empty) return null;
    const g = k.build();
    ownedGeos.push(g);
    const m = new THREE.Mesh(g, lib.hull);
    m.castShadow = m.receiveShadow = true;
    m.position.set(0, y, z);
    m.scale.setScalar(s);
    at.add(m);
    return m;
  };
  const { build, arm, stand } = KINDS[kind];
  build(body, rim, lights);
  if (!surface) dockArm(body, lights, ...arm);
  else {
    // The same yard at half size, dug in.
    const base = new Kit();
    base.of("dark").cyl(50, 58, 40, PAINT.graphite, [0, -17, 0], undefined, 12).of("paint").cyl(49, 50, 1, PAINT.slate, [0, 3.2, 0], undefined, 12);
    add(base, group);
    const deck = new Kit();
    const lamps = new Kit();
    pad(deck, lamps);
    add(deck, group, 0, 130);
    add(lamps, group, 0, 130);
  }
  const s = surface ? 0.55 : 1;
  const y = surface ? stand : 0;
  add(body, group, y, 0, s);
  const wheel = add(rim, group, y, 0, s);
  add(lights, group, y, 0, s);
  const agents = buildStationAgents(surface, lib);
  group.add(agents.group);
  return {
    group,
    rim: wheel,
    agents,
    dispose: () => {
      agents.dispose();
      for (const g of ownedGeos) g.dispose();
    },
  };
}
