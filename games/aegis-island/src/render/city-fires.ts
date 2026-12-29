import * as THREE from "three";
import type { CityFire, World } from "../world/types.ts";
import { shared } from "./materials.ts";
import type { Quality } from "./stage.ts";

interface FireLightSlot {
  light: THREE.PointLight;
  fireIndex: number;
}

interface FireInstance {
  fire: CityFire;
  flameMat: THREE.ShaderMaterial;
  smokeMeshes: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }[];
  emberGeo: THREE.BufferGeometry;
  emberPos: Float32Array;
  emberPhase: Float32Array;
  shimmerMesh: THREE.Mesh;
}

const FLAME_VERT = /* glsl */ `
uniform float uTime;
uniform vec2 uWind;
uniform float uSeed;
varying vec2 vUv;
varying float vHeight;
void main() {
  vUv = uv;
  vec3 p = position;
  float h = clamp(uv.y, 0.0, 1.0);
  vHeight = h;
  float w = sin(uTime * 6.8 + uSeed + h * 4.5) * 0.16 * h * h;
  p.x += (uWind.x * 0.28 + w) * h;
  p.z += (uWind.y * 0.22 + cos(uTime * 5.9 + uSeed * 1.7 + h * 3.8) * 0.14) * h * h;
  // Soft taper toward flickering tip
  float taper = mix(1.0, 0.36, pow(h, 1.4));
  p.x *= taper;
  p.z *= taper;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FLAME_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uIntensity;
varying vec2 vUv;
varying float vHeight;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.05;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vUv;
  float dx = (uv.x - 0.5) * 2.0;
  float dy = uv.y;
  float n1 = fbm(vec2(dx * 2.1 + uSeed, dy * 3.4 - uTime * 3.2));
  float n2 = fbm(vec2(dx * 4.2 - uSeed * 0.7, dy * 5.8 - uTime * 4.9));
  float n = n1 * 0.65 + n2 * 0.35;
  float shape = (1.0 - abs(dx) * (1.1 + dy * 0.9)) * (1.0 - smoothstep(0.2, 1.0, dy));
  float body = smoothstep(0.16, 0.68, shape + (n - 0.45) * 0.62);
  if (body < 0.02) discard;

  vec3 hot = vec3(2.2, 1.65, 0.72);
  vec3 mid = vec3(1.85, 0.62, 0.1);
  vec3 tip = vec3(0.95, 0.14, 0.02);
  float core = smoothstep(0.14, 0.82, body * (1.0 - dy * 0.88));
  vec3 col = mix(tip, mid, smoothstep(0.1, 0.6, body));
  col = mix(col, hot, core);
  gl_FragColor = vec4(col * uIntensity, body * 0.9);
}`;

const LIGHT_BUDGET: Record<Quality, { total: number; shadows: number }> = {
  mobile: { total: 2, shadows: 0 },
  low: { total: 2, shadows: 0 },
  medium: { total: 4, shadows: 0 },
  high: { total: 6, shadows: 0 },
  ultra: { total: 8, shadows: 1 },
};

/**
 * Volumetric-looking city fires: shader-noise wind-bent flames, glowing rising embers,
 * heat shimmer halos, fire-lit smoke columns, and budgeted flickering PointLights.
 */
export class CityFires {
  readonly group = new THREE.Group();
  readonly activeCount: number;
  readonly lightBudget: { total: number; shadows: number };
  private readonly instances: FireInstance[] = [];
  private readonly lightSlots: FireLightSlot[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  private readonly cullDistSq: number;

  constructor(world: World, quality: Quality) {
    const allFires = world.cityData?.fires ?? [];
    const isMobile = quality === "mobile";
    const fires = isMobile ? allFires.slice(0, 8) : allFires;
    this.activeCount = fires.length;
    this.lightBudget = LIGHT_BUDGET[quality];
    this.cullDistSq = isMobile ? 160 * 160 : 340 * 340;
    if (!fires.length) return;

    const smokeGeo = this.track(new THREE.SphereGeometry(0.55, 7, 5));
    const shimmerGeo = this.track(new THREE.PlaneGeometry(1.6, 1.8));
    const emberMat = this.track(
      new THREE.PointsMaterial({
        color: 0xffb852,
        size: 0.12,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    for (let i = 0; i < fires.length; i++) {
      const f = fires[i]!;
      const root = new THREE.Group();
      root.position.set(f.x, f.y, f.z);

      const h = f.kind === "wreck" ? 2.5 : f.kind === "brazier" ? 1.85 : f.kind === "barrel" ? 1.45 : 1.15;
      const w = f.radius * (f.kind === "wreck" ? 1.7 : 1.55);
      const flameGeo = this.track(new THREE.PlaneGeometry(w, h, 4, 8));
      flameGeo.translate(0, h * 0.44, 0);

      const flameMat = this.track(
        new THREE.ShaderMaterial({
          uniforms: {
            uTime: shared.uTime,
            uWind: shared.uWind,
            uSeed: { value: i * 11.7 + 1.3 },
            uIntensity: { value: f.intensity * 1.15 },
          },
          vertexShader: FLAME_VERT,
          fragmentShader: FLAME_FRAG,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );

      // Crossed 3-plane volumetric shell so flames read thick from every azimuth & elevation
      for (let p = 0; p < 3; p++) {
        const m = new THREE.Mesh(flameGeo, flameMat);
        m.rotation.y = (p * Math.PI) / 3 + i * 0.25;
        root.add(m);
      }

      // Heat shimmer halo right above flame crest
      const shimMat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffb878,
          transparent: true,
          opacity: 0.032,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const shimmerMesh = new THREE.Mesh(shimmerGeo, shimMat);
      shimmerMesh.position.y = h * 0.85;
      shimmerMesh.scale.setScalar(f.radius * 1.25);
      root.add(shimmerMesh);

      // Fire-lit rising smoke column (warm orange underside fading into dark cool smoke aloft)
      const smokeMeshes: FireInstance["smokeMeshes"] = [];
      const smokeCount = isMobile ? 1 : f.kind === "wreck" ? 5 : 3;
      for (let s = 0; s < smokeCount; s++) {
        const smMat = this.track(
          new THREE.MeshBasicMaterial({
            color: 0x3b3532,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
          }),
        );
        const sm = new THREE.Mesh(smokeGeo, smMat);
        sm.position.y = h * 0.7;
        root.add(sm);
        smokeMeshes.push({ mesh: sm, mat: smMat, phase: s / smokeCount + i * 0.19 });
      }

      // Rising glowing ember points
      const eCount = isMobile ? 5 : f.kind === "wreck" ? 18 : 12;
      const emberPos = new Float32Array(eCount * 3);
      const emberPhase = new Float32Array(eCount);
      for (let e = 0; e < eCount; e++) {
        emberPhase[e] = e / eCount + ((i * 37 + e * 13) % 100) / 100;
      }
      const emberGeo = this.track(new THREE.BufferGeometry());
      emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
      const embers = new THREE.Points(emberGeo, emberMat);
      root.add(embers);

      this.group.add(root);
      this.instances.push({ fire: f, flameMat, smokeMeshes, emberGeo, emberPos, emberPhase, shimmerMesh });
    }

    // Create budgeted pool of dynamic flickering PointLights; shadow-casting only on closest fire at Ultra.
    for (let i = 0; i < this.lightBudget.total; i++) {
      const light = new THREE.PointLight(0xff7c2c, 0, 16, 1.8);
      if (i < this.lightBudget.shadows) {
        light.castShadow = true;
        light.shadow.mapSize.set(256, 256);
        light.shadow.camera.near = 0.5;
        light.shadow.camera.far = 14;
        light.shadow.bias = -0.004;
      }
      this.group.add(light);
      this.lightSlots.push({ light, fireIndex: -1 });
    }
  }

  private track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  update(_dt: number, cam: THREE.Vector3, night: number): void {
    if (!this.instances.length) return;
    const t = shared.uTime.value;
    const wx = shared.uWind.value.x;
    const wz = shared.uWind.value.y;

    // Sort fires by distance to camera to bind budgeted PointLights to the closest ones.
    const ranked = this.instances
      .map((inst, idx) => ({ idx, d2: (inst.fire.x - cam.x) ** 2 + (inst.fire.z - cam.z) ** 2 }))
      .sort((a, b) => a.d2 - b.d2);

    for (let s = 0; s < this.lightSlots.length; s++) {
      const slot = this.lightSlots[s]!;
      const pick = ranked[s];
      if (!pick || pick.d2 > 140 * 140) {
        slot.light.intensity = 0;
        slot.fireIndex = -1;
        continue;
      }
      const f = this.instances[pick.idx]!.fire;
      slot.fireIndex = pick.idx;
      const flicker = 0.86 + 0.12 * Math.sin(t * 11.3 + pick.idx * 2.1) + 0.06 * Math.sin(t * 23.7 + pick.idx * 4.7);
      const duskBoost = 0.65 + night * 1.15;
      slot.light.position.set(f.x, f.y + (f.kind === "wreck" ? 1.8 : 1.05), f.z);
      slot.light.intensity = f.intensity * 9.5 * flicker * duskBoost;
      slot.light.distance = 11 + f.radius * 7;
    }

    const warmSmoke = new THREE.Color(0xd96e28);
    const coolSmoke = new THREE.Color(0x2d3238);

    for (let i = 0; i < this.instances.length; i++) {
      const inst = this.instances[i]!;
      const f = inst.fire;
      const d2 = (f.x - cam.x) ** 2 + (f.z - cam.z) ** 2;
      if (d2 > this.cullDistSq) continue;

      inst.flameMat.uniforms.uIntensity!.value = f.intensity * (1.05 + night * 0.55);
      // Billboard shimmer slightly toward camera
      inst.shimmerMesh.lookAt(cam.x, inst.shimmerMesh.getWorldPosition(new THREE.Vector3()).y, cam.z);
      inst.shimmerMesh.scale.setScalar(f.radius * (1.15 + 0.18 * Math.sin(t * 14.0 + i)));

      // Fire-lit smoke rising from warm orange near flames to dark plume aloft
      for (const sm of inst.smokeMeshes) {
        const p = (t * 0.28 + sm.phase) % 1;
        sm.mesh.position.set(
          Math.sin(t * 0.9 + sm.phase * 9) * 0.35 * p + wx * p * 1.6,
          0.9 + p * f.smokeHeight,
          Math.cos(t * 0.7 + sm.phase * 7) * 0.3 * p + wz * p * 1.4,
        );
        const sc = f.radius * (0.75 + p * 2.8);
        sm.mesh.scale.setScalar(sc);
        sm.mat.color.copy(warmSmoke).lerp(coolSmoke, Math.min(1, p * 2.6));
        sm.mat.opacity = Math.sin(p * Math.PI) * (f.kind === "wreck" ? 0.34 : 0.22);
      }

      // Rising swirling ember sparks
      const eCount = inst.emberPhase.length;
      for (let e = 0; e < eCount; e++) {
        const p = (t * 0.52 + inst.emberPhase[e]!) % 1;
        const ang = p * 5.2 + e * 2.1 + i;
        const rad = f.radius * (0.18 + p * 0.85);
        inst.emberPos[e * 3] = Math.cos(ang) * rad + wx * p * 0.8;
        inst.emberPos[e * 3 + 1] = 0.25 + p * (f.kind === "wreck" ? 5.6 : 3.8);
        inst.emberPos[e * 3 + 2] = Math.sin(ang) * rad + wz * p * 0.8;
      }
      inst.emberGeo.attributes.position!.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
