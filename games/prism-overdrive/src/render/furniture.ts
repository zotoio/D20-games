import * as THREE from "three";
import { PAD, RAMP, RING } from "../content/tuning.ts";
import type { Surface, Track } from "../world/track.ts";
import { add, scale } from "../world/vec.ts";
import { Bin, type Part, patch, type Shared, Sheet, shader, stand } from "./kit.ts";

/** A gem with flat faces, taller than wide. */
export function gem(sides = 6): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.42, 0.62, 0.9, sides, 1).toNonIndexed();
  const top = new THREE.ConeGeometry(0.42, 0.75, sides, 1).translate(0, 0.825, 0).toNonIndexed();
  const low = new THREE.ConeGeometry(0.62, 0.55, sides, 1).rotateX(Math.PI).translate(0, -0.725, 0).toNonIndexed();
  const parts = [g, top, low];
  const p = parts.flatMap((x) => [...x.attributes.position!.array]);
  for (const x of parts) x.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  out.computeVertexNormals();
  return out;
}

/** Cut glass. It bends the sky through itself, a little differently for each colour. Crystals, panes and shards share it. */
export function glass(shared: Shared, o: { instanced?: boolean; tint?: string; uniforms?: Record<string, THREE.IUniform> } = {}): THREE.ShaderMaterial {
  return shader(shared, {
    uniforms: o.uniforms ?? {},
    vertex: /* glsl */ `
attribute vec4 aExtra;
varying vec3 vP, vN; varying vec4 vExtra;
void main() {
  vExtra = aExtra;
  mat4 m = modelMatrix * instanceMatrix;
  vP = (m * vec4(position, 1.)).xyz;
  vN = normalize(mat3(m) * normal);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
    fragment: /* glsl */ `
varying vec3 vP, vN; varying vec4 vExtra;
void main() {
  vec3 to = vP - cameraPosition;
  float dist = length(to);
  vec3 d = to / dist;
  vec3 n = normalize(vN); if (dot(n, d) > 0.) n = -n;
  float facing = clamp(-dot(n, d), 0., 1.);
  vec3 seen = vec3(skyBase(refract(d, n, .72)).r, skyBase(refract(d, n, .68)).g, skyBase(refract(d, n, .64)).b);
  vec3 off = skyBase(reflect(d, n));
  float fresnel = .05 + .95 * pow(1. - facing, 4.);
  vec3 oil = film(facing, 240. + 380. * vExtra.x);
  vec3 c = mix(seen * mix(CONTOUR, oil, .5) * 1.1, off, fresnel);
  c += ${o.tint ?? "mix(ACCENT, FLORA, step(.5, vExtra.x))"} * (.22 + .5 * pow(1. - facing, 2.)) * (1. + .7 * uPulse);
  c += SUNLIGHT * pow(max(dot(reflect(d, n), uSun), 0.), 60.) * 2.5;
  gl_FragColor = vec4(hazed(c, d, dist), 1.);
}`,
  });
}

const UV = "varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }";

/** Everything on the road that the rules know about: ramps, boost pads, warp rings, crystals and boost barriers. */
export class Furniture implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();
  private readonly crystals: THREE.InstancedMesh;
  private readonly panes: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  private readonly at: THREE.Matrix4[];
  private readonly flash: { value: number }[] = [];
  private readonly shown: boolean[];

  constructor(track: Track, shared: Shared) {
    const { bin } = this;
    const { ramps, pads, rings, crystals, barriers } = track.features;

    const wedge = bin.keep(
      patch(new THREE.MeshPhysicalMaterial({ color: 0x10121a, metalness: 0.6, roughness: 0.3, clearcoat: 0.7, side: THREE.DoubleSide }), shared, {
        vertexHead: "attribute vec4 aRoad; varying vec4 vRoad;",
        vertex: "vRoad = aRoad;",
        fragmentHead: "varying vec4 vRoad;",
        glow: /* glsl */ `
float k = vRoad.x, x = abs(vRoad.y);
float run = fract(k * 4. - uTime * 1.6 + x * .5);
float chevron = smoothstep(.5, .55, run) * smoothstep(1., .95, run) * step(.5, vRoad.z);
float rim = smoothstep(.1, .06, 1. - x) + smoothstep(.96, .98, k);
totalEmissiveRadiance += SUNLIGHT * chevron * .55 * (1. - x * .4) + ACCENT * rim * 1.5 + ACCENT * (1. - vRoad.z) * .25;`,
      }),
    );
    for (const r of ramps) {
      const sheet = new Sheet();
      for (let i = 0; i <= 12; i++) {
        const k = i / 12;
        const y = RAMP.height * k ** 1.6 + 0.03;
        for (const [x, h, face] of [[-1, 0, 0], [-1, y, 0], [-1, y, 1], [0, y, 1], [1, y, 1], [1, y, 0], [1, 0, 0]] as const) {
          const at = track.place(r.s + k * RAMP.length, r.x + x * RAMP.halfWidth, h);
          sheet.point(at.p, face ? at.u : scale(at.r, x), k, x, face);
        }
        if (i) sheet.join(7);
      }
      this.object.add(new THREE.Mesh(bin.keep(sheet.build()), wedge));
    }

    const padMaterial = bin.keep(
      shader(shared, {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        vertex: "attribute vec4 aRoad; varying vec2 vAt; void main() { vAt = aRoad.xy; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }",
        fragment: /* glsl */ `
varying vec2 vAt;
void main() {
  float x = abs(vAt.y);
  float k = fract(vAt.x * 3.2 - x * .55 - uTime * 2.4);
  float chevron = smoothstep(.3, .4, k) * smoothstep(1., .9, k);
  float rim = smoothstep(.86, .93, x) * smoothstep(1., .97, x);
  float fade = smoothstep(0., .12, vAt.x) * smoothstep(1., .9, vAt.x);
  vec3 c = mix(RAIL, SUNLIGHT, vAt.x);
  gl_FragColor = vec4(c * (chevron * step(x, .84) * 1.5 + rim * 1.4 + .1) * fade * (1. + .4 * uPulse), 1.);
}`,
      }),
    );
    for (const p of pads) {
      const sheet = new Sheet();
      for (let i = 0; i <= 6; i++) {
        for (const x of [-1, 0, 1]) {
          const at = track.place(p.s + (i / 6 - 0.5) * PAD.halfLength * 2, p.x + x * PAD.halfWidth, 0.05);
          sheet.point(at.p, at.u, i / 6, x);
        }
        if (i) sheet.join(3);
      }
      const m = new THREE.Mesh(bin.keep(sheet.build()), padMaterial);
      m.renderOrder = 4;
      this.object.add(m);
    }

    const hoop = bin.keep(patch(new THREE.MeshPhysicalMaterial({ color: 0x9aa3b5, metalness: 1, roughness: 0.16, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessMinimum: 200, iridescenceThicknessMaximum: 560 }), shared, { glow: "totalEmissiveRadiance += mix(CONTOUR, ACCENT, .5 + .5 * sin(vWorld.y * 2. + uTime * 3.)) * (.25 + .6 * uPulse + pow(1. - facing, 3.));" }));
    const torus = bin.keep(new THREE.TorusGeometry(RING.radius + 0.7, 0.34, 6, 48));
    const thin = bin.keep(new THREE.TorusGeometry(RING.radius + 1.5, 0.09, 5, 64));
    const film = bin.keep(new THREE.CircleGeometry(RING.radius + 0.5, 48));
    const warp = bin.keep(
      shader(shared, {
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertex: UV,
        fragment: /* glsl */ `
varying vec2 vUv; varying vec3 vP;
void main() {
  vec2 q = vUv * 2. - 1.;
  float r = length(q), a = atan(q.y, q.x);
  // Six mirrors, turning, and rings that fall into the middle.
  float k = abs(mod(a + uTime * .4 + r * 1.6, 1.0472) - .5236);
  float rings = .5 + .5 * sin(log(r + .04) * 9. - uTime * 6. + k * 5.);
  vec3 c = mix(ACCENT, CONTOUR, rings) + film(.6 + .4 * r, 260. + 260. * k) * .4;
  float edge = smoothstep(1., .82, r);
  gl_FragColor = vec4(c * (pow(rings, 3.) * .5 + pow(r, 5.) * 1.2) * edge * smoothstep(.0, .35, r) * (.65 + .5 * uPulse), 1.);
}`,
      }),
    );
    for (const r of rings) {
      const at = track.place(r.s, r.x, r.y);
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      stand(g.matrix, at.p, at.r, at.u, at.t);
      const veil = new THREE.Mesh(film, warp);
      veil.renderOrder = 28;
      g.add(new THREE.Mesh(torus, hoop), new THREE.Mesh(thin, hoop), veil);
      this.object.add(g);
    }

    const shape = bin.keep(gem());
    this.at = crystals.map((c) => {
      const at = track.place(c.s, c.x, 1.25);
      const m = stand(new THREE.Matrix4(), at.p, at.r, at.u, at.t, c.size);
      return m.multiply(new THREE.Matrix4().makeRotationY(c.spin));
    });
    this.crystals = bin.keep(new THREE.InstancedMesh(shape, bin.keep(glass(shared)), crystals.length));
    this.crystals.frustumCulled = false;
    shape.setAttribute("aExtra", new THREE.InstancedBufferAttribute(Float32Array.from(crystals.flatMap((c) => [(c.spin * 0.7) % 1, c.spin, 0, 0])), 4));
    this.object.add(this.crystals);

    for (const b of barriers) {
      const at = track.place(b.s, b.x, 3);
      const flash = { value: 0 };
      const pane = new THREE.Mesh(
        bin.keep(new THREE.PlaneGeometry(b.half * 2, 6)),
        bin.keep(
          shader(shared, {
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            uniforms: { uFlash: flash },
            vertex: UV,
            fragment: /* glsl */ `
uniform float uFlash;
varying vec2 vUv; varying vec3 vP;
vec2 hex(vec2 p) {
  vec2 r = vec2(1., 1.732), h = r * .5;
  vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
  return dot(a, a) < dot(b, b) ? a : b;
}
void main() {
  vec2 q = vUv * vec2(10.8, 6.);
  vec2 g = hex(q * 1.1);
  vec2 k = abs(g);
  float edge = .5 - max(dot(k, normalize(vec2(1., 1.732))), k.x);
  float line = smoothstep(.06, .015, edge);
  float id = hash2(q * 1.1 - g);
  vec2 box = min(vUv, 1. - vUv) * vec2(10.8, 6.);
  float rim = smoothstep(.22, .08, min(box.x, box.y));
  vec3 d = normalize(vP - cameraPosition);
  vec3 seen = skyBase(d + (id - .5) * .4) * .5;
  float arrows = smoothstep(.1, .0, abs(fract((q.x - 5.4 < 0. ? q.x : 10.8 - q.x) * .5 + q.y * .0 - uTime * .8) - .5));
  float crack = smoothstep(.03, .0, abs(noise2(q * 2.3) - noise2(q.yx * 2.1 + 4.))) * uFlash;
  vec3 c = seen * .35 + ACCENT * (line * .55 + rim * 1.6 + arrows * .12) + film(.5 + .5 * id, 300. + uTime * 30.) * .12 + CONTOUR * crack * 3.;
  gl_FragColor = vec4(c, clamp(.16 + line * .4 + rim + id * .12 + crack, 0., 1.));
}`,
          }),
        ),
      );
      pane.matrixAutoUpdate = false;
      stand(pane.matrix, at.p, at.r, at.u, at.t);
      pane.renderOrder = 26;
      this.panes.push(pane);
      this.flash.push(flash);
      this.object.add(pane);
    }
    this.shown = [...crystals, ...barriers].map(() => true);
    this.object.name = "furniture";
  }

  /** `whole` has one entry for each crystal and then each barrier. */
  sync(whole: (index: number) => boolean, cracked: (index: number) => boolean, time: number): void {
    const { crystals, at, shown, panes } = this;
    const m = new THREE.Matrix4();
    for (let i = 0; i < at.length; i++) {
      const now = whole(i);
      if (now) crystals.setMatrixAt(i, m.makeRotationY(time * 0.9 + i).premultiply(at[i]!));
      else if (shown[i]) crystals.setMatrixAt(i, m.makeScale(0, 0, 0).setPosition(0, -999, 0));
      shown[i] = now;
    }
    crystals.instanceMatrix.needsUpdate = true;
    panes.forEach((p, i) => {
      p.visible = whole(at.length + i);
      this.flash[i]!.value = cracked(at.length + i) ? 1 : 0;
    });
  }

  dispose(): void {
    this.bin.empty();
  }
}

/** Where a crystal or pane stands in the world, for things that burst out of it. */
export const spot = (track: Surface, s: number, x: number, y: number): THREE.Vector3 => {
  const at = track.place(s, x);
  return new THREE.Vector3(...add(at.p, scale(at.u, y)));
};
