import * as THREE from "three";
import { SeededRng } from "@demos/core";
import type { CollisionWorld } from "../world/collision.ts";
import { SEA_LEVEL } from "../world/types.ts";
import { shared } from "./materials.ts";

/** Metres across the block of falling water that follows the camera. A power of two so it wraps cleanly. */
const SPAN = 32;
const TALL = 20;

const PARS = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime; uniform vec2 uWind; uniform vec2 uDrift; uniform float uAmount; uniform vec3 uEye; uniform sampler2D tTop;
varying vec2 vQ; varying float vA;
float topAt(vec2 xz) { return texture2D(tTop, xz / ${SPAN.toFixed(1)}).r; }
vec3 wrapped(vec3 p) {
  vec3 box = vec3(${SPAN.toFixed(1)}, ${TALL.toFixed(1)}, ${SPAN.toFixed(1)});
  return mod(p - uEye + box * 0.5, box) - box * 0.5 + uEye;
}`;

const RAIN_VERT = /* glsl */ `
${PARS}
void main() {
  vQ = position.xy;
  vec3 vel = vec3(uWind.x * 2.6, -13.0 - aSeed.w * 5.0, uWind.y * 2.6);
  vec3 p = wrapped(aSeed.xyz * vec3(${SPAN.toFixed(1)}, ${TALL.toFixed(1)}, ${SPAN.toFixed(1)}) + vec3(uDrift.x * 2.6, vel.y * uTime, uDrift.y * 2.6));
  vec3 dir = normalize(vel);
  vec3 to = p - uEye;
  float d = length(to);
  vec3 side = normalize(cross(dir, to / max(d, 0.01)));
  float on = step(fract(aSeed.w * 57.3), uAmount) * step(topAt(p.xz), p.y) * smoothstep(0.7, 2.2, d) * (1.0 - smoothstep(11.0, 16.0, length(to.xz)));
  vA = on;
  p += dir * (position.y - 0.5) * (0.42 + aSeed.w * 0.34) + side * position.x * (0.006 + d * 0.0011);
  gl_Position = on > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const RAIN_FRAG = /* glsl */ `
uniform vec3 uLight;
varying vec2 vQ; varying float vA;
void main() {
  float a = (1.0 - abs(vQ.x) * 2.0) * smoothstep(0.0, 0.3, vQ.y) * smoothstep(1.0, 0.6, vQ.y);
  gl_FragColor = vec4(uLight, a * vA * 0.34);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SPLASH_VERT = /* glsl */ `
${PARS}
varying float vT;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  float beat = uTime * (2.4 + aSeed.w) + aSeed.z * 9.0;
  float turn = floor(beat);
  vT = fract(beat);
  vQ = position.xy;
  vec2 at = vec2(h(vec2(turn, aSeed.x * 91.0)), h(vec2(aSeed.y * 73.0, turn))) * 22.0 - 11.0 + uEye.xz;
  float y = topAt(at);
  vec3 p = vec3(at.x, y + 0.02, at.y);
  float d = length(p - uEye);
  float on = step(fract(aSeed.w * 31.7), uAmount) * step(abs(y - uEye.y), 9.0) * (1.0 - smoothstep(8.0, 12.0, d));
  vA = on * (1.0 - vT);
  float s = 0.02 + vT * 0.1;
  // Half of each instance lies flat as a ripple, the other half stands up as the crown of the splash.
  vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
  p += position.z < 0.5 ? vec3(position.x, 0.0, position.y - 0.5) * s * 2.0 : right * position.x * s + vec3(0.0, position.y * 0.09 * sin(vT * 3.1416), 0.0);
  gl_Position = on > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const SPLASH_FRAG = /* glsl */ `
uniform vec3 uLight;
varying vec2 vQ; varying float vA; varying float vT;
void main() {
  float r = length(vec2(vQ.x, vQ.y - 0.5)) * 2.0;
  float a = smoothstep(1.0, 0.8, r) * smoothstep(0.45, 0.8, r);
  gl_FragColor = vec4(uLight, a * vA * 0.42);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ASH_VERT = /* glsl */ `
${PARS}
void main() {
  vQ = position.xy;
  float t = uTime * (0.8 + aSeed.w * 0.5);
  vec3 base = aSeed.xyz * vec3(${SPAN.toFixed(1)}, ${TALL.toFixed(1)}, ${SPAN.toFixed(1)});
  vec3 p = wrapped(base + vec3(uDrift.x * 0.9, -t, uDrift.y * 0.9) * vec3(0.8 + aSeed.w * 0.5, 1.0, 0.8 + aSeed.w * 0.5) + vec3(sin(t * 1.3 + aSeed.w * 40.0), 0.0, cos(t * 1.1 + aSeed.x * 40.0)) * 0.5);
  float d = length(p - uEye);
  float on = step(fract(aSeed.w * 57.3), uAmount) * step(topAt(p.xz), p.y) * smoothstep(0.5, 1.6, d) * (1.0 - smoothstep(11.0, 16.0, d));
  vA = on;
  float spin = uTime * (aSeed.w * 3.0 - 1.5) + aSeed.y * 6.28;
  vec2 q = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * vec2(position.x, position.y - 0.5);
  vec4 v = viewMatrix * vec4(p, 1.0);
  v.xy += q * vec2(1.0, 0.7 + 0.3 * sin(t * 4.0)) * (0.018 + aSeed.w * 0.034);
  gl_Position = on > 0.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const ASH_FRAG = /* glsl */ `
uniform vec3 uLight;
varying vec2 vQ; varying float vA;
void main() {
  float a = smoothstep(0.5, 0.28, length(vec2(vQ.x, vQ.y - 0.5)));
  gl_FragColor = vec4(uLight, a * vA * 0.85);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BOLT_POINTS = 26;

/** Rain, its splashes, falling ash and lightning bolts around the camera. All motion is computed on the GPU. */
export class Precipitation {
  readonly group = new THREE.Group();
  /** 1 at the instant of a strike, fading over a third of a second. */
  flash = 0;
  private readonly rain: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly splash: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly ash: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly bolt: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly top = new Float32Array(SPAN * SPAN).fill(-1000);
  private readonly cell = new Int32Array(SPAN * SPAN * 2).fill(1 << 28);
  private readonly topTex = new THREE.DataTexture(this.top, SPAN, SPAN, THREE.RedFormat, THREE.FloatType);
  private readonly eye = { value: new THREE.Vector3() };
  /** Distance the wind has carried everything. Summed here so a change of wind never makes drops jump. */
  private readonly drift = { value: new THREE.Vector2() };
  private readonly light = { value: new THREE.Color() };
  private readonly counts: { rain: number; splash: number; ash: number };
  private readonly rng = new SeededRng(911);
  private boltLife = 0;
  private flicker = 0;

  constructor(scale: number) {
    this.counts = { rain: Math.round(7200 * scale), splash: Math.round(1000 * scale), ash: Math.round(2600 * scale) };
    this.topTex.wrapS = this.topTex.wrapT = THREE.RepeatWrapping;
    this.topTex.minFilter = this.topTex.magFilter = THREE.NearestFilter;
    this.topTex.needsUpdate = true;
    this.rain = this.make(RAIN_VERT, RAIN_FRAG, this.counts.rain, false);
    this.splash = this.make(SPLASH_VERT, SPLASH_FRAG, this.counts.splash, true);
    this.ash = this.make(ASH_VERT, ASH_FRAG, this.counts.ash, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(BOLT_POINTS * 3 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let s = 0; s < 3; s++) for (let i = 0; i < BOLT_POINTS - 1; i++) {
      const a = s * BOLT_POINTS * 2 + i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    g.setIndex(idx);
    this.bolt = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 10, 14), side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    this.bolt.renderOrder = 3;
    this.group.add(this.rain, this.splash, this.ash, this.bolt);
  }

  private make(vertexShader: string, fragmentShader: string, count: number, crossed: boolean): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
    const g = new THREE.InstancedBufferGeometry();
    const quad = (z: number) => [-0.5, 0, z, 0.5, 0, z, -0.5, 1, z, 0.5, 1, z];
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(crossed ? [...quad(0), ...quad(1)] : quad(0)), 3));
    g.setIndex(crossed ? [0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7] : [0, 1, 2, 2, 1, 3]);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = this.rng.next();
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = count;
    const m = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: shared.uTime, uWind: shared.uWind, uDrift: this.drift, uAmount: { value: 0 }, uEye: this.eye, uLight: this.light, tTop: { value: this.topTex } },
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.visible = false;
    return mesh;
  }

  /** Keeps a small map of the highest surface around the camera, so nothing falls through roofs. */
  private shelter(cam: THREE.Vector3, collision: CollisionWorld): void {
    const [x0, z0] = [Math.floor(cam.x) - SPAN / 2, Math.floor(cam.z) - SPAN / 2];
    let changed = false;
    for (let j = 0; j < SPAN; j++) {
      for (let i = 0; i < SPAN; i++) {
        const [wx, wz] = [x0 + i, z0 + j];
        const k = (((wz % SPAN) + SPAN) % SPAN) * SPAN + (((wx % SPAN) + SPAN) % SPAN);
        if (this.cell[k * 2] === wx && this.cell[k * 2 + 1] === wz) continue;
        this.cell[k * 2] = wx;
        this.cell[k * 2 + 1] = wz;
        this.top[k] = Math.max(SEA_LEVEL, collision.groundAt(wx + 0.5, wz + 0.5, cam.y + 160));
        changed = true;
      }
    }
    if (changed) this.topTex.needsUpdate = true;
  }

  /** `rain` and `ash` run 0..1 and up. `lit` is the colour of daylight falling on the drops. */
  update(dt: number, cam: THREE.Vector3, rain: number, ash: number, lit: THREE.Color, collision: CollisionWorld): void {
    this.eye.value.copy(cam);
    this.drift.value.addScaledVector(shared.uWind.value, dt);
    this.light.value.copy(lit).addScalar(this.flash * 1.4);
    this.rain.visible = this.splash.visible = rain > 0.01;
    this.ash.visible = ash > 0.01;
    this.rain.material.uniforms.uAmount!.value = Math.min(1, rain);
    this.splash.material.uniforms.uAmount!.value = Math.min(1, rain);
    this.ash.material.uniforms.uAmount!.value = Math.min(1, ash);
    if (this.rain.visible || this.ash.visible) this.shelter(cam, collision);
    this.boltLife = Math.max(0, this.boltLife - dt);
    this.flicker += dt * 34;
    this.flash = this.boltLife > 0 ? (this.boltLife / 0.34) * (0.7 + 0.3 * Math.sin(this.flicker)) : 0;
    this.bolt.visible = this.boltLife > 0.12;
    this.bolt.material.opacity = Math.min(1, this.flash * 1.6);
  }

  /** Draws a forked bolt from the cloud base to `at` and starts the flash. */
  strike(at: THREE.Vector3Like, cam: THREE.Vector3): void {
    this.boltLife = 0.34;
    this.flicker = 0;
    const r = this.rng;
    const pos = this.bolt.geometry.getAttribute("position") as THREE.BufferAttribute;
    const height = 320;
    const [dx, dz] = [at.x - cam.x, at.z - cam.z];
    const far = Math.max(1, Math.hypot(dx, dz));
    const [sx, sz] = [-dz / far, dx / far];
    const width = 0.5 + far * 0.0016;
    let o = 0;
    const main: [number, number, number][] = [];
    for (let s = 0; s < 3; s++) {
      const from = s === 0 ? 0 : r.int(6, 14);
      let [x, z] = s === 0 ? [r.range(-60, 60), r.range(-60, 60)] : [main[from]![0], main[from]![2]];
      const [lean, leanZ] = [r.range(-9, 9), r.range(-9, 9)];
      for (let i = 0; i < BOLT_POINTS; i++) {
        const f = i / (BOLT_POINTS - 1);
        let y: number;
        if (s === 0) {
          x = x * (1 - f * 0.16) + r.range(-9, 9) * (1 - f);
          z = z * (1 - f * 0.16) + r.range(-9, 9) * (1 - f);
          if (i === BOLT_POINTS - 1) x = z = 0;
          y = height * (1 - f);
          main.push([x, y, z]);
        } else {
          y = main[from]![1] - f * height * 0.34;
          if (i > 0) {
            x += lean * 0.5 + r.range(-4, 4);
            z += leanZ * 0.5 + r.range(-4, 4);
          }
        }
        const w = width * (s === 0 ? 1 - f * 0.4 : 0.45 * (1 - f));
        pos.setXYZ(o++, at.x + x - sx * w, at.y + y, at.z + z - sz * w);
        pos.setXYZ(o++, at.x + x + sx * w, at.y + y, at.z + z + sz * w);
      }
    }
    pos.needsUpdate = true;
  }

  /** Scales how many drops and flakes are drawn. */
  density(k: number): void {
    for (const [m, n] of [[this.rain, this.counts.rain], [this.splash, this.counts.splash], [this.ash, this.counts.ash]] as const) m.geometry.instanceCount = Math.max(1, Math.min(n, Math.round((n * k) / 1.5)));
  }

  dispose(): void {
    for (const m of [this.rain, this.splash, this.ash, this.bolt]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.topTex.dispose();
  }
}
