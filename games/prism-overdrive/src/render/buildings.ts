import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ModuleKind, Piece } from "../world/architecture.ts";
import { CELL } from "../world/architecture.ts";
import { gem, glass } from "./furniture.ts";
import { Bin, crowd, type Item, type Part, patch, type Shared, stand } from "./kit.ts";

/** What a face does: 0 plain, 1 a seam of light, 2 a disc of an equalizer. */
type Use = 0 | 1 | 2;
type Place = readonly [x: number, y: number, z: number];

const mark = (g: THREE.BufferGeometry, use: Use): THREE.BufferGeometry => {
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  flat.deleteAttribute("uv");
  flat.computeVertexNormals();
  flat.setAttribute("aUse", new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position!.count).fill(use), 1));
  return flat;
};
const box = (w: number, h: number, d: number, at: Place, use: Use = 0, turn: Place = [0, 0, 0]) => mark(new THREE.BoxGeometry(w, h, d).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at), use);
/** A column with flat sides, from pairs of radius and height. */
const column = (sides: number, line: readonly (readonly [r: number, y: number])[], use: Use = 0) => mark(new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), sides).rotateY(Math.PI / sides), use);
const shard = (h: number, r: number, at: Place, lean: Place = [0, 0, 0]) => {
  const g = gem(5).translate(0, 0.9, 0).scale(r, h / 2.1, r).rotateX(lean[0]).rotateZ(lean[2]).translate(...at);
  g.computeVertexNormals();
  return g;
};

interface Model {
  solid?: () => THREE.BufferGeometry[];
  /** Parts made of cut glass. */
  glass?: () => THREE.BufferGeometry[];
}
/** Four fins and four seams of light round a post. */
const post = () => [column(8, [[2, 0], [2, 9]]), ...[0, 1, 2, 3].flatMap((i) => [box(0.5, 9, 5.2, [0, 4.5, 0], 0, [0, (i * Math.PI) / 4, 0]), box(0.16, 8.4, 4.3, [0, 4.5, 0], 1, [0, ((i + 0.5) * Math.PI) / 4, 0])])];
const discs = (from: number, n: number) => Array.from({ length: n }, (_, i) => column(18, [[0, from + i * 1.5], [2.9, from + i * 1.5], [3.1, from + i * 1.5 + 0.2], [3.1, from + i * 1.5 + 0.75], [2.9, from + i * 1.5 + 0.95], [0, from + i * 1.5 + 0.95]], 2));
const deck = (from: number, to: number) => [box(3.4, 0.5, to - from, [0, 1.4, (from + to) / 2]), box(0.12, 0.7, to - from, [1.7, 1.9, (from + to) / 2], 1), box(0.12, 0.7, to - from, [-1.7, 1.9, (from + to) / 2], 1), box(1, 1.2, to - from, [0, 0.7, (from + to) / 2])];

/** One model for each tile the solver can place. Each stands on y = 0 and fills a cell 9 m wide and 9 m high. */
const MODELS: Record<ModuleKind, Model> = {
  plinth: { solid: () => [column(8, [[0, -14], [4.4, -14], [4.4, 1.2], [3.9, 1.6], [3.9, 2.6], [3.3, 3.1], [3.3, 6.6], [2.6, 7.4], [2.2, 9]]), column(8, [[4.42, 0.6], [4.5, 0.75], [4.42, 0.9]], 1), column(8, [[3.35, 4.6], [3.46, 4.85], [3.35, 5.1]], 1)] },
  shaft: { solid: post },
  cap: { solid: () => [column(8, [[2, 0], [2.4, 1], [3.5, 2.2], [3.5, 3], [2.6, 3.5], [2.6, 5.2], [1.3, 6.4], [0, 6.4]]), column(8, [[3.52, 2.45], [3.64, 2.6], [3.52, 2.75]], 1)], glass: () => [shard(4.4, 1.5, [0, 5.6, 0])] },
  spire: { solid: () => [column(8, [[2, 0], [2.7, 1.2], [2.7, 1.9], [1.8, 2.6], [0, 2.6]]), column(8, [[2.72, 1.4], [2.82, 1.55], [2.72, 1.7]], 1)], glass: () => [shard(13, 1.7, [0, 1.6, 0]), shard(6, 0.95, [1.1, 1.6, 0.4], [0.1, 0, -0.32]), shard(5, 0.85, [-0.9, 1.6, -0.8], [-0.2, 0, 0.28])] },
  drum: { solid: () => [column(18, [[0, -14], [3.9, -14], [3.9, 1.4], [3.5, 1.8], [3.5, 2.6], [1.2, 3], [1.2, 9]]), column(18, [[3.92, 0.7], [4.02, 0.85], [3.92, 1]], 1), ...discs(3.3, 4)] },
  barLow: { solid: () => [column(10, [[1.2, 0], [1.2, 9]]), ...discs(0.3, 6)] },
  barTop: { solid: () => [column(10, [[1.2, 0], [1.2, 6.2], [0, 7.4]]), ...discs(0.3, 4)] },
  shoulder: { solid: () => [...[0, 1, 2, 3, 4].map((i) => box(1.1, 1.5, 3.6 - i * 0.22, [0.2 + i * 1.05, 0.7 + i * 1.05, 0], 0, [0, 0, 0.62])), column(8, [[2, 0], [2.7, 2], [2.7, 5.6], [1.4, 7], [0, 7]]), box(0.3, 4.4, 3.9, [2.4, 2.9, 0], 1, [0, 0, -0.95])] },
  span: {
    solid: () => {
      const out: THREE.BufferGeometry[] = [];
      // One metre stands for the whole width here, and the copy is stretched to fit the road.
      for (let i = 0; i < 14; i++) {
        const x = (i + 0.5) / 14 - 0.5;
        const y = 4.7 + 2.2 * Math.cos(x * Math.PI);
        out.push(box(0.074, 1.1, 3.2 - (i % 2) * 0.35, [x, y, 0]), box(0.05, 0.16, 3.4, [x, y - 0.6, 0], 1));
      }
      return out;
    },
  },
  walk: { solid: () => [...post(), ...deck(-CELL.along / 2, CELL.along / 2)] },
  walkEnd: { solid: () => [...post(), ...deck(-CELL.along / 2, 0)] },
  cluster: { glass: () => [shard(9, 1.8, [0, -1, 0], [0.05, 0, 0.06]), shard(6.4, 1.3, [1.9, -1, 0.6], [0.2, 0, -0.42]), shard(5.6, 1.2, [-1.8, -1, 0.9], [0.3, 0, 0.45]), shard(4.6, 1.1, [0.5, -1, -2], [-0.5, 0, -0.1]), shard(3.6, 0.9, [-1.6, -1, -1.7], [-0.4, 0, 0.35])] },
  float: { solid: () => [box(2.6, 8.4, 1.1, [0, 4.6, 0], 0, [0, 0, 0.1]), box(0.2, 7, 1.24, [-0.6, 4.6, 0], 1, [0, 0, 0.1]), box(0.2, 4, 1.24, [0.55, 5.4, 0], 1, [0, 0, 0.1])], glass: () => [shard(2.4, 0.7, [2.7, 3.4, 0.4]), shard(1.8, 0.6, [-2.6, 6, -0.3])] },
};

/** Everything the wave function collapse put beside the road. Seams follow the beat and discs show the bands. */
export class Buildings implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();

  constructor(pieces: readonly Piece[], shared: Shared) {
    const { bin } = this;
    const stone = bin.keep(
      patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.38, iridescence: 0.85, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 540 }), shared, {
        vertexHead: "attribute float aUse; attribute vec4 aExtra; varying float vUse; varying vec4 vExtra; varying float vLit; varying float vHigh;",
        vertex: /* glsl */ `
vUse = aUse; vExtra = aExtra; vHigh = position.y;
float disc = step(1.5, aUse);
// Each disc of an equalizer lights, and swells, once its band is loud enough to reach it.
float rung = aExtra.y * 9. + floor(position.y / 1.5) * 1.5;
vLit = disc * smoothstep(-.06, .06, bandAt(aExtra.x) * 1.05 - rung / 34.);
transformed.xz *= mix(1., .62 + .5 * vLit, disc);
// Things that hang in the air ride up and down.
transformed.y += aExtra.w * sin(uTime * .5 + aExtra.z * 40.) * 1.2;`,
        fragmentHead: "varying float vUse; varying vec4 vExtra; varying float vLit; varying float vHigh;",
        colour: /* glsl */ `
float worn = noise3(vWorld * vec3(.35, .9, .35));
vec3 stone = mix(ZENITH * .55 + .03, STRATA * .6, .3 + .5 * worn);
diffuseColor.rgb = mix(stone, vec3(.03), step(.5, vUse)) * (.7 + .5 * worn);`,
        rough: "roughnessFactor = clamp(.22 + .45 * worn, .1, 1.);",
        glow: /* glsl */ `
float seam = step(.5, vUse) * step(vUse, 1.5);
vec3 hue = mix(RAIL, ACCENT, step(.55, vExtra.z));
float climb = smoothstep(.75, 1., fract(vWorld.y * .035 - uTime * .4 + vExtra.z));
totalEmissiveRadiance += hue * seam * (.55 + 1.1 * climb + .8 * uPulse + .7 * bandAt(vExtra.x));
vec3 meter = mix(mix(RAIL, SUNLIGHT, smoothstep(.2, .6, (vExtra.y * 9. + vHigh) / 34.)), ACCENT, smoothstep(.6, .95, (vExtra.y * 9. + vHigh) / 34.));
totalEmissiveRadiance += meter * step(1.5, vUse) * (.05 + vLit * 1.25);
totalEmissiveRadiance += film(facing, 300. + 200. * worn) * pow(1. - facing, 4.) * .18;`,
      }),
    );
    const cut = bin.keep(glass(shared));
    const byKind = new Map<ModuleKind, Piece[]>();
    for (const p of pieces) {
      const list = byKind.get(p.kind);
      if (list) list.push(p);
      else byKind.set(p.kind, [p]);
    }
    for (const [kind, list] of byKind) {
      const items = list.map((p, i): Item => {
        const chance = ((Math.sin(p.p[0] * 12.9 + p.p[2] * 78.2 + i) * 43758.5) % 1 + 1) % 1;
        return { matrix: stand(new THREE.Matrix4(), p.p, p.r, p.u, p.t, [kind === "span" ? p.wide : 1, 1, 1]), extra: [p.band, p.level, chance, kind === "float" ? 1 : 0] };
      });
      const model = MODELS[kind];
      for (const [make, material] of [[model.solid, stone], [model.glass, cut]] as const) {
        if (!make) continue;
        const parts = make();
        const shape = bin.keep(mergeGeometries(parts));
        for (const g of parts) g.dispose();
        const own = material === cut ? items.map((i) => ({ ...i, extra: [i.extra![2]!, i.extra![0]!, 0, 0] })) : items;
        this.object.add(crowd(own, shape, material, bin, 420, 4));
      }
    }
    this.object.name = "buildings";
  }

  dispose(): void {
    this.bin.empty();
  }
}
