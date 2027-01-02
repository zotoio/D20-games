import * as THREE from "three";
import { CELL_GLOW, CELL_SMOKE, CELL_SPARK, type Fx } from "./fx.ts";
import { shared } from "./materials.ts";

type P3 = { x: number; y: number; z: number };
const C = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const MID = C(0xff6a14, 2.4);
const DEEP = C(0xd83a08, 2.2);

interface Puff extends P3 {
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  gravity: number;
  drag: number;
  size: number;
  seed: number;
}
const EMBER = C(0xff9a3c, 4);
const HAZE = C(0xffb070, 0.5);

const NOISE = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.1 + 7.3) * 0.3 + vn(p * 4.3 + 3.1) * 0.15; }`;

const FLAME_VERT = /* glsl */ `
attribute vec4 iAt; attribute vec4 iShape; attribute vec3 iDir;
uniform vec2 uWind;
varying vec2 vUv; varying vec4 vInfo;
void main() {
  vec3 toCam = cameraPosition - iAt.xyz;
  float dist = length(toCam);
  vec3 side = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-4, 0.0, 0.0));
  vUv = uv;
  vec4 clip;
  if (iShape.w < 0.0) {
    // A puff of the jet, facing the camera.
    vec4 mv = viewMatrix * vec4(iAt.xyz, 1.0);
    float a = iShape.z * 6.28;
    float size = min(iShape.x, max(-mv.z, 0.1) * 0.3);
    vec4 ahead = viewMatrix * vec4(iAt.xyz + iDir * 0.05, 1.0);
    vec2 flow = ahead.xy / max(-ahead.z, 0.05) - mv.xy / max(-mv.z, 0.05);
    flow *= max(-mv.z, 0.05);
    float len = length(flow);
    vec2 dir = len > 1e-3 ? flow / len : vec2(cos(a), sin(a));
    float stretch = 1.0 + min(len / max(size, 0.05), 2.2);
    vec2 q = dir * position.y * stretch + vec2(-dir.y, dir.x) * position.x;
    mv.xy += q * size;
    clip = projectionMatrix * mv;
    vInfo = vec4(iAt.w, iShape.z, smoothstep(0.3, 0.9, dist), 1.0);
  } else {
    vec3 p = iAt.xyz + side * position.x * iShape.x + vec3(0.0, uv.y * iShape.y, 0.0);
    p.xz += uWind * uv.y * uv.y * iShape.y * 0.3;
    // Sliding along the view ray keeps the outline and stops slopes and trunks slicing through it.
    vec3 ray = cameraPosition - p;
    float len = length(ray);
    p += ray / max(len, 1e-3) * min(iShape.w, len * 0.5);
    clip = projectionMatrix * viewMatrix * vec4(p, 1.0);
    vInfo = vec4(iAt.w, iShape.z, smoothstep(1.2, 3.5, dist) * (1.0 - smoothstep(160.0, 240.0, dist)), 0.0);
  }
  gl_Position = clip;
}`;

const FLAME_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv; varying vec4 vInfo;
${NOISE}
void main() {
  float seed = vInfo.y * 31.0;
  float body, f;
  if (vInfo.w > 0.5) {
    vec2 c = (vUv - 0.5) * 2.0;
    float n = fbm(vUv * vec2(3.6, 2.6) + vec2(seed, seed - uTime * 5.0));
    float r = length(c);
    body = (1.0 - r * r) * 1.0 - (1.0 - n) * 1.05 + 0.22;
    f = smoothstep(0.0, 0.35, body) * smoothstep(1.0, 0.65, r) * 0.75;
    body *= 0.45 + vInfo.x * 0.5;
  } else {
    vec2 q = vec2(vUv.x * 4.0 + seed, vUv.y * 2.2 - uTime * 2.8 + seed);
    float n = fbm(q + vec2(vn(q * 0.6 + 3.0) * 1.2, 0.0));
    float edge = abs(vUv.x - 0.5) * 2.0;
    float x = edge + (n - 0.5) * 0.7 * vUv.y;
    float env = (1.0 - x * x) * (1.0 - vUv.y * 0.9);
    body = env * 1.15 - (1.0 - n) * (0.8 + vUv.y * 1.0) + 0.1;
    f = smoothstep(0.0, 0.25, body) * smoothstep(0.0, 0.22, vUv.y - edge * edge * 0.2) * smoothstep(1.0, 0.6, edge);
  }
  vec3 col = mix(vec3(0.55, 0.05, 0.004), vec3(1.0, 0.22, 0.015), smoothstep(0.02, 0.35, body));
  col = mix(col, vec3(1.0, 0.55, 0.12), smoothstep(0.4, 0.85, body));
  float a = f * vInfo.z * clamp(vInfo.x * 1.4, 0.0, 1.0);
  gl_FragColor = vec4(col * 1.15 * a, a * 0.75);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SCORCH_VERT = /* glsl */ `
varying vec2 vUv; varying vec2 vW;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SCORCH_FRAG = /* glsl */ `
varying vec2 vUv; varying vec2 vW;
${NOISE}
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float n = fbm(vW * 1.3);
  float a = smoothstep(1.0, 0.35, r + (n - 0.5) * 0.7) * 0.82;
  gl_FragColor = vec4(vec3(0.018, 0.014, 0.012) * (0.6 + n), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Flames standing on the ground, scorch left behind, a few moving lights, and the particles that go with them. */
export class WildfireView {
  readonly group = new THREE.Group();
  private readonly fx: Fx;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly shape: THREE.InstancedBufferAttribute;
  private readonly dir: THREE.InstancedBufferAttribute;
  private readonly flames: THREE.Mesh;
  private readonly scorch: THREE.InstancedMesh;
  private readonly lights: THREE.PointLight[] = [];
  private readonly cap: number;
  private readonly scorchCap: number;
  private readonly smokeCol = new THREE.Color();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly puffs: Puff[] = [];
  private n = 0;
  private scorchHead = 0;

  constructor(fx: Fx, flames: number, scorches: number, lightCount: number) {
    this.fx = fx;
    this.cap = flames;
    this.scorchCap = scorches;
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute("position", quad.attributes.position!);
    this.geo.setAttribute("uv", quad.attributes.uv!);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(flames * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(flames * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("iAt", this.at);
    this.geo.setAttribute("iShape", this.shape);
    this.dir = new THREE.InstancedBufferAttribute(new Float32Array(flames * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("iDir", this.dir);
    this.geo.instanceCount = 0;
    this.flames = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: shared.uTime, uWind: shared.uWind },
    }));
    this.flames.frustumCulled = false;
    this.flames.renderOrder = 19;
    this.flames.visible = false;
    this.scorch = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      vertexShader: SCORCH_VERT, fragmentShader: SCORCH_FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }), scorches);
    this.scorch.count = 0;
    this.scorch.frustumCulled = false;
    this.scorch.renderOrder = 2;
    this.group.add(this.scorch, this.flames);
    for (let i = 0; i < lightCount; i++) {
      const light = new THREE.PointLight(0xff7a2a, 0, 22, 1.7);
      this.lights.push(light);
      this.group.add(light);
    }
  }

  get lightCount(): number {
    return this.lights.length;
  }

  begin(dt: number): void {
    this.n = 0;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        this.puffs[i] = this.puffs[this.puffs.length - 1]!;
        this.puffs.pop();
        continue;
      }
      const t = p.age / p.life;
      const go = (1 - Math.exp(-p.drag * p.age)) / p.drag;
      const size = 0.1 + p.size * t ** 0.8;
      const slow = Math.exp(-p.drag * p.age);
      const d = this.dir.array as Float32Array;
      d[this.n * 3] = p.vx * slow; d[this.n * 3 + 1] = p.vy * slow - p.gravity * p.age; d[this.n * 3 + 2] = p.vz * slow;
      this.flame(p.x + p.vx * go, p.y + p.vy * go - 0.5 * p.gravity * p.age * p.age, p.z + p.vz * go, size, size, Math.min(1, (1 - t) * 3) * (1 - t * 0.45), p.seed, -1);
    }
  }

  /** `pull` draws the flame toward the eye so nearby surfaces do not cut through it. */
  flame(x: number, y: number, z: number, w: number, h: number, heat: number, seed: number, pull = 0.8): void {
    if (this.n >= this.cap) return;
    const o = this.n++ * 4;
    const a = this.at.array as Float32Array;
    const b = this.shape.array as Float32Array;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = heat;
    b[o] = w; b[o + 1] = h; b[o + 2] = seed; b[o + 3] = pull;
  }

  end(): void {
    this.geo.instanceCount = this.n;
    this.flames.visible = this.n > 0;
    if (!this.n) return;
    for (const attr of [this.at, this.shape, this.dir]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.n * attr.itemSize);
      attr.needsUpdate = true;
    }
  }

  light(i: number, x: number, y: number, z: number, power: number, dt: number): void {
    const l = this.lights[i];
    if (!l) return;
    if (power > 0) {
      if (l.intensity < 0.5) l.position.set(x, y, z);
      else l.position.lerp(this.v.set(x, y, z), 1 - Math.exp(-dt * 5));
    }
    l.intensity += (power - l.intensity) * (1 - Math.exp(-dt * 8));
    if (power <= 0 && l.intensity < 0.05) l.intensity = 0;
  }

  char(x: number, y: number, z: number, n: P3, size: number): void {
    this.q.setFromUnitVectors(this.up, this.v.set(n.x, n.y, n.z));
    this.m.compose(this.v.set(x, y + 0.07, z), this.q, this.s.set(size, 1, size));
    this.scorch.setMatrixAt(this.scorchHead, this.m);
    this.scorchHead = (this.scorchHead + 1) % this.scorchCap;
    this.scorch.count = Math.min(this.scorchCap, this.scorch.count + 1);
    this.scorch.instanceMatrix.needsUpdate = true;
  }

  /** One burst of the jet. `gap` is the time since the last burst, so consecutive bursts join up. */
  jet(p: P3, vel: P3, gravity: number, drag: number, life: number, gap: number, count: number): void {
    for (let i = 0; i < count && this.puffs.length < 120; i++) {
      const k = rand(0.92, 1.03);
      const j = 1.1;
      this.puffs.push({ x: p.x, y: p.y, z: p.z, vx: vel.x * k + rand(-j, j), vy: vel.y * k + rand(-j, j), vz: vel.z * k + rand(-j, j), age: (gap * i) / count, life: Math.max(0.12, life * rand(0.88, 1.05)), gravity, drag, size: rand(0.8, 1.4), seed: Math.random() });
    }
    if (Math.random() < 0.6) this.fx.particle({ ...p, vx: vel.x * 0.8 + rand(-2, 2), vy: vel.y * 0.8 + rand(-1, 2), vz: vel.z * 0.8 + rand(-2, 2), life: life * 1.1, s0: 0.05, s1: 0.03, color: EMBER, add: 1, cell: CELL_SPARK, gravity: gravity * 1.6, drag });
  }

  /** Fuel splashing where the jet lands. */
  splash(p: P3, count: number): void {
    for (let i = 0; i < count; i++) {
      this.fx.particle({ x: p.x, y: p.y + 0.2, z: p.z, vx: rand(-2.2, 2.2), vy: rand(0.8, 3), vz: rand(-2.2, 2.2), life: rand(0.35, 0.7), s0: 0.6, s1: rand(1.1, 1.7), color: i % 2 ? MID : DEEP, add: 0.6, alpha: 0.7, cell: CELL_SMOKE, drag: 2.5 });
    }
  }

  steam(p: P3): void {
    this.fx.particle({ x: p.x, y: p.y + 0.2, z: p.z, vy: 1.6, life: 1.2, s0: 0.5, s1: 1.8, color: this.smokeCol.setScalar(0.5 * this.fx.ambient + 0.05), add: 0, alpha: 0.35, cell: CELL_SMOKE, drag: 1 });
  }

  smoke(x: number, y: number, z: number, size: number): void {
    this.smokeCol.setRGB(0.05, 0.045, 0.042).multiplyScalar(0.4 + this.fx.ambient);
    this.fx.particle({ x, y, z, vx: rand(-0.3, 0.3), vy: rand(1.6, 2.6), vz: rand(-0.3, 0.3), life: rand(2.6, 4), s0: size, s1: size * 3.4, color: this.smokeCol, add: 0, alpha: 0.34, cell: CELL_SMOKE, drag: 0.25 });
  }

  ember(x: number, y: number, z: number, wx: number, wz: number): void {
    this.fx.particle({ x, y, z, vx: wx * 2 + rand(-1, 1), vy: rand(2, 4.5), vz: wz * 2 + rand(-1, 1), life: rand(0.8, 1.8), s0: 0.06, s1: 0.025, color: EMBER, add: 1, cell: CELL_SPARK, drag: 0.6, gravity: 0.4 });
  }

  /** A faint wavering glow of hot air above the flames. */
  haze(x: number, y: number, z: number, size: number): void {
    this.fx.particle({ x, y, z, vx: rand(-0.8, 0.8), vy: rand(1.5, 2.5), vz: rand(-0.8, 0.8), life: 0.9, s0: size, s1: size * 1.5, color: HAZE, add: 1, alpha: 0.07, cell: CELL_GLOW, drag: 1 });
  }

  dispose(): void {
    this.group.removeFromParent();
    this.geo.dispose();
    (this.flames.material as THREE.Material).dispose();
    this.scorch.geometry.dispose();
    (this.scorch.material as THREE.Material).dispose();
    this.scorch.dispose();
    for (const l of this.lights) l.dispose();
  }
}
