import * as THREE from "three";
import type { BlastKind, WeaponId } from "../content/weapons.ts";
import type { CollisionWorld } from "../world/collision.ts";
import type { LightSite } from "../world/types.ts";
import { findSurface, fitStain, STAIN_DROP, STAIN_REACH, surfaceBehind } from "./decals.ts";
import { shared, type MaterialLibrary } from "./materials.ts";
import { PAL } from "./palette.ts";
import { particleAtlas } from "./textures.ts";
import { chunkScreenLimit, clampTowardCamera, Wreckage } from "./wreckage.ts";

export const CELL_GLOW = 0;
export const CELL_SMOKE = 1;
export const CELL_SPARK = 2;
export const CELL_RING = 3;

export interface Emit {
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
  // Written so that a broken age or life hides the particle too.
  if (!(t >= 0.0 && t < 1.0)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float drag = max(iSize.w, 0.001);
  float travel = (1.0 - exp(-drag * age)) / drag;
  vec3 p = iPos.xyz + iVel.xyz * travel;
  p.y -= 0.5 * iSize.z * age * age;
  float cell = iMisc.x;
  if (cell > 0.5 && cell < 1.5) p.xz += uWind * age * 0.7;
  float size = mix(iSize.x, iSize.y, 1.0 - pow(1.0 - t, 2.0));
  vec3 vel = iVel.xyz * exp(-drag * age) - vec3(0.0, iSize.z * age, 0.0);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float dist = max(-mv.z, 0.04);
  // Keep close puffs from covering the view. Sparks stay readable.
  // Cloud banks stay small on screen. Blood and impact dust may read larger at range.
  float cap = cell > 0.5 && cell < 1.5 ? (iSize.x > 8.0 ? dist * 0.16 : dist * 0.30) : dist * 0.42;
  size = min(size, cap);
  vec2 q = position.xy;
  if (cell > 1.5 && cell < 2.5) {
    vec3 vv = (viewMatrix * vec4(vel, 0.0)).xyz;
    float vlen = length(vv.xy);
    // A spark flying along the view axis has almost no screen velocity.
    // The old fallback stood that spark up as a tall vertical column.
    vec2 dir = vlen > 0.08 ? vv.xy / vlen : vec2(1.0, 0.0);
    float stretch = vlen > 0.08 ? 1.0 + min(length(vel) * 0.16, 2.2) : 1.0;
    q = dir * q.y * stretch + vec2(-dir.y, dir.x) * q.x;
  } else {
    float a = iMisc.z + iMisc.w * age;
    q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
  }
  mv.xy += q * size;
  gl_Position = projectionMatrix * mv;
  vUv = vec2((uv.x + cell) * 0.25, uv.y);
  float fade = cell > 0.5 && cell < 1.5 ? smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.3) : 1.0 - t * t;
  fade *= smoothstep(0.2, 1.5, -mv.z);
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

  /** Reusing a slot overwrites every attribute, so nothing carries over from its last particle. */
  emit(e: Emit): void {
    if (!(e.life > 0) || !Number.isFinite(e.life + e.x + e.y + e.z + (e.vx ?? 0) + (e.vy ?? 0) + (e.vz ?? 0))) return;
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
  // A shot aimed down the view axis makes cross(dir, toCam) collapse. The old
  // normalize then stood the tracer up as a tall tan column at the impact.
  vec3 toCam = cameraPosition - p;
  vec3 side = cross(dir, toCam);
  float side2 = dot(side, side);
  if (side2 < 1e-6) {
    side = cross(dir, vec3(0.0, 1.0, 0.0));
    side2 = dot(side, side);
    if (side2 < 1e-6) side = vec3(1.0, 0.0, 0.0);
    else side *= inversesqrt(side2);
  } else side *= inversesqrt(side2);
  float w = iM.x * (streak > 0.0 ? 1.0 : 1.0 - t * 0.7);
  w = max(w, length(toCam) * 0.0011);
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

/** Live decal slots follow the draw tier so mobile and low keep fewer stains. */
export function decalBudget(detail: number): number {
  if (detail < 0.15) return 28;
  if (detail < 0.35) return 48;
  if (detail < 0.8) return 88;
  return DECALS;
}

/** World-size cap so a bullet hole never becomes a wall-sized stain. */
export const DECAL_CAP = 0.78;

/** Shrink impact dust as the camera closes in, and keep a floor so a distant puff still reads. */
export function impactPuffScale(dist: number): number {
  if (dist >= 6) return 1;
  if (dist <= 1.5) return 0.12;
  return 0.12 + 0.88 * ((dist - 1.5) / 4.5);
}

/** Cap a decal in metres, then shrink it again when the camera is pressed against the surface. */
export function capDecalSize(size: number, dist: number, cap = DECAL_CAP): number {
  const byDist = Math.max(0.06, dist * (cap > DECAL_CAP ? 0.34 : 0.22));
  return Math.min(size, cap, byDist);
}

/** Longest any drop of blood stays in the air, in seconds. */
export const BLOOD_LIFE = 0.55;
export const BLOOD_GRAVITY = 14;

/** Drops and mist thrown from a wound. Every one falls and is gone well inside a second, on every tier. */
export function bloodSpray(p: THREE.Vector3Like, dir: THREE.Vector3Like, heavy: boolean, detail: number): Emit[] {
  const q = Math.max(0.35, detail);
  const blood = C(0x7a1210, 0.95);
  const mist = C(0x8a1814, 0.7);
  const out: Emit[] = [];
  const n = Math.round((heavy ? 36 : 14) * q);
  for (let i = 0; i < n; i++) {
    out.push({ x: p.x, y: p.y, z: p.z, vx: dir.x * rand(2.6, 8.2) + rand(-2.8, 2.8), vy: dir.y * rand(0.8, 2.4) + rand(0.4, 2.8), vz: dir.z * rand(2.6, 8.2) + rand(-2.8, 2.8), life: rand(0.28, BLOOD_LIFE), s0: heavy ? 0.28 : 0.14, s1: 0.06, color: blood, add: 0, alpha: 0.96, cell: CELL_SPARK, gravity: BLOOD_GRAVITY, drag: 0.55 });
  }
  for (let i = 0; i < Math.round(6 * q); i++) out.push({ x: p.x, y: p.y, z: p.z, vx: dir.x * rand(0.6, 2.2) + rand(-1.0, 1.0), vy: rand(0.2, 1.1), vz: dir.z * rand(0.6, 2.2) + rand(-1.0, 1.0), life: rand(0.18, 0.34), s0: 0.16, s1: 0.32, color: mist, add: 0, alpha: 0.32, cell: CELL_SMOKE, gravity: 8, drag: 2.8 });
  return out;
}

const DOWN = { x: 0, y: -1, z: 0 };

/** View-space flash: a camera-facing star with a forward spike, gone in about 3 frames. */
const VIEW_FLASH: Record<WeaponId, { len: number; wide: number; petals: number; spike: boolean }> = {
  pistol: { len: 0.09, wide: 0.038, petals: 5, spike: false },
  rifle: { len: 0.12, wide: 0.05, petals: 6, spike: false },
  hmg: { len: 0.16, wide: 0.068, petals: 6, spike: true },
  scatter: { len: 0.11, wide: 0.05, petals: 6, spike: false },
  rail: { len: 0.09, wide: 0.038, petals: 4, spike: true },
  flame: { len: 0.2, wide: 0.07, petals: 4, spike: false },
  arc: { len: 0.1, wide: 0.046, petals: 6, spike: false },
};

interface ViewFlashSlot {
  group: THREE.Group;
  cone: THREE.Mesh;
  core: THREE.Mesh;
  streak: THREE.Mesh;
  side: THREE.Mesh;
  petals: THREE.Mesh[];
  t: number;
  life: number;
}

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
  /** First-person flash lives here so it lines up with the viewmodel barrel. */
  readonly viewGroup = new THREE.Group();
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
  /** Off keeps sparks and dust. On adds blood, giblets, oil and torn metal. */
  gore = true;
  readonly wreckage = new Wreckage();
  /** What decals may stick to. Without it none are placed. */
  surfaces: CollisionWorld | null = null;
  private readonly cones: { mesh: THREE.Mesh; t: number; life: number }[] = [];
  private coneHead = 0;
  private readonly coneDir = new THREE.Vector3();
  private readonly coneUp = new THREE.Vector3(0, 1, 0);
  private readonly flashAt = new THREE.Vector3();
  private readonly flashDir = new THREE.Vector3();
  private readonly flashQuat = new THREE.Quaternion();
  private readonly viewQuat = new THREE.Quaternion();
  private decalCapUsed = DECALS;
  private readonly cam = new THREE.Vector3(0, 1e4, 0);
  private readonly viewFlashes: ViewFlashSlot[] = [];
  private viewFlashHead = 0;
  private readonly petalMap: THREE.CanvasTexture;
  private readonly viewConeGeo: THREE.ConeGeometry;
  private readonly viewSpikeGeo: THREE.ConeGeometry;
  private readonly viewCoreGeo: THREE.SphereGeometry;
  private readonly viewPetalGeo: THREE.PlaneGeometry;

  constructor(lib: MaterialLibrary, sites: LightSite[], time: { value: number }, wind: { value: THREE.Vector2 }, capacity: number, hard: THREE.Material) {
    this.time = time;
    this.sites = sites;
    this.particles = new Particles(capacity, this.atlas, time, wind);
    this.beams = new Beams(time);
    const shard = new THREE.BoxGeometry(1, 0.22, 0.72);
    const cols = new Float32Array(shard.attributes.position!.count * 3).fill(1);
    shard.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    this.debris = new THREE.InstancedMesh(shard, hard, DEBRIS);
    this.debris.castShadow = false;
    this.debris.frustumCulled = false;
    for (let i = 0; i < DEBRIS; i++) {
      this.debris.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.debris.setColorAt(i, new THREE.Color(0xffffff));
    }
    const decalMat = new THREE.MeshStandardMaterial({ map: this.decalTexture(), transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.decals = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), decalMat, DECALS);
    this.decals.frustumCulled = false;
    this.decals.renderOrder = 2;
    for (let i = 0; i < DECALS; i++) {
      this.decals.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.decals.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.boltMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), BOLTS);
    this.boltMesh.frustumCulled = false;
    this.boltMesh.count = 0;
    this.boltMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.group.add(this.particles.mesh, this.beams.mesh, this.debris, this.decals, this.boltMesh, this.wreckage.group);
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
    const coneGeo = new THREE.ConeGeometry(0.16, 0.72, 7, 1, true);
    coneGeo.translate(0, 0.36, 0);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffc078, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(coneGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 22;
      this.group.add(mesh);
      this.cones.push({ mesh, t: 9, life: 0.03 });
    }
    this.petalMap = this.petalTexture();
    this.viewConeGeo = new THREE.ConeGeometry(0.5, 1, 8, 1, false);
    this.viewConeGeo.rotateX(-Math.PI / 2);
    this.viewConeGeo.translate(0, 0, -0.5);
    this.viewSpikeGeo = new THREE.ConeGeometry(0.5, 1, 6, 1, false);
    this.viewSpikeGeo.rotateX(-Math.PI / 2);
    this.viewSpikeGeo.translate(0, 0, -0.5);
    this.viewCoreGeo = new THREE.SphereGeometry(0.5, 8, 6);
    this.viewPetalGeo = new THREE.PlaneGeometry(1, 1);
    this.viewPetalGeo.translate(0, 0.5, 0);
    for (let i = 0; i < 4; i++) this.viewFlashes.push(this.makeViewFlash());
    void lib;
  }

  private petalTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const g = c.getContext("2d")!;
    const grd = g.createLinearGradient(32, 128, 32, 0);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.22, "rgba(255,236,196,0.95)");
    grd.addColorStop(0.55, "rgba(255,168,72,0.72)");
    grd.addColorStop(1, "rgba(255,110,32,0)");
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(32, 126);
    g.lineTo(54, 86);
    g.lineTo(40, 8);
    g.lineTo(32, 0);
    g.lineTo(24, 8);
    g.lineTo(10, 86);
    g.closePath();
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private makeViewFlash(): ViewFlashSlot {
    const group = new THREE.Group();
    group.visible = false;
    const flashMat = (color: number, map: THREE.Texture | undefined, blend: THREE.Blending) => new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity: 0, blending: blend, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
    const cone = new THREE.Mesh(this.viewConeGeo, flashMat(0xffe2b0, undefined, THREE.AdditiveBlending));
    const core = new THREE.Mesh(this.viewCoreGeo, flashMat(0xfff6e8, undefined, THREE.AdditiveBlending));
    const streak = new THREE.Mesh(this.viewPetalGeo, flashMat(0xfff1d2, this.petalMap, THREE.AdditiveBlending));
    streak.rotation.order = "ZXY";
    const petals: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const petal = new THREE.Mesh(this.viewPetalGeo, flashMat(0xffc078, this.petalMap, THREE.AdditiveBlending));
      petal.rotation.order = "ZXY";
      petal.renderOrder = 24;
      petal.frustumCulled = false;
      petals.push(petal);
      group.add(petal);
    }
    const side = new THREE.Mesh(this.viewPetalGeo, flashMat(0xffe0b0, this.petalMap, THREE.AdditiveBlending));
    side.rotation.order = "ZXY";
    side.renderOrder = 24;
    side.frustumCulled = false;
    cone.renderOrder = 23;
    streak.renderOrder = 24;
    core.renderOrder = 25;
    cone.frustumCulled = streak.frustumCulled = core.frustumCulled = false;
    cone.visible = false;
    core.visible = false;
    streak.visible = false;
    group.add(cone, streak, core, side);
    this.viewGroup.add(group);
    return { group, cone, core, streak, side, petals, t: 9, life: 0.028 };
  }

  private decalTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const rim = g.createRadialGradient(64, 64, 16, 64, 64, 60);
    rim.addColorStop(0, "rgba(210, 204, 192, 0.28)");
    rim.addColorStop(0.5, "rgba(186, 176, 158, 0.55)");
    rim.addColorStop(1, "rgba(168, 148, 112, 0)");
    g.fillStyle = rim;
    g.beginPath();
    g.arc(64, 64, 60, 0, 6.28);
    g.fill();
    const pit = g.createRadialGradient(64, 64, 2, 64, 64, 30);
    pit.addColorStop(0, "rgba(12, 10, 8, 0.94)");
    pit.addColorStop(0.55, "rgba(36, 30, 24, 0.78)");
    pit.addColorStop(1, "rgba(28, 20, 14, 0)");
    g.fillStyle = pit;
    g.beginPath();
    g.arc(64, 64, 28, 0, 6.28);
    g.fill();
    for (let i = 0; i < 220; i++) {
      const a = Math.random() * 6.28;
      const r = Math.pow(Math.random(), 1.4) * 52;
      const s = (1 - r / 64) * 12 + 1.4;
      g.fillStyle = `rgba(${18 + Math.random() * 16},${14 + Math.random() * 10},8,${0.38 * (1 - r / 58)})`;
      g.beginPath();
      g.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, s, s * 0.62, a, 0, 6.28);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ---- Emitters ----------------------------------------------------------

  /** Keep close-range clamps in step with the camera that just fired. */
  lookFrom(cam: THREE.Vector3Like): void {
    this.cam.set(cam.x, cam.y, cam.z);
    this.wreckage.lookFrom(cam);
  }

  particle(e: Emit): void {
    const dist = Math.hypot(e.x - this.cam.x, e.y - this.cam.y, e.z - this.cam.z);
    if (e.cell === CELL_SMOKE && (e.add ?? 0) < 0.5) {
      const k = impactPuffScale(dist);
      const alpha = dist < 1.5 ? (e.alpha ?? 1) * Math.max(0, (dist - 0.25) / 1.25) : e.alpha;
      this.particles.emit({ ...e, s0: e.s0 * k, s1: e.s1 * k, alpha });
      return;
    }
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
    const col = C(hex, 3.2);
    const sparks = Math.max(3, Math.round(7 * this.detail));
    for (let i = 0; i < sparks; i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: d.x * rand(12, 26) + rand(-0.7, 0.7), vy: d.y * rand(12, 26) + rand(-0.7, 0.7), vz: d.z * rand(12, 26) + rand(-0.7, 0.7), life: rand(0.04, 0.09), s0: 0.04 * k, s1: 0.012, color: col, add: 1, cell: CELL_SPARK, drag: 4 });
    const smoke = Math.max(1, Math.round(3 * this.detail));
    for (let i = 0; i < smoke; i++) this.particle({ x: p.x + d.x * 0.18, y: p.y + d.y * 0.18, z: p.z + d.z * 0.18, vx: d.x * rand(2.2, 4.2) + rand(-0.25, 0.25), vy: d.y * rand(2.2, 4.2) + 0.35, vz: d.z * rand(2.2, 4.2) + rand(-0.25, 0.25), life: rand(0.38, 0.62), s0: 0.08 * k, s1: 0.58 * k, color: C(0x9a948c, this.ambient * 0.6), add: 0, alpha: 0.2, cell: CELL_SMOKE, drag: 3 });
    this.flash({ x: p.x + d.x * 0.35, y: p.y + d.y * 0.35, z: p.z + d.z * 0.35 }, hex, 28 * k, 0.04, 16);
    this.coneFlash(p, d, k, hex);
  }

  /** Smoke, sparks and a ground light for the local gun. The visible cone is drawn in view space. */
  muzzleLocal(p: THREE.Vector3Like, d: THREE.Vector3Like, k = 1, hex = 0xffb060): void {
    this.onMuzzle?.(p);
    const smoke = Math.max(4, Math.round(6 * this.detail));
    for (let i = 0; i < smoke; i++) this.particle({ x: p.x + d.x * 0.22, y: p.y + d.y * 0.22, z: p.z + d.z * 0.22, vx: d.x * rand(1.1, 2.4) + rand(-0.28, 0.28), vy: d.y * rand(0.8, 1.8) + rand(0.2, 0.55), vz: d.z * rand(1.1, 2.4) + rand(-0.28, 0.28), life: rand(0.32, 0.55), s0: 0.1 * k, s1: 0.36 * k, color: C(0x9a948c, this.ambient * 0.62), add: 0, alpha: 0.38, cell: CELL_SMOKE, drag: 3.2, age: 0.05 });
    this.flash({ x: p.x + d.x * 0.7, y: p.y + d.y * 0.08, z: p.z + d.z * 0.7 }, hex, 36 * k, 0.055, 16);
  }

  /** Sharp forward star of 3–4 petals, elongated along the barrel, plus a small side flare. */
  muzzleView(joint: THREE.Object3D, k: number, _hex: number, id: WeaponId): void {
    const spec = VIEW_FLASH[id];
    const slot = this.viewFlashes[this.viewFlashHead]!;
    this.viewFlashHead = (this.viewFlashHead + 1) % this.viewFlashes.length;
    for (const other of this.viewFlashes) {
      if (other === slot) continue;
      other.group.visible = false;
      other.t = other.life;
    }
    const scale = 0.92 + 0.08 * Math.min(1.4, k);
    const len = spec.len * scale;
    const wide = spec.wide * scale;
    joint.updateWorldMatrix(true, false);
    this.viewGroup.updateWorldMatrix(true, false);
    joint.getWorldPosition(this.flashAt);
    joint.getWorldQuaternion(this.flashQuat);
    this.flashDir.set(0, 0, -1).applyQuaternion(this.flashQuat).normalize();
    this.viewGroup.worldToLocal(this.flashAt);
    this.viewGroup.getWorldQuaternion(this.viewQuat);
    this.flashDir.applyQuaternion(this.viewQuat.invert()).normalize();
    // Keep the star on the barrel. A muzzle pointed back at the eye stays hidden.
    if (this.flashDir.z > -0.12) this.flashDir.set(0, 0, -1);
    if (slot.group.parent !== this.viewGroup) this.viewGroup.add(slot.group);
    // Face the star at the camera. A barrel-aligned petal can point back over the receiver.
    slot.group.position.copy(this.flashAt).addScaledVector(this.flashDir, 0.03);
    slot.group.quaternion.identity();
    // Recoil pulls the muzzle toward the eye. Cap the star so it stays a muzzle burst.
    const dist = Math.max(0.16, this.flashAt.length());
    const fit = Math.min(1.0, Math.max(0.78, dist / 0.62));
    slot.group.scale.setScalar(fit);
    slot.group.visible = true;
    const px = this.flashDir.x;
    const py = this.flashDir.y;
    const plen = Math.hypot(px, py);
    // Screen angle of the barrel. +Y on a petal maps to (-sin, cos) after a Z turn.
    const along = plen > 0.04 ? Math.atan2(-px, py) : 0;
    slot.cone.visible = true;
    slot.cone.quaternion.setFromUnitVectors(this.coneUp.set(0, 0, -1), this.flashDir);
    this.coneUp.set(0, 1, 0);
    slot.cone.scale.set(wide * 0.42, wide * 0.42, Math.min(0.16, len * 0.62));
    const coneMat = slot.cone.material as THREE.MeshBasicMaterial;
    coneMat.color.setHex(spec.spike ? 0xd8fbff : 0xffc078).multiplyScalar(0.85);
    coneMat.opacity = 0.42 * this.brightFlash;
    slot.core.visible = true;
    slot.core.scale.setScalar(wide * 0.3);
    const coreMat = slot.core.material as THREE.MeshBasicMaterial;
    coreMat.color.setHex(spec.spike ? 0xf4ffff : 0xfff6ea).multiplyScalar(1.05);
    coreMat.opacity = 0.72 * this.brightFlash;
    slot.streak.visible = true;
    slot.streak.rotation.set(0, 0, along);
    // Keep the forward spike short. A long streak reads as the old vertical column.
    slot.streak.scale.set(wide * 0.28, len * (plen > 0.04 ? 0.92 : 0.62), 1);
    const streakMat = slot.streak.material as THREE.MeshBasicMaterial;
    streakMat.color.setHex(spec.spike ? 0xe8fbff : 0xfff4dc).multiplyScalar(1.05);
    streakMat.opacity = 0.92 * this.brightFlash;
    slot.side.visible = true;
    slot.side.rotation.set(0, 0, along + Math.PI / 2);
    slot.side.position.set(0, 0, 0);
    slot.side.scale.set(wide * 0.34, len * 0.48, 1);
    const sideMat = slot.side.material as THREE.MeshBasicMaterial;
    sideMat.color.setHex(spec.spike ? 0xb8f4f0 : 0xffd2a0).multiplyScalar(0.9);
    sideMat.opacity = 0.72 * this.brightFlash;
    const nPetal = spec.petals;
    for (let i = 0; i < slot.petals.length; i++) {
      const petal = slot.petals[i]!;
      petal.visible = i < nPetal;
      if (!petal.visible) continue;
      const angle = along + (i / nPetal) * Math.PI * 2 + rand(-0.04, 0.04);
      petal.rotation.set(0, 0, angle);
      // Petal +Y maps to (-sin angle, cos angle). Shorten any prong that runs back over the gun.
      const dirX = -Math.sin(angle);
      const dirY = Math.cos(angle);
      const forward = plen > 0.04 ? (dirX * px + dirY * py) / plen : 0.35;
      const upright = Math.abs(dirY) > 0.78 && forward < 0.55;
      const reach = (i % 2 === 0 ? 1.12 : 0.78) * (forward < -0.15 ? 0.34 : forward < 0.25 ? 0.66 : 1) * (upright ? 0.55 : 1);
      petal.scale.set(wide * rand(0.62, 0.8), len * reach, 1);
      const mat = petal.material as THREE.MeshBasicMaterial;
      mat.color.setHex(spec.spike ? 0xc8f7f4 : 0xffb45a).multiplyScalar(1.0);
      mat.opacity = 0.95 * this.brightFlash;
    }
    slot.t = 0;
    slot.life = 0.05;
  }

  private coneFlash(p: THREE.Vector3Like, d: THREE.Vector3Like, k: number, hex: number): void {
    const slot = this.cones[this.coneHead]!;
    this.coneHead = (this.coneHead + 1) % this.cones.length;
    this.coneDir.set(d.x, d.y, d.z).normalize();
    slot.mesh.position.set(p.x, p.y, p.z);
    slot.mesh.quaternion.setFromUnitVectors(this.coneUp, this.coneDir);
    const rail = hex === 0x8ff5ee;
    slot.mesh.scale.set((rail ? 0.1 : 0.16) * k, (rail ? 2.4 : 1.35) * k, (rail ? 0.1 : 0.16) * k);
    slot.mesh.visible = true;
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(hex);
    mat.opacity = 0.95 * this.brightFlash;
    slot.t = 0;
    slot.life = 0.03;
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

  impact(p: THREE.Vector3Like, n: THREE.Vector3Like, surface: string, k = 1, incoming?: THREE.Vector3Like): void {
    const q = Math.max(0.35, this.detail) * k;
    const bounce = this.reflect(n, incoming);
    if (surface === "water") {
      for (let i = 0; i < Math.round(10 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: rand(-1.6, 1.6), vy: rand(2.4, 7.4) * k, vz: rand(-1.6, 1.6), life: rand(0.35, 0.8), s0: 0.12, s1: 0.48, color: C(0xd6ecec, this.ambient), add: 0, alpha: 0.55, cell: CELL_SMOKE, gravity: 9.8 });
      return;
    }
    if (surface === "sand" || surface === "terrain") {
      const dust = C(0xc4a46e, this.ambient * 1.05);
      for (let i = 0; i < Math.round(22 * q); i++) {
        const a = rand(0, 6.28);
        const s = rand(1.8, 4.6);
        this.particle({ x: p.x + Math.cos(a) * 0.08, y: p.y + 0.03, z: p.z + Math.sin(a) * 0.08, vx: Math.cos(a) * s + bounce.x * 0.45, vy: rand(0.1, 0.48), vz: Math.sin(a) * s + bounce.z * 0.45, life: rand(0.18, 0.34), s0: 0.14, s1: rand(0.34, 0.52), color: dust, add: 0, alpha: 0.78, cell: CELL_SMOKE, drag: 4.2, gravity: 1.2 });
      }
      this.decal(p, n, rand(0.42, 0.62) * (k > 1 ? 1.15 : 1));
      if (this.detail > 0.35) this.burst(p, Math.max(6, Math.round(8 * q)), [0xc4a46e, 0x7a5e38, 0x8a7048], 2.6 * k, bounce);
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
    const chips = Math.round((metal ? 28 : 9) * q);
    for (let i = 0; i < chips; i++) {
      this.particle({
        x: p.x, y: p.y, z: p.z,
        vx: bounce.x * rand(metal ? 4.2 : 1.8, metal ? 11 : 9) + rand(-1.6, 1.6),
        vy: Math.min(2.4, bounce.y * rand(metal ? 1.4 : 1.1, metal ? 3.2 : 3.4) + rand(0.2, 1.1)),
        vz: bounce.z * rand(metal ? 4.2 : 1.8, metal ? 11 : 9) + rand(-1.6, 1.6),
        life: rand(0.32, metal ? 0.95 : 0.34),
        s0: metal ? 0.07 : 0.045,
        s1: 0.03,
        color: metal ? C(0xffe2a8, 1.15) : FIRE[i % 3]!,
        add: 1,
        cell: CELL_SPARK,
        gravity: 12.5,
        drag: 1.1,
      });
    }
    if (!metal) {
      const dust = surface === "concrete" || surface === "stone" ? C(0xb7b2a8, this.ambient * 0.92) : DUST.clone().multiplyScalar(this.ambient * 0.85);
      for (let i = 0; i < Math.round(12 * q); i++) {
        const a = rand(0, 6.28);
        const s = rand(1.2, 3.2);
        this.particle({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * s + bounce.x * rand(0.4, 1.4), vy: rand(0.25, 1.15) + Math.max(0, bounce.y) * 0.4, vz: Math.sin(a) * s + bounce.z * rand(0.4, 1.4), life: rand(0.2, 0.38), s0: 0.1, s1: rand(0.26, 0.42), color: dust, add: 0, alpha: 0.7, cell: CELL_SMOKE, drag: 3.6, gravity: 1.8 });
      }
      this.decal(p, n, rand(0.28, 0.42) * (k > 1 ? 1.1 : 1), 0xf2ebe0);
      if (this.detail > 0.35) this.burst(p, Math.max(6, Math.round(8 * q)), surface === "stone" ? [0x8a8680, 0x5c5852] : [0xd2ccc2, 0x8a847c], 3.6 * k, bounce);
    } else {
      const dust = C(0xb0a89c, this.ambient * 0.9);
      for (let i = 0; i < Math.round(8 * q); i++) {
        const a = rand(0, 6.28);
        const s = rand(1.1, 2.8);
        this.particle({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * s + bounce.x * 0.8, vy: rand(0.2, 1.05), vz: Math.sin(a) * s + bounce.z * 0.8, life: rand(0.18, 0.34), s0: 0.08, s1: rand(0.2, 0.34), color: dust, add: 0, alpha: 0.62, cell: CELL_SMOKE, drag: 3.8, gravity: 1.6 });
      }
      for (let i = 0; i < Math.round(18 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: bounce.x * rand(4.2, 10.5) + rand(-2.1, 2.1), vy: bounce.y * rand(2.2, 6.4) + rand(0.4, 1.8), vz: bounce.z * rand(4.2, 10.5) + rand(-2.1, 2.1), life: rand(0.22, 0.48), s0: 0.12, s1: 0.03, color: C(0xffe6b8, 1.18), add: 1, cell: CELL_SPARK, gravity: 9, drag: 0.65 });
      this.decal(p, n, rand(0.22, 0.34));
      if (this.detail > 0.35) this.wreckage.fling(p, bounce, Math.max(4, Math.round(5 * q)), [0x6a7278, 0x3a4044, 0x8a7a62, 0x4a4034], 3.8 * k, false, "machine");
    }
  }

  private reflect(n: THREE.Vector3Like, incoming?: THREE.Vector3Like): { x: number; y: number; z: number } {
    const nx = n.x, ny = n.y, nz = n.z;
    const ix = incoming?.x ?? -nx, iy = incoming?.y ?? -ny, iz = incoming?.z ?? -nz;
    const nd = ix * nx + iy * ny + iz * nz;
    let x = ix - 2 * nd * nx, y = iy - 2 * nd * ny, z = iz - 2 * nd * nz;
    const len = Math.hypot(x, y, z) || 1;
    x /= len;
    y /= len;
    z /= len;
    return { x, y, z };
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
    const wreck = kind === "wreck";
    this.flash(p, 0xff9a50, (wreck ? 22 : 380) * Math.min(2, r / 4), wreck ? 0.08 : 0.22, r * (wreck ? 3 : 7));
    this.particle({ ...at, life: 0.1, s0: r * (wreck ? 0.18 : 0.8), s1: r * (wreck ? 0.32 : 1.5), color: FIRE[0]!, add: 1, cell: CELL_GLOW });
    this.particle({ ...at, life: wreck ? 0.18 : 0.32, s0: r * (wreck ? 0.22 : 0.4), s1: r * (wreck ? 0.7 : 2.5), color: C(0xffc890, 1.4), add: 1, alpha: 0.4, cell: CELL_RING });
    for (let i = 0; i < (wreck ? 8 : 14); i++) {
      const s = rand(0.5, 1.5) * r * (wreck ? 0.55 : 1);
      const a = rand(0, 6.28);
      this.particle({ ...at, vx: Math.cos(a) * s, vy: rand(0.15, wreck ? 0.7 : 1.6) * r * 0.8, vz: Math.sin(a) * s, life: rand(0.18, wreck ? 0.34 : 0.6), s0: r * (wreck ? 0.1 : 0.25), s1: r * rand(wreck ? 0.18 : 0.5, wreck ? 0.32 : 0.9), color: FIRE[i % 3]!, add: 0.85, alpha: 0.85, cell: CELL_SMOKE, drag: 4 });
    }
    for (let i = 0; i < (wreck ? 6 : 10); i++) {
      const a = rand(0, 6.28);
      const s = rand(0.4, 1.4) * r * (wreck ? 0.5 : 1);
      this.particle({ ...at, vx: Math.cos(a) * s, vy: rand(0.12, wreck ? 0.45 : 1.1), vz: Math.sin(a) * s, life: rand(0.22, wreck ? 0.4 : 0.85), s0: r * (wreck ? 0.08 : 0.18), s1: r * rand(wreck ? 0.14 : 0.32, wreck ? 0.24 : 0.55), color: SMOKE.clone().multiplyScalar(0.4 + this.ambient * rand(0.7, 1.4)), add: 0, alpha: 0.42, cell: CELL_SMOKE, drag: 2.8, gravity: 0.4 });
    }
    for (let i = 0; i < (wreck ? 14 : 26); i++) {
      const a = rand(0, 6.28);
      const s = rand(4, wreck ? 10 : 16);
      this.particle({ ...at, vx: Math.cos(a) * s, vy: rand(1, wreck ? 7 : 13), vz: Math.sin(a) * s, life: rand(0.28, wreck ? 0.7 : 1.3), s0: 0.07, s1: 0.02, color: FIRE[i % 3]!, add: 1, cell: CELL_SPARK, gravity: 14, drag: 0.6 });
    }
  }

  burst(p: THREE.Vector3Like, n: number, colors: readonly number[], power: number, dir?: { x: number; y: number; z: number }): void {
    for (let i = 0; i < n; i++) {
      const dist = Math.hypot(p.x - this.cam.x, p.y - this.cam.y, p.z - this.cam.z);
      const cap = chunkScreenLimit(dist) * 0.55;
      const s = Math.min(cap, dir ? (power > 6 ? rand(0.1, 0.2) : rand(0.05, 0.12)) : rand(0.06, 0.14));
      const dx = dir ? dir.x * rand(0.55, 1.15) + rand(-0.45, 0.45) : rand(-1, 1);
      const dy = dir ? dir.y * rand(0.35, 0.9) + rand(0.25, 0.9) : rand(0.3, 1.2);
      const dz = dir ? dir.z * rand(0.55, 1.15) + rand(-0.45, 0.45) : rand(-1, 1);
      const vel = clampTowardCamera(dx * power, dy * power, dz * power, p.x, p.y, p.z, this.cam.x, this.cam.y, this.cam.z);
      this.shards[this.shardHead] = {
        p: new THREE.Vector3(p.x + rand(-0.12, 0.12), p.y + rand(-0.08, 0.16), p.z + rand(-0.12, 0.12)),
        v: new THREE.Vector3(vel.x, vel.y, vel.z),
        q: new THREE.Quaternion().random(),
        w: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)),
        s: new THREE.Vector3(s * rand(0.8, 1.3), s * rand(0.18, 0.4), s * rand(0.7, 1.15)),
        life: rand(0.55, 1.15),
      };
      this.debris.setMatrixAt(this.shardHead, this.m.makeScale(0, 0, 0));
      this.debris.setColorAt(this.shardHead, new THREE.Color(colors[i % colors.length]!));
      this.shardHead = (this.shardHead + 1) % DEBRIS;
    }
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
    this.debris.instanceMatrix.needsUpdate = true;
  }

  /** A mark on the fixed surface at `p`. Marks with nothing solid behind them, such as hits on machines, are dropped. */
  decal(p: THREE.Vector3Like, n: THREE.Vector3Like, size: number, tint = 0xffffff, sizeCap = DECAL_CAP): void {
    const hit = this.surfaces && surfaceBehind(this.surfaces, p, n);
    if (!hit) return;
    this.placeDecal(hit, { x: hit.nx, y: hit.ny, z: hit.nz }, size, tint, sizeCap);
  }

  /** Throws a stain from `from` along `dir` onto whatever fixed surface it meets within `reach`. */
  private stain(from: THREE.Vector3Like, dir: THREE.Vector3Like, reach: number, size: number, tint: number, sizeCap = DECAL_CAP): void {
    const hit = this.surfaces && findSurface(this.surfaces, from, dir, reach);
    if (!hit || !this.surfaces) return;
    const dist = Math.hypot(hit.x - this.cam.x, hit.y - this.cam.y, hit.z - this.cam.z);
    const fitted = fitStain(this.surfaces, hit, capDecalSize(size, dist, sizeCap));
    if (fitted > 0) this.placeDecal(hit, { x: hit.nx, y: hit.ny, z: hit.nz }, fitted, tint, sizeCap);
  }

  private placeDecal(p: THREE.Vector3Like, n: THREE.Vector3Like, size: number, tint: number, sizeCap: number): void {
    const cap = decalBudget(this.detail);
    if (cap !== this.decalCapUsed) {
      for (let i = cap; i < DECALS; i++) this.decals.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.decalCapUsed = cap;
      this.decalHead %= cap;
    }
    const dist = Math.hypot(p.x - this.cam.x, p.y - this.cam.y, p.z - this.cam.z);
    const capped = capDecalSize(size, dist, sizeCap);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n.x, n.y, n.z).normalize());
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rand(0, 6.28)));
    this.m.compose(new THREE.Vector3(p.x + n.x * 0.045, p.y + n.y * 0.045, p.z + n.z * 0.045), q, new THREE.Vector3(capped, capped, capped));
    this.decals.setMatrixAt(this.decalHead, this.m);
    this.decals.setColorAt(this.decalHead, new THREE.Color(tint));
    this.decalHead = (this.decalHead + 1) % cap;
    this.decals.instanceMatrix.needsUpdate = true;
    if (this.decals.instanceColor) this.decals.instanceColor.needsUpdate = true;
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

  /** Sparks, oil, arcs, smoke and torn plate. Gore off keeps sparks and dust. */
  breakMachine(p: THREE.Vector3Like, dir: THREE.Vector3Like, heavy = true): void {
    const q = Math.max(0.35, this.detail);
    const n = Math.round((heavy ? 22 : 10) * q);
    for (let i = 0; i < n; i++) {
      this.particle({ x: p.x, y: p.y, z: p.z, vx: dir.x * rand(2, 7) + rand(-3.4, 3.4), vy: rand(0.6, 2.6), vz: dir.z * rand(2, 7) + rand(-3.4, 3.4), life: rand(0.16, 0.4), s0: 0.08, s1: 0.025, color: C(0xffe2a8, 1.2), add: 1, cell: CELL_SPARK, gravity: 11, drag: 0.8 });
    }
    for (let i = 0; i < Math.round(8 * q); i++) {
      const a = rand(0, 6.28);
      this.particle({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * rand(1.1, 2.8), vy: rand(0.18, 0.7), vz: Math.sin(a) * rand(1.1, 2.8), life: rand(0.2, 0.36), s0: 0.1, s1: rand(0.2, 0.32), color: C(0x8a847c, this.ambient), add: 0, alpha: 0.5, cell: CELL_SMOKE, drag: 3.2 });
    }
    if (!this.gore) return;
    for (let i = 0; i < Math.round(10 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: dir.x * rand(1, 4) + rand(-1.5, 1.5), vy: rand(0.4, 3.2), vz: dir.z * rand(1, 4) + rand(-1.5, 1.5), life: rand(0.28, 0.7), s0: 0.05, s1: 0.02, color: C(0x2a2418, 0.9), add: 0, alpha: 0.85, cell: CELL_SPARK, gravity: 14, drag: 0.6 });
    for (let i = 0; i < Math.round(6 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: rand(-2, 2), vy: rand(0.2, 1.6), vz: rand(-2, 2), life: rand(0.12, 0.28), s0: 0.08, s1: 0.02, color: C(0x9fe8ff, 4), add: 1, cell: CELL_SPARK, drag: 3 });
    for (let i = 0; i < Math.round(4 * q); i++) this.particle({ x: p.x, y: p.y + 0.12, z: p.z, vx: rand(-0.8, 0.8), vy: rand(0.3, 0.9), vz: rand(-0.8, 0.8), life: rand(0.35, 0.6), s0: 0.16, s1: 0.38, color: C(0x3a342c, this.ambient), add: 0, alpha: 0.48, cell: CELL_SMOKE, drag: 2.8 });
    if (heavy) {
      this.particle({ x: p.x, y: p.y, z: p.z, life: 0.28, s0: 0.18, s1: 0.48, color: FIRE[1]!, add: 1, alpha: 0.55, cell: CELL_GLOW });
      this.flash(p, 0xffb060, 4, 0.06, 6);
    }
    this.wreckage.fling(p, dir, heavy ? 18 : 8, [0x6a5a42, 0x3a4044, 0x8a7a62, 0x4a4034, 0x5a6468], heavy ? 4.2 : 3.2, false, "machine");
    this.stain(p, DOWN, STAIN_DROP, heavy ? 1.3 : 0.7, 0x3a342c);
  }

  /** Directional blood, mist and meat. Gore off keeps a dust puff. */
  breakOrganic(p: THREE.Vector3Like, dir: THREE.Vector3Like, heavy = true): void {
    const q = Math.max(0.35, this.detail);
    if (!this.gore) {
      for (let i = 0; i < Math.round(8 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: dir.x * rand(1, 3) + rand(-1, 1), vy: rand(0.4, 2), vz: dir.z * rand(1, 3) + rand(-1, 1), life: rand(0.3, 0.7), s0: 0.12, s1: 0.4, color: DUST.clone().multiplyScalar(this.ambient), add: 0, alpha: 0.45, cell: CELL_SMOKE, drag: 2 });
      return;
    }
    for (const e of bloodSpray(p, dir, heavy, this.detail)) this.particle(e);
    if (heavy) this.wreckage.fling(p, dir, 16, [0x8a1814, 0xa8241c, 0x5a1410, 0xc03028], 3.6, true, "organic");
    const stains = this.wreckage.budget().stains;
    for (let i = 0; i < Math.min(stains, heavy ? 8 : 2); i++) {
      const a = rand(0, 6.28);
      const r = rand(0.15, heavy ? 2.1 : 0.7);
      const off = { x: Math.cos(a), y: 0, z: Math.sin(a) };
      // A wall in the way keeps the drop on this side of it.
      const wall = this.surfaces?.raycast(p.x, p.y, p.z, off.x, 0, off.z, r);
      const d = wall ? Math.max(0, wall.t - 0.1) : r;
      this.stain({ x: p.x + off.x * d, y: p.y, z: p.z + off.z * d }, DOWN, STAIN_DROP, heavy ? rand(0.7, 1.7) : rand(0.45, 0.7), 0x7a1410, 1.9);
    }
    this.stain(p, DOWN, STAIN_DROP, heavy ? rand(3.4, 4.0) : rand(0.45, 0.7), 0x6a0c0c, 3.4);
    if (heavy) this.stain({ x: p.x + rand(-0.25, 0.25), y: p.y, z: p.z + rand(-0.25, 0.25) }, DOWN, STAIN_DROP, rand(1.6, 2.1), 0x4a0808, 2.4);
    // Spatter carries on through the wound to a wall close behind it.
    this.stain(p, dir, STAIN_REACH, rand(0.4, 0.75), 0x5a1010);
  }

  wound(p: THREE.Vector3Like, dir: THREE.Vector3Like): void {
    this.breakOrganic(p, dir, false);
  }

  shatter(p: THREE.Vector3Like, dir: THREE.Vector3Like, kind: "wood" | "glass" | "metal"): void {
    const colors = kind === "wood" ? [0x8a6238, 0x5a3c22, 0xc4a06a] : kind === "glass" ? [0xd8eef2, 0x9ec4cc, 0xf4fbff] : [0x8a9094, 0x3a4044, 0xc8b89a];
    if (this.gore) this.wreckage.fling(p, dir, kind === "glass" ? 14 : 12, colors, 5.2, false, "prop");
    const q = Math.max(0.35, this.detail);
    for (let i = 0; i < Math.round(12 * q); i++) this.particle({ x: p.x, y: p.y, z: p.z, vx: dir.x * rand(1, 5) + rand(-2.5, 2.5), vy: rand(1, 5), vz: dir.z * rand(1, 5) + rand(-2.5, 2.5), life: rand(0.25, 0.6), s0: 0.06, s1: 0.02, color: C(colors[i % colors.length]!, this.ambient), add: 0, alpha: 0.85, cell: CELL_SPARK, gravity: 12, drag: 0.8 });
    // Start just outside the surface that was hit, so the ray begins in open air.
    this.stain({ x: p.x - dir.x * 0.1, y: p.y - dir.y * 0.1 + 0.05, z: p.z - dir.z * 0.1 }, DOWN, STAIN_DROP, 0.7, kind === "wood" ? 0x5a3c22 : 0x8a8680);
  }

  sever(p: THREE.Vector3Like, dir: THREE.Vector3Like, metal: boolean): void {
    if (!this.gore) {
      this.breakMachine(p, dir, false);
      return;
    }
    if (metal) this.wreckage.fling(p, dir, 4, [0x6a7278, 0x2a3034, 0x8a7a62], 4.4, false, "machine");
    else this.wreckage.fling(p, dir, 4, [0x6a1814, 0xd8c8b0, 0x4a2018], 4.6, true, "organic");
  }

  // ---- Frame -------------------------------------------------------------

  update(dt: number, cam: THREE.Vector3, col: CollisionWorld): void {
    this.cam.copy(cam);
    this.surfaces = col;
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
      s.v.y -= 26 * dt;
      const clamped = clampTowardCamera(s.v.x, 0, s.v.z, s.p.x, 0, s.p.z, this.cam.x, 0, this.cam.z);
      s.v.set(clamped.x, s.v.y, clamped.z);
      s.p.addScaledVector(s.v, dt);
      const g = col.groundAt(s.p.x, s.p.z, s.p.y + 0.4) + 0.06;
      if (s.p.y < g) {
        s.p.y = g;
        s.v.set(s.v.x * 0.4, Math.abs(s.v.y) > 1.5 ? -s.v.y * 0.18 : 0, s.v.z * 0.4);
        s.w.multiplyScalar(0.4);
        if (s.v.lengthSq() < 0.2) s.life = Math.min(s.life, 0.28);
      } else if (s.life < 0.7 && s.v.lengthSq() < 0.4) {
        s.life = Math.min(s.life, 0.16);
      }
      s.q.premultiply(new THREE.Quaternion(s.w.x * dt * 0.5, s.w.y * dt * 0.5, s.w.z * dt * 0.5, 1)).normalize();
      const k = Math.min(1, s.life);
      this.debris.setMatrixAt(i, this.m.compose(s.p, s.q, s.s.clone().multiplyScalar(k)));
    }
    if (moved) this.debris.instanceMatrix.needsUpdate = true;
    this.wreckage.detail = this.detail;
    this.wreckage.gore = this.gore;
    this.wreckage.update(dt, col);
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
    for (const f of this.viewFlashes) {
      const fade = f.t < f.life ? 1 - f.t / f.life : 0;
      (f.cone.material as THREE.MeshBasicMaterial).opacity = 0.55 * this.brightFlash * fade;
      (f.core.material as THREE.MeshBasicMaterial).opacity = 0.78 * this.brightFlash * fade;
      (f.streak.material as THREE.MeshBasicMaterial).opacity = 0.82 * this.brightFlash * fade;
      (f.side.material as THREE.MeshBasicMaterial).opacity = 0.7 * this.brightFlash * fade;
      for (const petal of f.petals) (petal.material as THREE.MeshBasicMaterial).opacity = 0.88 * this.brightFlash * fade;
      f.t += dt;
      if (f.t >= f.life) f.group.visible = false;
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
    this.viewConeGeo.dispose();
    this.viewSpikeGeo.dispose();
    this.viewCoreGeo.dispose();
    this.viewPetalGeo.dispose();
    this.petalMap.dispose();
    for (const f of this.viewFlashes) {
      (f.cone.material as THREE.Material).dispose();
      (f.core.material as THREE.Material).dispose();
      (f.streak.material as THREE.Material).dispose();
      (f.side.material as THREE.Material).dispose();
      for (const petal of f.petals) (petal.material as THREE.Material).dispose();
    }
    this.wreckage.dispose();
  }
}
