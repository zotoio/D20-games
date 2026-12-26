import * as THREE from "three";
import { MOUTH, type Track } from "../world/track.ts";
import { add, cross, scale, sub, unit, type V3 } from "../world/vec.ts";
import { Bin, type Part, patch, type Shared, Sheet, shader, stand } from "./kit.ts";

/** Most craft that can light the road at once. */
export const LAMPS = 8;
const ACROSS = 15;
const ROW = 2.5;
const RAIL = 2.4;

/** A stretch of road with one unbroken surface. */
interface Run {
  from: number;
  to: number;
  edges(s: number): readonly [number, number];
}

function runs(track: Track): Run[] {
  const { split, half, length } = track;
  if (!split) return [{ from: 0, to: length, edges: () => [-half, half] }];
  const mouth = (split.b - split.a) * MOUTH;
  const [from, to] = [split.a + mouth, split.b - mouth];
  const near = half + split.gap;
  const far = near + split.half * 2;
  return [
    { from: to, to: from + length, edges: (s) => track.edges(s) },
    { from, to, edges: () => [-half, half] },
    { from, to, edges: () => (split.side > 0 ? [near, far] : [-far, -near]) },
  ];
}

/**
 * The ribbon: a dark deck that keeps its middle quiet, bright edges, a keel under it, and a wall of
 * light on each side that shows the music. Built in pieces of about 200 m so that the ones out of sight are skipped.
 */
export class Road implements Part {
  readonly object = new THREE.Group();
  /** For each craft: where it is, and how strong its light is. Then the colour of that light. */
  readonly lamps = Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -999, 0, 0));
  readonly lampColours = Array.from({ length: LAMPS }, () => new THREE.Color());
  private readonly bin = new Bin();

  constructor(track: Track, shared: Shared) {
    const lit = { uLamps: { value: this.lamps }, uLampColours: { value: this.lampColours }, uLong: { value: track.length } };
    const deck = this.bin.keep(
      patch(new THREE.MeshPhysicalMaterial({ color: 0x0b0c12, metalness: 0.3, roughness: 0.46, specularIntensity: 0.55, clearcoat: 0.28, clearcoatRoughness: 0.2, envMapIntensity: 0.5 }), shared, {
        uniforms: lit,
        vertexHead: "attribute vec4 aRoad; varying vec4 vRoad;",
        vertex: "vRoad = aRoad;",
        fragmentHead: /* glsl */ `
varying vec4 vRoad;
uniform vec4 uLamps[${LAMPS}];
uniform vec3 uLampColours[${LAMPS}];
uniform float uLong;
float bar(float d, float w) { float px = fwidth(d); return 1. - smoothstep(w - px, w + px, abs(d)); }`,
        colour: /* glsl */ `
float edge = min(vRoad.y - vRoad.z, vRoad.w - vRoad.y);
float mid = abs(vRoad.y);
float plate = hash2(vec2(floor(vRoad.x / 7.5), floor((vRoad.y + 40.) / 3.8)));
float seam = max(bar(abs(fract(vRoad.x / 7.5) - .5) * 7.5 - 3.75, .03), bar(abs(fract((vRoad.y + 40.) / 3.8) - .5) * 3.8 - 1.9, .025)) * smoothstep(.6, .1, fwidth(vRoad.x));
diffuseColor.rgb = mix(GROUND * .1, vec3(.02, .022, .032), .55) * (.7 + .6 * plate) * (1. - seam * .7);
float under = 0.; vec3 glowing = vec3(0.);
for (int i = 0; i < ${LAMPS}; i++) {
  vec3 d = vWorld - uLamps[i].xyz;
  float r2 = dot(d, d);
  under = max(under, exp(-r2 * .22));
  glowing += uLampColours[i] * uLamps[i].w * exp(-r2 * .11);
}
diffuseColor.rgb *= 1. - under * .8;`,
        rough: "roughnessFactor = clamp(roughnessFactor + (plate - .5) * .22 + seam * .3, .08, 1.);",
        glow: /* glsl */ `
float quiet = smoothstep(4.5, .6, edge);
// The edge line, and a second, thinner one inside it.
float line = bar(edge - .45, .17) + .3 * bar(edge - 1.15, .045);
float soft = exp(-edge * 1.5) * .28;
float run = fract((vRoad.x - uTime * 34.) / 62.);
float comet = smoothstep(.72, 1., run) * smoothstep(0., .03, 1. - run);
vec3 rail = mix(RAIL, ACCENT, step(vRoad.y, 0.) * .85);
vec3 g = rail * (line * (1.15 + .9 * comet + .5 * uPulse) + soft * (1. + .8 * uBass));
// Arrows that point the way, faint in the middle and brighter to the sides.
float a = fract((vRoad.x - mid * .8) / 26.);
float arrow = smoothstep(.0, .01, a) * smoothstep(.055, .035, a) * smoothstep(1.2, 2., edge);
g += CONTOUR * arrow * (.05 + .22 * quiet) * (.7 + .6 * uPulse);
// A film of oil that only shows at a slant.
float oil = fbm2(vRoad.xy * vec2(.05, .16));
g += film(facing, 260. + 420. * oil) * pow(1. - facing, 4.) * .13 * (.4 + quiet);
// The start: a chequered band.
float start = min(vRoad.x, uLong - vRoad.x);
float chess = mod(floor(vRoad.x / 1.4 + 10.) + floor((vRoad.y + 40.) / 1.4), 2.);
g += SUNLIGHT * chess * step(abs(start), 2.8) * .75;
totalEmissiveRadiance += g * (1. - under * .5) + glowing * (.55 + .5 * oil);`,
      }),
    );
    deck.side = THREE.FrontSide;
    const keel = this.bin.keep(
      patch(new THREE.MeshStandardMaterial({ color: 0x14161f, metalness: 0.75, roughness: 0.42 }), shared, {
        vertexHead: "attribute vec4 aRoad; varying vec4 vRoad;",
        vertex: "vRoad = aRoad;",
        fragmentHead: "varying vec4 vRoad;",
        colour: "diffuseColor.rgb = mix(vec3(.05, .055, .075), STRATA * .32, .35);",
        glow: /* glsl */ `
float rib = smoothstep(.06, .0, abs(fract(vRoad.x / 15.) - .5)) * step(.5, vRoad.y);
float lip = step(vRoad.y, .5);
totalEmissiveRadiance += ACCENT * rib * (.4 + 1.1 * bandAt(mod(floor(vRoad.x / 15.), 16.))) + RAIL * lip * .55;`,
      }),
    );
    const wall = this.bin.keep(
      shader(shared, {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertex: "attribute vec4 aRoad; varying vec4 vRoad; varying vec3 vP; void main() { vRoad = aRoad; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }",
        fragment: /* glsl */ `
varying vec4 vRoad; varying vec3 vP;
void main() {
  float y = vRoad.y;
  float dist = length(vP - cameraPosition);
  // One bar for each band, standing side by side along the wall.
  float at = vRoad.x / 2.;
  float px = fwidth(at);
  float level = bandAt(mod(floor(at), 16.));
  float gap = mix(smoothstep(.5, .5 - max(px, .06), abs(fract(at) - .5) + .1), .8, smoothstep(.25, .6, px));
  float steps = mix(step(.24, fract(y * 9.)), .76, smoothstep(.3, .8, fwidth(y * 9.)));
  float bar = step(y, .16 + level * .8) * gap * steps;
  vec3 c = mix(RAIL, ACCENT, step(.5, vRoad.z) * .85);
  c = mix(c, CONTOUR, y * .7);
  float top = smoothstep(.05, .0, abs(y - .97));
  float a = bar * (.42 - .22 * y) + top * .5 + pow(1. - y, 5.) * .5;
  gl_FragColor = vec4(c * a * exp(-dist * uHaze * 2.2), 1.);
}`,
      }),
    );
    const n = track.count;
    const up = (s: number): V3 => track.ups[Math.round(track.wrap(s) / track.step) % n]!;
    for (const run of runs(track)) {
      const pieces = Math.max(1, Math.round((run.to - run.from) / 200));
      for (let i = 0; i < pieces; i++) {
        const [a, b] = [run.from + ((run.to - run.from) * i) / pieces, run.from + ((run.to - run.from) * (i + 1)) / pieces];
        const rows = Math.ceil((b - a) / ROW);
        const [top, low, side] = [new Sheet(), new Sheet(), new Sheet()];
        for (let j = 0; j <= rows; j++) {
          const s = a + ((b - a) * j) / rows;
          const [l, r] = run.edges(s);
          const w = track.wrap(s);
          for (let k = 0; k < ACROSS; k++) {
            const x = l + ((r - l) * k) / (ACROSS - 1);
            const at = track.place(s, x);
            top.point(at.p, at.u, w, x, l, r);
          }
          if (j) top.join(ACROSS);
          this.keel(low, track, s, l, r, w);
          if (j) low.join(10, true);
          for (const [e, x] of [[0, l], [1, r]] as const) {
            const at = track.place(s, x);
            side.point(add(at.p, scale(at.u, 0.2)), up(s), w, 0, e);
            side.point(add(at.p, scale(at.u, RAIL)), up(s), w, 1, e);
          }
          if (j) {
            const c = side.count;
            for (const o of [0, 2]) side.index.push(c - 8 + o, c - 7 + o, c - 4 + o, c - 7 + o, c - 3 + o, c - 4 + o);
          }
        }
        low.position.length && this.add(low, keel, 0);
        this.add(top, deck, 1);
        this.add(side, wall, 30);
      }
    }
    if (track.def.anchor === "ground") this.object.add(this.piers(track, keel));
  }

  private add(sheet: Sheet, material: THREE.Material, order: number): void {
    const mesh = new THREE.Mesh(this.bin.keep(sheet.build()), material);
    mesh.renderOrder = order;
    this.object.add(mesh);
  }

  /** The underside: a lip along each edge and a hull between them. */
  private keel(sheet: Sheet, track: Track, s: number, l: number, r: number, w: number): void {
    const wide = r - l;
    const line: readonly (readonly [number, number])[] = [[l + 0.02, 0.02], [l - 0.1, 0.42], [l - 0.55, 0.3], [l - 0.6, -0.5], [l + wide * 0.22, -1.5], [r - wide * 0.22, -1.5], [r + 0.6, -0.5], [r + 0.55, 0.3], [r + 0.1, 0.42], [r - 0.02, 0.02]];
    const at = line.map(([x, y]) => track.place(s, x, y));
    at.forEach((q, i) => {
      const [a, b] = [at[Math.max(0, i - 1)]!.p, at[Math.min(at.length - 1, i + 1)]!.p];
      const lip = i > 1 && i < 8 ? 1 : 0;
      sheet.point(q.p, unit(cross(sub(b, a), q.t)).map((v) => -v) as V3, w, lip, i);
    });
  }

  /** Legs, where there is ground to stand on. */
  private piers(track: Track, material: THREE.Material): THREE.InstancedMesh {
    const g = this.bin.keep(new THREE.CylinderGeometry(1, 1.7, 1, 6, 1, true).translate(0, -0.5, 0));
    const road = new Float32Array(g.attributes.position!.count * 4).map((_, i) => (i % 4 === 1 ? 1 : i % 4 === 0 ? 100 : 0));
    g.setAttribute("aRoad", new THREE.BufferAttribute(road, 4));
    const at = track.lanes(Math.round(46 / track.step)).filter((l) => l.place.p[1] > 4);
    const mesh = this.bin.keep(new THREE.InstancedMesh(g, material, at.length));
    const m = new THREE.Matrix4();
    at.forEach(({ place }, i) => mesh.setMatrixAt(i, stand(m, add(place.p, scale(place.u, -1.4)), [1, 0, 0], [0, 1, 0], [0, 0, -1], [1, place.p[1] + 30, 1])));
    return mesh;
  }

  dispose(): void {
    this.bin.empty();
  }
}
