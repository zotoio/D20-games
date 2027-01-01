import * as THREE from "three";
import type { BlastKind } from "../content/weapons.ts";
import type { CollisionWorld } from "../world/collision.ts";
import type { LightSite } from "../world/types.ts";
import { shared, type MaterialLibrary } from "./materials.ts";
import { PAL } from "./palette.ts";
import { particleAtlas } from "./textures.ts";

export const CELL_GLOW = 0;
export const CELL_SMOKE = 1;
export const CELL_SPARK = 2;
export const CELL_RING = 3;

interface Emit {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  /** Start and end size in metres. */
  s0: number;
  s1: number;
  color: THREE.Color;
  /** 1 adds light, 0 covers what is behind. */
  add: number;
  alpha?: number;
  cell: number;
  gravity?: number;
  drag?: number;
  /** Seconds already lived, for effects that should look established at once. */
  age?: number;
}

const FX_VERT = /* glsl */ `
attribute vec4 iPos; attribute vec4 iVel; attribute vec4 iCol; attribute vec4 iSize; attribute vec4 iMisc;
uniform float uTime; uniform vec2 uWind;
varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main() {
  float age = uTime - iPos.w;
  float t = age / iVel.w;
  if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float drag = max(iSize.w, 0.001);
  float travel = (1.0 - exp(-drag * age)) / drag;
  vec3 p = iPos.xyz + iVel.xyz * travel;
  p.y -= 0.5 * iSize.z * age * age;
  float cell = iMisc.x;
  if (cell > 0.5 && cell < 1.5) p.xz += uWind * age * 0.7;
  float size = mix(iSize.x, iSize.y, 1.0 - pow(1.0 - t, 2.0));
  vec3 vel = iVel.xyz * exp(-drag * age) - vec3(0.0, iSize.z * age, 0.0);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vec2 q = position.xy;
  if (cell > 1.5 && cell < 2.5) {
    vec3 vv = (viewMatrix * vec4(vel, 0.0)).xyz;
    vec2 dir = length(vv.xy) > 0.001 ? normalize(vv.xy) : vec2(0.0, 1.0);
    float stretch = 1.0 + min(length(vel) * 0.35, 9.0);
    q = dir * q.y * stretch + vec2(-dir.y, dir.x) * q.x;
  } else {
    float a = iMisc.z + iMisc.w * age;
    q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
  }
  mv.xy += q * size;
  gl_Position = projectionMatrix * mv;
  vUv = vec2((uv.x + cell) * 0.25, uv.y);
  float fade = cell > 0.5 && cell < 1.5 ? smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.3) : 1.0 - t * t;
  fade *= smoothstep(0.15, 0.9, -mv.z);
  vCol = vec4(iCol.rgb, iCol.a * fade);
  vAdd = iMisc.y;
}`;

const FX_FRAG = /* glsl */ `
uniform sampler2D tAtlas;
varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main() {
  vec4 t = texture2D(tAtlas, vUv);
  float a = t.a * vCol.a;
  gl_FragColor = vec4(vCol.rgb * mix(vec3(1.0), t.rgb, 1.0 - vAdd) * a, a * (1.0 - vAdd));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** One draw call of GPU-simulated billboards in a ring buffer. Spawning only writes attributes. */
class Particles {
  readonly mesh: THREE.InstancedMesh | THREE.Mesh;
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private readonly geo = new THREE.InstancedBufferGeometry();
  private head = 0;
  private dirty0 = Infinity;
  private dirty1 = -1;
  readonly capacity: number;
  private readonly time: { value: number };

  constructor(capacity: number, atlas: THREE.Texture, time: { value: number }, wind: { value: THREE.Vector2 }) {
    this.capacity = capacity;
    this.time = time;
    const q = new THREE.PlaneGeometry(1, 1);
    this.geo.index = q.index;
    this.geo.setAttribute("position", q.attributes.position!);
    this.geo.setAttribute("uv", q.attributes.uv!);
    this.attrs = ["iPos", "iVel", "iCol", "iSize", "iMisc"].map((n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, a);
      return a;
    });
    this.attrs[0]!.array.fill(-1000);
    this.geo.instanceCount = capacity;
    const mat = new THREE.ShaderMaterial({
      vertexShader: FX_VERT,
      fragmentShader: FX_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { tAtlas: { value: atlas }, uTime: time, uWind: wind },
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  emit(e: Emit): void {
    const i = this.head;
    this.head = (this.head + 1) % this.capacity;
    const o = i * 4;
    this.attrs[0]!.array.set([e.x, e.y, e.z, this.time.value - (e.age ?? 0)], o);
    this.attrs[1]!.array.set([e.vx ?? 0, e.vy ?? 0, e.vz ?? 0, e.life], o);
    this.attrs[2]!.array.set([e.color.r, e.color.g, e.color.b, e.alpha ?? 1], o);
    this.attrs[3]!.array.set([e.s0, e.s1, e.gravity ?? 0, e.drag ?? 0], o);
    this.attrs[4]!.array.set([e.cell, e.add, Math.random() * 6.28, (Math.random() - 0.5) * 0.9], o);
    this.dirty0 = Math.min(this.dirty0, i);
    this.dirty1 = Math.max(this.dirty1, i);
  }

  flush(): void {
    if (this.dirty1 < 0) return;
    for (const a of this.attrs) {
      a.addUpdateRange(this.dirty0 * 4, (this.dirty1 - this.dirty0 + 1) * 4);
      a.needsUpdate = true;
    }
    this.dirty0 = Infinity;
    this.dirty1 = -1;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const BEAM_VERT = /* glsl */ `
attribute vec4 iA; attribute vec4 iB; attribute vec4 iCol; attribute vec4 iM;
uniform float uTime;
varying vec2 vUv; varying vec4 vCol; varying float vHead;
void main() {
  float t = (uTime - iA.w) / iB.w;
  if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 along = iB.xyz - iA.xyz;
  float len = length(along);
  vec3 dir = along / max(len, 0.001);
  float u = position.x + 0.5;
  // Bullets are a short streak that travels; beams light the whole path at once.
  float streak = iM.y;
  float a = streak > 0.0 ? clamp(t * (1.0 + streak / len) - streak / len, 0.0, 1.0) : 0.0;
  float b = streak > 0.0 ? clamp(t * (1.0 + streak / len), 0.0, 1.0) : 1.0;
  vec3 p = iA.xyz + along * mix(a, b, u);
  vec3 side = normalize(cross(dir, cameraPosition - p));
  float w = iM.x * (streak > 0.0 ? 1.0 : 1.0 - t * 0.7);
  w = max(w, length(cameraPosition - p) * 0.0011);
  p += side * position.y * w;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vUv = vec2(u, position.y + 0.5);
  vCol = iCol * (streak > 0.0 ? 1.0 : pow(1.0 - t, 1.6));
  vHead = streak > 0.0 ? 1.0 : 0.0;
}`;

const BEAM_FRAG = /* glsl */ `
varying vec2 vUv; varying vec4 vCol; varying float vHead;
void main() {
  float d = abs(vUv.y - 0.5) * 2.0;
  float core = pow(1.0 - d, 2.0);
  float tail = mix(1.0, vUv.x * vUv.x, vHead);
  gl_FragColor = vec4(vCol.rgb * core * tail, 0.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Beams {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private head = 0;
  private readonly time: { value: number };

  constructor(time: { value: number }) {
    this.time = time;
    const q = new THREE.PlaneGeometry(1, 1);
    this.geo.index = q.index;
    this.geo.setAttribute("position", q.attributes.position!);
    this.attrs = ["iA", "iB", "iCol", "iM"].map((n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(160 * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, a);
      return a;
    });
    this.attrs[0]!.array.fill(-1000);
    this.geo.instanceCount = 160;
    this.mesh = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uTime: time } }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 21;
  }

  add(a: THREE.Vector3Like, b: THREE.Vector3Like, color: THREE.Color, width: number, life: number, streak: number): void {
    const o = this.head * 4;
    this.head = (this.head + 1) % 160;
    this.attrs[0]!.array.set([a.x, a.y, a.z, this.time.value], o);
    this.attrs[1]!.array.set([b.x, b.y, b.z, life], o);
    this.attrs[2]!.array.set([color.r, color.g, color.b, 1], o);
    this.attrs[3]!.array.set([width, streak, 0, 0], o);
    for (const at of this.attrs) at.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

interface Shard {
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  w: THREE.Vector3;
  s: THREE.Vector3;
  life: number;
}

const DEBRIS = 120;
const DECALS = 140;
const BOLTS = 72;

export interface Bolt {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  size: number;
  color: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const C = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const FIRE = [C(0xffd9a0, 5), C(0xff9a3c, 4), C(0xff5a1e, 3)];
const SMOKE = C(0x2a2624);
const DUST = C(0x8f8370, 0.8);
const TRACER = { human: C(0xffd8a0, 7), aegis: C(PAL.aegis, 9), rail: C(0x8ff5ee, 7), emp: C(0x8fe9ff, 4) };

/** All transient visuals: particles, tracers, decals, debris, energy bolts and the shared light pool. */
export class Fx {
  readonly group = new THREE.Group();
  private readonly particles: Particles;
  private readonly beams: Beams;
  private readonly atlas = particleAtlas();
  private readonly debris: THREE.InstancedMesh;
  private readonly shards: (Shard | null)[] = new Array(DEBRIS).fill(null);
  private shardHead = 0;
  private readonly decals: THREE.InstancedMesh;
  private decalHead = 0;
  private readonly boltMesh: THREE.InstancedMesh;
  private readonly worldLights: { light: THREE.PointLight; site: LightSite | null; k: number }[] = [];
  private readonly flashes: { light: THREE.PointLight; t: number; life: number; power: number }[] = [];
  private flashHead = 0;
  readonly spot = new THREE.SpotLight(0xfff0d8, 0, 95, 0.52, 0.65, 1.5);
  private readonly sites: LightSite[];
  private lightClock = 0;
  private readonly time: { value: number };
  private readonly m = new THREE.Matrix4();
  /** Scene brightness for smoke, so plumes do not glow at night. */
  ambient = 1;
  /** Scales explosion and muzzle light for people who are sensitive to flashes. */
  brightFlash = 1;
  /** 1 on Ultra; lower tiers emit fewer chips and sparks. */
  detail = 1;
  private readonly cones: { mesh: THREE.Mesh; t: number; life: number }[] = [];
  private coneHead = 0;
  private readonly coneDir = new THREE.Vector3();
  private readonly coneUp = new THREE.Vector3(0, 1, 0);

  constructor(lib: MaterialLibrary, sites: LightSite[], time: { value: number }, wind: { value: THREE.Vector2 }, capacity: number, hard: THREE.Material) {
    this.time = time;
    this.sites = sites;
    this.particles = new Particles(capacity, this.atlas, time, wind);
    this.beams = new Beams(time);
    const shard = new THREE.TetrahedronGeometry(0.5, 1);
    const cols = new Float32Array(shard.attributes.position!.count * 3).fill(1);
    shard.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    this.debris = new THREE.InstancedMesh(shard, hard, DEBRIS);
    this.debris.castShadow = true;
    this.debris.frustumCulled = false;
    for (let i = 0; i < DEBRIS; i++) {
      this.debris.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.debris.setColorAt(i, new THREE.Color(0xffffff));
    }
    const decalMat = new THREE.MeshStandardMaterial({ map: this.decalTexture(), transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.decals = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), decalMat, DECALS);
    this.decals.frustumCulled = false;
    this.decals.renderOrder = 2;
    for (let i = 0; i < DECALS; i++) this.decals.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    this.boltMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), BOLTS);
    this.boltMesh.frustumCulled = false;
    this.boltMesh.count = 0;
    this.boltMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.group.add(this.particles.mesh, this.beams.mesh, this.debris, this.decals, this.boltMesh);
    for (let i = 0; i < 5; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 30, 1.7);
      this.group.add(light);
      this.worldLights.push({ light, site: null, k: 0 });
    }
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 24, 1.8);
      this.group.add(light);
      this.flashes.push({ light, t: 9, life: 0.1, power: 0 });
    }
    this.group.add(this.spot, this.spot.target);
    const coneGeo = new THREE.ConeGeometry(0.18, 0.72, 7, 1, true);
    coneGeo.translate(0, 0.36, 0);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffc078, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(coneGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 22;
      this.group.add(mesh);
      this.cones.push({ mesh, t: 9, life: 0.05 });
    }
    void lib;
  }

  private decalTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * 6.28;
      const r = Math.pow(Math.random(), 1.5) * 58;
      const s = (1 - r / 64) * 15 + 1;
      g.fillStyle = `rgba(${8 + Math.random() * 10},${7 + Math.random() * 8},6,${0.16 * (1 - r / 62)})`;
      g.beginPath();
      g.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, s, s * 0.6, a, 0, 6.28);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ---- Emitters ----------------------------------------------------------

  particle(e: Emit): void {
    this.particles.emit(e);
  }

  flash(p: THREE.Vector3Like, color: number, power: number, life: number, range = 24): void {
    const f = this.flashes[this.flashHead]!;
    this.flashHead = (this.flashHead + 1) % this.flashes.length;
    f.light.position.set(p.x, p.y, p.z);
    f.light.color.setHex(color);
    f.light.distance = range;
    f.t = 0;
    f.life = life;
    f.power = power * this.brightFlash;
  }

  tracer(a: THREE.Vector3Like, b: THREE.Vector3Like, side: "human" | "aegis"): void {
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 3) return;
    this.beams.add(a, b, TRACER[side], 0.035, Math.max(0.05, len / 420), Math.min(9, len * 0.5));
  }

  rail(a: THREE.Vector3Like, b: THREE.Vector3Like): void {
    this.beams.add(a, b, TRACER.rail, 0.11, 0.5, 0);
    this.beams.add(a, b, C(0xffffff, 9), 0.03, 0.22, 0);
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const n = Math.min(40, Math.floor(len / 1.4));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const w = i * 0.9;
      this.particle({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, vx: Math.cos(w) * 0.6, vy: Math.sin(w) * 0.6, vz: Math.sin(w + 1) * 0.6, life: rand(0.4, 0.9), s0: 0.1, s1: 0.02, color: TRACER.rail, add: 1, alpha: 0.4, cell: CELL_GLOW, drag: 2 });
    }
  }

  beam(a: THREE.Vector3Like, b: THREE.Vector3Like, hex: number, width: number, life: number): void {
    this.beams.add(a, b, C(hex, 5), width, life, 0);
  }

  onMuzzle: ((p: THREE.Vector3Like) => void) | null = null;

  muzzle(p: THREE.Vector3Like, d: THREE.Vector3Like, k = 1, hex = 0xffb060): void {
    this.onMuzzle?.(p);
    const col = C(hex, 6);
    const n = Math.max(3, Math.round(6 * this.detail));
    // Flash travels out along the barrel, never back toward the camera.
    for (let i = 0; i < n; i++) {
      const along = 0.08 + i * 0.16 * k;
      this.particle({
        x: p.x + d.x * along, y: p.y + d.y * along, z: p.z + d.z * along,
        vx: d.x * rand(12, 24), vy: d.y * rand(12, 24), vz: d.z * rand(12, 24),
        life: 0.04 + i * 0.005, s0: (0.1 + i * 0.035) * k, s1: (0.16 + i * 0.05) * k, color: col, add: 1, cell: CELL_GLOW,
      });
    }
    const sparks = Math.max(3, Math.round(7 * this.detail));
    for (let i = 0; i < sparks; i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: d.x * rand(12, 26) + rand(-0.7, 0.7), vy: d.y * rand(12, 26) + rand(-0.7, 0.7), vz: d.z * rand(12, 26) + rand(-0.7, 0.7), life: rand(0.05, 0.12), s0: 0.048 * k, s1: 0.016, color: col, add: 1, cell: CELL_SPARK, drag: 4 });
    const smoke = Math.max(1, Math.round(3 * this.detail));
    for (let i = 0; i < smoke; i++) this.particle({ x: p.x + d.x * 0.12, y: p.y + d.y * 0.12, z: p.z + d.z * 0.12, vx: d.x * rand(2.2, 4.2) + rand(-0.25, 0.25), vy: d.y * rand(2.2, 4.2) + 0.35, vz: d.z * rand(2.2, 4.2) + rand(-0.25, 0.25), life: rand(0.38, 0.62), s0: 0.08 * k, s1: 0.58 * k, color: C(0x9a948c, this.ambient * 0.6), add: 0, alpha: 0.2, cell: CELL_SMOKE, drag: 3 });
    this.particle({ x: p.x + d.x * 0.1, y: p.y + d.y * 0.1, z: p.z + d.z * 0.1, vx: d.x * 6, vy: d.y * 6, vz: d.z * 6, life: 0.035, s0: 0.12 * k, s1: 0.05 * k, color: col, add: 1, cell: CELL_GLOW });
    this.flash({ x: p.x + d.x * 0.28, y: p.y + d.y * 0.28, z: p.z + d.z * 0.28 }, hex, 34 * k, 0.07, 18);
    this.coneFlash(p, d, k, hex);
  }

  private coneFlash(p: THREE.Vector3Like, d: THREE.Vector3Like, k: number, hex: number): void {
    const slot = this.cones[this.coneHead]!;
    this.coneHead = (this.coneHead + 1) % this.cones.length;
    this.coneDir.set(d.x, d.y, d.z).normalize();
    slot.mesh.position.set(p.x, p.y, p.z);
    slot.mesh.quaternion.setFromUnitVectors(this.coneUp, this.coneDir);
    slot.mesh.scale.set(0.55 * k, 1.85 * k, 0.55 * k);
    slot.mesh.visible = true;
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(hex);
    mat.opacity = 0.95 * this.brightFlash;
    slot.t = 0;
    slot.life = 0.055;
  }

  /** Ejected brass casing glint or plasma spark arc from a weapon's side port. */
  shell(p: THREE.Vector3Like, vel: THREE.Vector3Like, hex = 0xffcc66, energy = false): void {
    const col = C(hex, energy ? 7 : 4.2);
    this.particle({ x: p.x, y: p.y, z: p.z, vx: vel.x, vy: vel.y, vz: vel.z, life: energy ? rand(0.16, 0.28) : rand(0.32, 0.52), s0: energy ? 0.04 : 0.024, s1: 0.012, color: col, add: 1, cell: CELL_SPARK, gravity: energy ? 2.5 : 11.5, drag: energy ? 3.5 : 0.8 });
    if (energy) {
      this.particle({ x: p.x, y: p.y, z: p.z, vx: vel.x * 0.6 + rand(-0.6, 0.6), vy: vel.y * 0.6 + rand(0.2, 0.9), vz: vel.z * 0.6 + rand(-0.6, 0.6), life: 0.18, s0: 0.07, s1: 0.01, color: col, add: 1, alpha: 0.75, cell: CELL_GLOW, drag: 4 });
    } else {
      this.particle({ x: p.x, y: p.y, z: p.z, vx: vel.x * 0.25, vy: 0.5, vz: vel.z * 0.25, life: 0.35, s0: 0.04, s1: 0.16, color: C(0xa6a098, this.ambient * 0.55), add: 0, alpha: 0.14, cell: CELL_SMOKE, drag: 3.5 });
    }
  }

  impact(p: THREE.Vector3Like, n: THREE.Vector3Like, surface: string, k = 1): void {
    const q = Math.max(0.35, this.detail) * k;
    if (surface === "water") {
      for (let i = 0; i < Math.round(10 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: rand(-1.6, 1.6), vy: rand(2.4, 7.4) * k, vz: rand(-1.6, 1.6), life: rand(0.35, 0.8), s0: 0.12, s1: 0.48, color: C(0xd6ecec, this.ambient), add: 0, alpha: 0.55, cell: CELL_SMOKE, gravity: 9.8 });
      return;
    }
    if (surface === "sand" || surface === "terrain") {
      const dust = C(0xc2b08a, this.ambient * 0.95);
      for (let i = 0; i < Math.round(11 * q); i++) this.particle({ x: p.x, y: p.y + 0.04, z: p.z, vx: n.x * rand(0.6, 3.2) + rand(-1.3, 1.3), vy: rand(1.4, 4.2), vz: n.z * rand(0.6, 3.2) + rand(-1.3, 1.3), life: rand(0.5, 1.15), s0: 0.18, s1: rand(0.7, 1.45), color: dust, add: 0, alpha: 0.62, cell: CELL_SMOKE, drag: 2.1, gravity: 1.4 });
      this.decal(p, n, rand(0.2, 0.34) * (k > 1 ? 1.4 : 1));
      return;
    }
    if (surface === "jungle") {
      const leaf = C(0x4d6a32, this.ambient);
      for (let i = 0; i < Math.round(9 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: n.x * rand(1.2, 4.4) + rand(-2.2, 2.2), vy: rand(0.8, 3.4), vz: n.z * rand(1.2, 4.4) + rand(-2.2, 2.2), life: rand(0.4, 0.9), s0: 0.06, s1: 0.18, color: leaf, add: 0, alpha: 0.7, cell: CELL_SMOKE, drag: 2.6, gravity: 3.2 });
      this.decal(p, n, rand(0.14, 0.24));
      return;
    }
    if (surface === "wood" || surface === "canvas") {
      const chip = surface === "wood" ? C(0x8a6238, this.ambient) : C(0x9a8f74, this.ambient);
      for (let i = 0; i < Math.round(8 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: n.x * rand(2, 7) + rand(-2.4, 2.4), vy: n.y * rand(1.4, 5) + rand(0.4, 2.2), vz: n.z * rand(2, 7) + rand(-2.4, 2.4), life: rand(0.28, 0.7), s0: 0.05, s1: 0.02, color: chip, add: 0, alpha: 0.85, cell: CELL_SPARK, gravity: 11, drag: 1.2 });
      this.decal(p, n, rand(0.12, 0.22));
      return;
    }
    const metal = surface === "metal";
    const chips = Math.round((metal ? 14 : 7) * q);
    for (let i = 0; i < chips; i++) {
      this.particle({ x: p.x, y: p.y, z: p.z, vx: n.x * rand(2.4, 9.5) + rand(-4.4, 4.4), vy: n.y * rand(2.2, 9.0) + rand(-2, 5.5), vz: n.z * rand(2.4, 9.5) + rand(-4.4, 4.4), life: rand(0.16, metal ? 0.65 : 0.38), s0: metal ? 0.042 : 0.032, s1: 0.014, color: FIRE[i % 3]!, add: 1, cell: CELL_SPARK, gravity: 12.5, drag: 1.1 });
    }
    if (!metal) {
      const dust = surface === "concrete" || surface === "stone" ? C(0xa8a49a, this.ambient * 0.78) : DUST.clone().multiplyScalar(this.ambient * 0.85);
      for (let i = 0; i < Math.round(6 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: n.x * rand(0.5, 2.8) + rand(-0.7, 0.7), vy: n.y * rand(0.5, 2.8) + rand(0.1, 0.9), vz: n.z * rand(0.5, 2.8) + rand(-0.7, 0.7), life: rand(0.5, 1.15), s0: 0.11, s1: rand(0.52, 1.05), color: dust, add: 0, alpha: 0.44, cell: CELL_SMOKE, drag: 2.4 });
      this.decal(p, n, rand(0.16, 0.28) * (k > 1 ? 1.5 : 1));
      if (this.detail > 0.35) this.burst(p, Math.max(2, Math.round(3 * q)), surface === "stone" ? [0x8a8680, 0x5c5852] : [0xb0aaa0, 0x6e6a64], 3.4 * k);
    } else {
      this.particle({ x: p.x, y: p.y, z: p.z, life: 0.08, s0: 0.36, s1: 0.6, color: FIRE[0]!, add: 1, cell: CELL_GLOW });
      this.decal(p, n, rand(0.1, 0.18));
    }
  }

  explosion(p: THREE.Vector3Like, r: number, kind: BlastKind = "wreck"): void {
    const at = { x: p.x, y: p.y, z: p.z };
    if (kind === "emp") {
      this.flash(p, 0x9fe8ff, 420, 0.45, r * 4);
      this.particle({ ...at, life: 0.55, s0: 1, s1: r * 2.4, color: TRACER.emp, add: 1, alpha: 0.8, cell: CELL_RING });
      this.particle({ ...at, life: 0.18, s0: r * 0.6, s1: r, color: TRACER.emp, add: 1, cell: CELL_GLOW });
      for (let i = 0; i < 40; i++) {
        const a = rand(0, 6.28);
        const e = rand(-0.3, 1);
        const s = rand(8, 22);
        this.particle({ ...at, vx: Math.cos(a) * s, vy: e * s * 0.5, vz: Math.sin(a) * s, life: rand(0.3, 0.8), s0: 0.06, s1: 0.02, color: TRACER.emp, add: 1, cell: CELL_SPARK, drag: 2 });
      }
      return;
    }
    this.flash(p, 0xff9a50, 380 * Math.min(2, r / 4), 0.35, r * 7);
    this.particle({ ...at, life: 0.12, s0: r * 0.8, s1: r * 1.5, color: FIRE[0]!, add: 1, cell: CELL_GLOW });
    this.particle({ ...at, life: 0.32, s0: r * 0.4, s1: r * 2.5, color: C(0xffc890, 1.4), add: 1, alpha: 0.4, cell: CELL_RING });
    for (let i = 0; i < 14; i++) {
      const s = rand(0.5, 1.5) * r;
      const a = rand(0, 6.28);
      this.particle({ ...at, vx: Math.cos(a) * s, vy: rand(0.2, 1.6) * r * 0.8, vz: Math.sin(a) * s, life: rand(0.25, 0.6), s0: r * 0.25, s1: r * rand(0.5, 0.9), color: FIRE[i % 3]!, add: 0.85, alpha: 0.85, cell: CELL_SMOKE, drag: 4 });
    }
    for (let i = 0; i < 12; i++) {
      const a = rand(0, 6.28);
      const s = rand(0.2, 0.9) * r;
      this.particle({ ...at, vx: Math.cos(a) * s, vy: rand(0.5, 2.2), vz: Math.sin(a) * s, life: rand(1.4, 3.4), s0: r * 0.35, s1: r * rand(0.9, 1.7), color: SMOKE.clone().multiplyScalar(0.4 + this.ambient * rand(0.7, 1.4)), add: 0, alpha: 0.6, cell: CELL_SMOKE, drag: 1.6, gravity: -0.5 });
    }
    for (let i = 0; i < 26; i++) {
      const a = rand(0, 6.28);
      const s = rand(4, 16);
      this.particle({ ...at, vx: Math.cos(a) * s, vy: rand(1, 13), vz: Math.sin(a) * s, life: rand(0.4, 1.3), s0: 0.07, s1: 0.02, color: FIRE[i % 3]!, add: 1, cell: CELL_SPARK, gravity: 14, drag: 0.6 });
    }
  }

  burst(p: THREE.Vector3Like, n: number, colors: readonly number[], power: number): void {
    for (let i = 0; i < n; i++) {
      const s = rand(0.12, 0.42);
      this.shards[this.shardHead] = {
        p: new THREE.Vector3(p.x + rand(-0.4, 0.4), p.y + rand(-0.3, 0.5), p.z + rand(-0.4, 0.4)),
        v: new THREE.Vector3(rand(-1, 1) * power, rand(0.3, 1.2) * power, rand(-1, 1) * power),
        q: new THREE.Quaternion().random(),
        w: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)),
        s: new THREE.Vector3(s * rand(0.6, 1.6), s * rand(0.2, 0.7), s * rand(0.6, 1.4)),
        life: rand(5, 9),
      };
      this.debris.setColorAt(this.shardHead, new THREE.Color(colors[i % colors.length]!));
      this.shardHead = (this.shardHead + 1) % DEBRIS;
    }
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
  }

  decal(p: THREE.Vector3Like, n: THREE.Vector3Like, size: number): void {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n.x, n.y, n.z).normalize());
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rand(0, 6.28)));
    this.m.compose(new THREE.Vector3(p.x + n.x * 0.02, p.y + n.y * 0.02, p.z + n.z * 0.02), q, new THREE.Vector3(size, size, size));
    this.decals.setMatrixAt(this.decalHead, this.m);
    this.decalHead = (this.decalHead + 1) % DECALS;
    this.decals.instanceMatrix.needsUpdate = true;
  }

  /** Tyre dust, hover spray, landing puffs. */
  dust(x: number, y: number, z: number, water: boolean, k: number): void {
    this.particle({ x: x + rand(-0.3, 0.3), y: y + 0.1, z: z + rand(-0.3, 0.3), vx: rand(-1, 1), vy: rand(0.4, 1.6) * k, vz: rand(-1, 1), life: rand(0.6, 1.3), s0: 0.3 * k, s1: rand(1.1, 2) * k, color: water ? C(0xd6e8e8, this.ambient) : DUST.clone().multiplyScalar(this.ambient * 0.7), add: 0, alpha: 0.3, cell: CELL_SMOKE, drag: 1.4, gravity: water ? 3 : 0 });
  }

  setBolts(list: readonly Bolt[]): void {
    const n = Math.min(BOLTS, list.length);
    this.boltMesh.count = n;
    const q = new THREE.Quaternion();
    const fwd = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < n; i++) {
      const b = list[i]!;
      q.setFromUnitVectors(fwd, new THREE.Vector3(b.dx, b.dy, b.dz));
      this.m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.size, b.size, b.size * 3.2));
      this.boltMesh.setMatrixAt(i, this.m);
      this.boltMesh.setColorAt(i, C(b.color, 7));
    }
    if (n) {
      this.boltMesh.instanceMatrix.needsUpdate = true;
      this.boltMesh.instanceColor!.needsUpdate = true;
    }
  }

  // ---- Frame -------------------------------------------------------------

  update(dt: number, cam: THREE.Vector3, col: CollisionWorld): void {
    this.updateLights(dt, cam);
    let moved = false;
    for (let i = 0; i < DEBRIS; i++) {
      const s = this.shards[i];
      if (!s) continue;
      moved = true;
      s.life -= dt;
      if (s.life <= 0) {
        this.shards[i] = null;
        this.debris.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        continue;
      }
      if (s.v.lengthSq() > 0.02 || s.w.lengthSq() > 0.02) {
        s.v.y -= 13 * dt;
        s.p.addScaledVector(s.v, dt);
        const g = col.groundAt(s.p.x, s.p.z, s.p.y + 0.4) + 0.06;
        if (s.p.y < g) {
          s.p.y = g;
          s.v.set(s.v.x * 0.55, Math.abs(s.v.y) > 1.5 ? -s.v.y * 0.32 : 0, s.v.z * 0.55);
          s.w.multiplyScalar(0.5);
        }
        s.q.premultiply(new THREE.Quaternion(s.w.x * dt * 0.5, s.w.y * dt * 0.5, s.w.z * dt * 0.5, 1)).normalize();
      }
      const k = Math.min(1, s.life);
      this.debris.setMatrixAt(i, this.m.compose(s.p, s.q, s.s.clone().multiplyScalar(k)));
    }
    if (moved) this.debris.instanceMatrix.needsUpdate = true;
    this.particles.flush();
  }

  private updateLights(dt: number, cam: THREE.Vector3): void {
    this.lightClock -= dt;
    if (this.lightClock <= 0) {
      this.lightClock = 0.25;
      const near = this.sites
        .map((s) => ({ s, d: Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z) / (s.range / 24) }))
        .filter((e) => e.d < 110)
        .sort((a, b) => a.d - b.d)
        .slice(0, this.worldLights.length)
        .map((e) => e.s);
      for (const l of this.worldLights) if (l.site && !near.includes(l.site)) l.k = Math.min(l.k, 0.99);
      const free = this.worldLights.filter((l) => !l.site || !near.includes(l.site));
      for (const s of near) {
        if (this.worldLights.some((l) => l.site === s)) continue;
        const slot = free.pop();
        if (!slot) break;
        slot.site = s;
        slot.k = 0;
        slot.light.position.set(s.x, s.y, s.z);
        slot.light.color.setHex(s.color);
        slot.light.distance = s.range;
      }
    }
    for (const l of this.worldLights) {
      l.k = Math.min(1, l.k + dt * 3);
      l.light.intensity = l.site ? l.site.intensity * this.supply(l.site) * l.k * (0.94 + 0.06 * Math.sin(this.time.value * 7 + l.light.position.x)) : 0;
    }
    for (const f of this.flashes) {
      f.t += dt;
      f.light.intensity = f.t < f.life ? f.power * (1 - f.t / f.life) ** 1.5 : 0;
    }
    for (const c of this.cones) {
      c.t += dt;
      const mat = c.mesh.material as THREE.MeshBasicMaterial;
      if (c.t < c.life) mat.opacity = 0.95 * this.brightFlash * (1 - c.t / c.life);
      else {
        mat.opacity = 0;
        c.mesh.visible = false;
      }
    }
  }

  /** Mains lights inside the Citadel go out with its relay. Fires keep burning. */
  private supply(s: LightSite): number {
    const c = shared.uCity.value;
    return s.flame || Math.hypot(s.x - c.x, s.z - c.y) > c.z ? 1 : shared.uPower.value;
  }

  dispose(): void {
    this.particles.dispose();
    this.beams.dispose();
    this.atlas.dispose();
    this.debris.geometry.dispose();
    this.debris.dispose();
    const dm = this.decals.material as THREE.MeshStandardMaterial;
    dm.map?.dispose();
    dm.dispose();
    this.decals.geometry.dispose();
    this.decals.dispose();
    this.boltMesh.geometry.dispose();
    (this.boltMesh.material as THREE.Material).dispose();
    this.boltMesh.dispose();
    const seen = new Set<THREE.BufferGeometry>();
    for (const c of this.cones) {
      if (!seen.has(c.mesh.geometry)) {
        seen.add(c.mesh.geometry);
        c.mesh.geometry.dispose();
      }
      (c.mesh.material as THREE.Material).dispose();
    }
  }
}
