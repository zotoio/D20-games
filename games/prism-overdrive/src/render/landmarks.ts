import { Noise2D, SeededRng } from "@demos/core";
import * as THREE from "three";
import type { CircuitDef } from "../content/circuits.ts";
import type { Plant } from "../world/scatter.ts";
import type { Track } from "../world/track.ts";
import { glass } from "./furniture.ts";
import { Bin, crowd, type Frame, type Item, type Part, type Shared, Sheet, shader } from "./kit.ts";

const ROCK_FORMS = 3;

/** Floating islands: flat on top, with roots of rock underneath. */
function island(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 4);
  const n = new Noise2D(seed);
  const p = g.attributes.position!;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const r = 0.78 + 0.34 * n.fbm(v.x * 1.7 + v.y, v.z * 1.7 - v.y * 0.6, 3);
    v.multiplyScalar(r);
    if (v.y > 0.34) v.y = 0.34 + (v.y - 0.34) * 0.16;
    else if (v.y < 0) v.y *= 1.35 + 0.5 * n.ridged(v.x * 2.4, v.z * 2.4, 2);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export class Rocks implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();

  constructor(rocks: readonly Plant[], shared: Shared) {
    const { bin } = this;
    const material = bin.keep(
      shader(shared, {
        vertex: /* glsl */ `
attribute vec4 aExtra; varying vec3 vP, vN, vO; varying vec4 vExtra;
void main() {
  vO = position; vExtra = aExtra;
  vec4 w = instanceMatrix * vec4(position, 1.);
  vP = w.xyz; vN = normalize(mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
        fragment: /* glsl */ `
varying vec3 vP, vN, vO; varying vec4 vExtra;
void main() {
  vec3 to = vP - cameraPosition; float dist = length(to); vec3 d = to / dist;
  vec3 n = normalize(vN);
  float a = noise3(vP * .35), b = noise3(vP * 1.4);
  n = normalize(n + (vec3(b, a, 1. - b) - .5) * .5);
  float bed = floor(vP.y * .8 + a * 2.);
  vec3 rock = mix(GROUND, STRATA, hash1(bed)) * (.55 + .6 * b);
  float grass = smoothstep(.55, .85, vN.y);
  vec3 c = mix(rock, FLORA * .42, grass * .8);
  c *= .16 * HORIZON + .1 + SUNLIGHT * max(dot(n, uSun), 0.) * 1.3 + ACCENT * max(-n.y, 0.) * .22;
  float facing = clamp(-dot(n, d), 0., 1.);
  float h = vP.y / 2.2, px = max(fwidth(h), 1e-4);
  float line = 1. - smoothstep(0., 1.5, abs(fract(h - .5) - .5) / px);
  c += CONTOUR * line * smoothstep(.8, .15, px) * (1. - grass) * (.14 + .5 * bandAt(floor(vExtra.x * 16.)));
  // Veins of crystal, lit from inside.
  float vein = smoothstep(.045, .0, abs(a - .5)) * (1. - grass);
  c += mix(ACCENT, RAIL, vExtra.y) * vein * (.4 + .9 * uBass);
  c += film(facing, 320. + 200. * a) * pow(1. - facing, 3.) * .2;
  gl_FragColor = vec4(hazed(c, d, dist), 1.);
}`,
      }),
    );
    for (let form = 0; form < ROCK_FORMS; form++) {
      const mine = rocks.filter((r) => r.form === form);
      if (!mine.length) continue;
      const items = mine.map((r): Item => ({ matrix: new THREE.Matrix4().makeRotationY(r.spin).scale(new THREE.Vector3(r.size, r.size, r.size)).setPosition(...r.p), extra: [r.tint, (r.tint * 9.1) % 1, 0, 0] }));
      this.object.add(crowd(items, bin.keep(island(form + 3)), material, bin, 400));
    }
    this.object.name = "rocks";
  }

  dispose(): void {
    this.bin.empty();
  }
}

/** One petal of cut crystal, pointing up from the origin, bent outwards by `open`. */
function petals(count: number, open: number, high: number, wide: number, turn: number, out: number[]): void {
  const rows = [[0, 0.1], [0.3, 0.75], [0.6, 1], [0.85, 0.5], [1, 0]] as const;
  for (let i = 0; i < count; i++) {
    const a = turn + (i / count) * Math.PI * 2;
    const at = (k: number, w: number, side: number): [number, number, number] => {
      const lean = open * k ** 1.4;
      const r = Math.sin(lean) * high * k + 0.12 + (side === 0 ? 0.13 * w : 0);
      const y = Math.cos(lean) * high * k;
      const x = side * w * wide;
      return [Math.cos(a) * r - Math.sin(a) * x, y, Math.sin(a) * r + Math.cos(a) * x];
    };
    for (let j = 0; j + 1 < rows.length; j++) {
      const [[k0, w0], [k1, w1]] = [rows[j]!, rows[j + 1]!];
      for (const s of [-1, 1]) {
        const [m0, m1, e0, e1] = [at(k0, w0, 0), at(k1, w1, 0), at(k0, w0, s), at(k1, w1, s)];
        const faces = s < 0 ? [m0, e0, m1, m1, e0, e1] : [m0, m1, e0, m1, e1, e0];
        // Both sides, so that a petal can be seen from inside the flower.
        for (const p of [...faces, ...[...faces].reverse()]) out.push(...p);
      }
    }
  }
}

/** Lotus crystals that ride on the water, with a needle in the middle. */
export class Lotus implements Part {
  readonly object: THREE.Group;
  private readonly bin = new Bin();

  constructor(spires: readonly Plant[], shared: Shared) {
    const { bin } = this;
    const p: number[] = [];
    petals(9, 1.25, 1.05, 0.26, 0, p);
    petals(7, 0.8, 1.15, 0.24, 0.35, p);
    petals(5, 0.36, 1.35, 0.2, 0.1, p);
    petals(4, 0.03, 2.3, 0.1, 0, p);
    const g = bin.keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    const material = bin.keep(glass(shared, { tint: "mix(ACCENT, CONTOUR, smoothstep(-.5, 1., sin(vP.y * .5 - uTime + vExtra.x * 6.))) * (.6 + bandAt(floor(vExtra.x * 16.)))" }));
    const items = spires.map((s): Item => ({ matrix: new THREE.Matrix4().makeRotationY(s.spin).scale(new THREE.Vector3(s.size, s.size, s.size)).setPosition(...s.p), extra: [s.tint, s.spin, 0, 0] }));
    this.object = crowd(items, g, material, bin, 400);
    this.object.name = "lotus";
  }

  dispose(): void {
    this.bin.empty();
  }
}

/** Moons that broke and never fell apart: each piece moves out from the middle with the bass. */
export class Moons implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();
  private readonly orbits: { mesh: THREE.Mesh; far: number; turn: number; lift: number; speed: number; spin: number }[] = [];

  constructor(count: number, seed: number, shared: Shared) {
    const { bin } = this;
    const rng = new SeededRng(seed).fork("moons");
    const material = bin.keep(
      shader(shared, {
        vertex: /* glsl */ `
attribute vec4 aChunk; varying vec3 vN, vO, vP; varying float vId, vCore;
void main() {
  vId = aChunk.w; vO = position; vCore = step(length(position), .93);
  float open = .1 + .16 * hash1(vId * 7.) + .05 * uBass;
  float a = sin(uTime * .1 + vId * 9.) * .1;
  vec3 q = position - aChunk.xyz;
  q.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xy;
  vec3 p = q + aChunk.xyz * (1. + open);
  vN = normalize(mat3(modelMatrix) * normal);
  vP = (modelMatrix * vec4(p, 1.)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
        fragment: /* glsl */ `
varying vec3 vN, vO, vP; varying float vId, vCore;
void main() {
  vec3 d = normalize(vP - cameraPosition);
  vec3 n = normalize(vN);
  float a = noise3(vO * 4.), b = noise3(vO * 13.);
  float crater = smoothstep(.3, .26, length(fract(vO.xy * 2.3 + a * .5) - .5));
  vec3 skin = mix(STRATA, HORIZON, a * .8) * (.5 + .5 * b) * (1. - crater * .3);
  float sun = max(dot(n, uSun) + .12, 0.);
  vec3 c = skin * SUNLIGHT * sun * 1.5 + ZENITH * .2;
  // What was inside: still hot.
  vec3 hot = mix(ACCENT, SUNLIGHT, smoothstep(.95, .3, length(vO))) * (1. + .5 * uBass);
  c = mix(c, hot * (.6 + .7 * b), vCore);
  float line = smoothstep(.06, .0, abs(fract(vO.y * 7. + a) - .5));
  c += CONTOUR * line * .16 * (1. - vCore);
  // The air between here and there.
  c = mix(c, skyBase(d), .3);
  gl_FragColor = vec4(c, 1.);
}`,
      }),
    );
    for (let i = 0; i < count; i++) {
      const g = bin.keep(fracture(rng.fork(`moon ${i}`), 9));
      const mesh = new THREE.Mesh(g, material);
      mesh.scale.setScalar(rng.range(120, 230) * (i ? 0.62 : 1));
      mesh.frustumCulled = false;
      this.orbits.push({ mesh, far: rng.range(1700, 2300), turn: -0.9 + i * 1.5 + rng.range(-0.2, 0.2), lift: rng.range(0.2, 0.46), speed: rng.range(0.004, 0.008) * (i % 2 ? -1 : 1), spin: rng.range(0.01, 0.03) });
      this.object.add(mesh);
    }
    this.object.name = "moons";
  }

  update({ time, camera }: Frame): void {
    for (const o of this.orbits) {
      const a = o.turn + time * o.speed;
      o.mesh.position.set(Math.sin(a) * o.far, o.far * o.lift, -Math.cos(a) * o.far).add(camera.position);
      o.mesh.rotation.set(0.3, time * o.spin, 0.2);
    }
  }

  dispose(): void {
    this.bin.empty();
  }
}

/** A ball cut into `n` pieces along the borders between random points, each piece closed towards the middle. */
function fracture(rng: SeededRng, n: number): THREE.BufferGeometry {
  const seeds = Array.from({ length: n }, () => new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize());
  const ball = new THREE.IcosahedronGeometry(1, 14);
  const p = ball.attributes.position!;
  const [position, normal, chunk]: number[][] = [[], [], []];
  const c = new THREE.Vector3();
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  const owner: number[] = [];
  const near = (q: THREE.Vector3) => seeds.reduce((best, s, i) => (s.dot(q) > seeds[best]!.dot(q) ? i : best), 0);
  const edges = new Map<string, { a: THREE.Vector3; b: THREE.Vector3; id: number }>();
  const name = (q: THREE.Vector3) => `${q.x.toFixed(4)},${q.y.toFixed(4)},${q.z.toFixed(4)}`;
  const face = (id: number, pts: readonly THREE.Vector3[], ns: readonly THREE.Vector3[]) =>
    pts.forEach((q, i) => {
      position!.push(q.x, q.y, q.z);
      normal!.push(ns[i]!.x, ns[i]!.y, ns[i]!.z);
      chunk!.push(seeds[id]!.x, seeds[id]!.y, seeds[id]!.z, id);
    });
  for (let i = 0; i < p.count; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(p, i + k));
    const id = near(c.copy(v[0]).add(v[1]).add(v[2]));
    owner.push(id);
    face(id, v, v);
    for (const [a, b] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]] as const) {
      const other = edges.get(`${name(b)}|${name(a)}`);
      if (!other) edges.set(`${name(a)}|${name(b)}`, { a: a.clone(), b: b.clone(), id });
      else if (other.id !== id)
        for (const [from, to, who] of [[b, a, id], [other.b, other.a, other.id]] as const) {
          // A wall from the crust down to a small core, once for each side of the crack.
          const [lowA, lowB] = [from.clone().multiplyScalar(0.25), to.clone().multiplyScalar(0.25)];
          const nn = new THREE.Vector3().crossVectors(to.clone().sub(from), lowA.clone().sub(from)).normalize();
          const top = [from.clone().multiplyScalar(0.92), to.clone().multiplyScalar(0.92)] as const;
          face(who, [top[0], top[1], lowA, top[1], lowB, lowA], Array(6).fill(nn));
          face(who, [from, to, top[0], to, top[1], top[0]], Array(6).fill(nn));
        }
    }
  }
  ball.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position!, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal!, 3));
  g.setAttribute("aChunk", new THREE.Float32BufferAttribute(chunk!, 4));
  return g;
}

const CURTAIN = { across: 90, up: 10 } as const;

/** Aurora: curtains that hang in the sky and show the high bands, and tunnels of the same light round the road. */
export class Aurora implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();
  private readonly level = { value: 1 };

  constructor(def: CircuitDef, track: Track, seed: number, shared: Shared) {
    const { bin } = this;
    const rng = new SeededRng(seed).fork("aurora");
    const flat = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uLevel: this.level } } as const;
    const curtain = bin.keep(
      shader(shared, {
        ...flat,
        vertex: /* glsl */ `
attribute vec4 aRoad; varying vec4 vAt; varying float vFade;
void main() {
  vAt = aRoad;
  vec3 p = position;
  float a = aRoad.x * 30. + aRoad.z * 17.;
  p.xz += vec2(sin(a * .31 + uTime * .11), cos(a * .23 - uTime * .09)) * 60. + vec2(sin(a * 1.7 + uTime * .3), cos(a * 1.3)) * 14.;
  p.y += sin(a * .4 + uTime * .16) * 30.;
  p += cameraPosition * vec3(1., .6, 1.);
  gl_Position = (projectionMatrix * viewMatrix * vec4(p, 1.)).xyww;
}`,
        fragment: /* glsl */ `
uniform float uLevel; varying vec4 vAt;
void main() {
  float x = vAt.x, y = vAt.y;
  float fine = noise2(vec2(x * 210. + vAt.z * 9., uTime * .35)) * .6 + noise2(vec2(x * 60., uTime * .22 + vAt.z)) * .6;
  float band = bandAt(floor(x * 16.));
  float tall = .4 + .3 * fine + .45 * band;
  float body = smoothstep(0., .05, y) * pow(max(1e-4, 1. - y / tall), 1.6) * step(y, tall);
  float ends = smoothstep(0., .18, x) * smoothstep(1., .82, x);
  vec3 c = mix(FLORA, ACCENT, smoothstep(.05, .75, y / tall + .2 * sin(x * 9. + vAt.z)));
  c = mix(c, CONTOUR, smoothstep(.12, .0, y) * .7);
  gl_FragColor = vec4(c * body * ends * (.35 + .75 * fine) * uLevel * .85, 1.);
}`,
      }),
    );
    for (let i = 0; i < def.aurora.curtains; i++) {
      const sheet = new Sheet();
      const from = rng.range(0, 6.28);
      const span = rng.range(1, 1.9);
      const r = rng.range(900, 1500);
      const low = def.ground === "void" ? rng.range(-300, 380) : rng.range(160, 420);
      for (let y = 0; y <= CURTAIN.up; y++) {
        for (let x = 0; x <= CURTAIN.across; x++) {
          const a = from + (x / CURTAIN.across) * span;
          const k = y / CURTAIN.up;
          sheet.point([Math.cos(a) * r, low + k * 520, Math.sin(a) * r], [0, 1, 0], x / CURTAIN.across, k, i);
        }
        if (y) sheet.join(CURTAIN.across + 1);
      }
      const mesh = new THREE.Mesh(bin.keep(sheet.build()), curtain);
      mesh.frustumCulled = false;
      mesh.renderOrder = 12;
      this.object.add(mesh);
    }

    const tunnel = bin.keep(
      shader(shared, {
        ...flat,
        vertex: "attribute vec4 aRoad; varying vec4 vAt; varying vec3 vP; void main() { vAt = aRoad; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }",
        fragment: /* glsl */ `
uniform float uLevel; varying vec4 vAt; varying vec3 vP;
void main() {
  float a = vAt.y, s = vAt.x;
  float fold = noise2(vec2(a * 5. + s * .02, s * .03 - uTime * 1.1)) + .5 * noise2(vec2(a * 13., s * .09 - uTime * 2.));
  float threads = smoothstep(.42, .5, fract(a * 4. + s * .012 + fold * .35)) * smoothstep(.58, .5, fract(a * 4. + s * .012 + fold * .35));
  float hoop = smoothstep(.1, .0, abs(fract(s / 24. - uTime * .7) - .5));
  float ends = smoothstep(0., .22, vAt.z) * smoothstep(1., .78, vAt.z);
  vec3 c = mix(FLORA, ACCENT, .5 + .5 * sin(a * 6.28 + s * .02)) * (threads * 1.2 + fold * .1) + CONTOUR * hoop * (.12 + .5 * uBass);
  float near = smoothstep(3., 26., length(vP - cameraPosition));
  gl_FragColor = vec4(c * ends * near * uLevel * .6, 1.);
}`,
      }),
    );
    const places = Array.from({ length: def.aurora.tunnels }, (_, i) => track.wrap(track.length * ((i + 0.35 + rng.range(-0.08, 0.08)) / Math.max(1, def.aurora.tunnels))));
    for (const from of places) {
      const long = 190;
      const sheet = new Sheet();
      for (let i = 0; i <= 48; i++) {
        const s = from + (i / 48) * long;
        const e = track.edges(s);
        const [mid, wide] = [(e[0] + e[1]) / 2, (e[1] - e[0]) / 2 + 9];
        for (let k = 0; k <= 28; k++) {
          const a = (k / 28) * Math.PI * 2;
          const at = track.place(s, mid + Math.cos(a) * wide, 4 + Math.sin(a) * (track.half + 7));
          sheet.point(at.p, at.u, s, k / 28, i / 48);
        }
        if (i) sheet.join(29);
      }
      const mesh = new THREE.Mesh(bin.keep(sheet.build()), tunnel);
      mesh.renderOrder = 24;
      this.object.add(mesh);
    }
    this.object.name = "aurora";
  }

  update({ levels }: Frame): void {
    this.level.value = levels.aurora;
    this.object.visible = levels.aurora > 0.02;
  }

  dispose(): void {
    this.bin.empty();
  }
}
