import * as THREE from "three";
import { SeededRng } from "@demos/core";
import { terrainHeight } from "../world/sample.ts";
import { LAVA_LEVEL, SEA_LEVEL, type World } from "../world/types.ts";
import { shared, type MaterialLibrary } from "./materials.ts";

const SHAFT_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aMode;
varying vec2 vUv;
varying vec3 vWPos;
varying vec3 vWNorm;
varying vec3 vColor;
varying float vMode;
void main() {
  vUv = uv;
  vColor = aColor;
  vMode = aMode;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWPos = wp.xyz;
  vWNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SHAFT_FRAG = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform float uCloud;
uniform vec3 uSunColor;
uniform sampler2D tNoise;
varying vec2 vUv;
varying vec3 vWPos;
varying vec3 vWNorm;
varying vec3 vColor;
varying float vMode;
void main() {
  vec3 viewDir = normalize(cameraPosition - vWPos);
  float dist = length(cameraPosition - vWPos);
  // Soft cylindrical Fresnel fade so shafts have zero hard polygon edges.
  float edge = pow(abs(dot(normalize(vWNorm), viewDir)), 1.9);
  float vert = smoothstep(0.0, 0.24, vUv.y) * (1.0 - smoothstep(0.12, 1.0, vUv.y));
  float n1 = texture2D(tNoise, vec2(vUv.x * 2.5 + uTime * 0.015, vUv.y * 0.8 - uTime * (vMode > 0.5 ? 0.06 : 0.025))).r;
  float n2 = texture2D(tNoise, vec2(vUv.x * 5.0 - uTime * 0.02, vUv.y * 1.4 + uTime * 0.02)).g;
  float dust = 0.55 + 0.65 * (n1 * 0.65 + n2 * 0.35);
  float distFade = smoothstep(4.5, 16.0, dist) * (1.0 - smoothstep(140.0, 380.0, dist));
  // Mode 0 = sun shafts (fade at night/overcast), Mode 1 = volcanic thermal glow (vivid at night too).
  float sunVis = (1.0 - uNight * 0.86) * (1.0 - uCloud * 0.62);
  float strength = mix(0.135 * sunVis, 0.088 * (0.72 + 0.65 * uNight), vMode);
  vec3 tint = mix(vColor * (uSunColor * 0.75 + 0.35), vColor, vMode);
  float alpha = edge * vert * dust * distFade * strength;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(tint * alpha, alpha);
}`;

const MIST_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aDensity;
varying vec2 vUv;
varying vec3 vWPos;
varying vec3 vColor;
varying float vDensity;
void main() {
  vUv = uv;
  vColor = aColor;
  vDensity = aDensity;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const MIST_FRAG = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform vec2 uWind;
uniform sampler2D tNoise;
varying vec2 vUv;
varying vec3 vWPos;
varying vec3 vColor;
varying float vDensity;
void main() {
  vec2 c = vUv - 0.5;
  float radial = 1.0 - smoothstep(0.08, 0.5, length(c));
  vec2 drift = uWind * uTime * 0.006;
  float n1 = texture2D(tNoise, vUv * 1.4 + drift + vWPos.xz * 0.003).r;
  float n2 = texture2D(tNoise, vUv * 2.8 - drift * 1.3 + vWPos.zx * 0.005).g;
  float wisp = smoothstep(0.28, 0.84, n1 * 0.62 + n2 * 0.48);
  float dist = length(cameraPosition - vWPos);
  float viewFade = smoothstep(5.0, 18.0, dist) * (1.0 - smoothstep(110.0, 320.0, dist));
  float angleFade = smoothstep(0.03, 0.28, abs(normalize(cameraPosition - vWPos).y) + 0.14);
  float alpha = radial * wisp * viewFade * angleFade * vDensity * mix(1.0, 0.55, uNight);
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(vColor, alpha);
}`;

interface ShaftItem {
  x: number;
  y: number;
  z: number;
  rTop: number;
  rBot: number;
  h: number;
  tiltX: number;
  tiltZ: number;
  color: [number, number, number];
  mode: number;
}

interface MistItem {
  x: number;
  y: number;
  z: number;
  rx: number;
  rz: number;
  rotY: number;
  color: [number, number, number];
  density: number;
}

/**
 * Volumetric sun/thermal light shafts and low-lying drifting biome mist planes.
 * Batched into two instanced draw calls so atmospheric depth stays nearly free.
 */
export class Atmosphere {
  readonly group = new THREE.Group();
  private readonly shafts: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.ShaderMaterial> | null;
  private readonly mist: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null;
  private readonly uCloud = { value: 0.3 };

  constructor(world: World, lib: MaterialLibrary, enabled: boolean) {
    if (!enabled) {
      this.shafts = null;
      this.mist = null;
      return;
    }
    const rng = new SeededRng(world.seed ^ 0x41746d);
    const shaftList: ShaftItem[] = [];
    const mistList: MistItem[] = [];

    // 1. Rainforest canopy light shafts & humid emerald ground mist.
    const f = world.forest;
    for (let i = 0; i < 42; i++) {
      const a = rng.next() * Math.PI * 2;
      const r = Math.sqrt(rng.next()) * f.radius * 0.88;
      const x = f.x + Math.cos(a) * r;
      const z = f.z + Math.sin(a) * r;
      const y = terrainHeight(world.height, x, z);
      if (y < SEA_LEVEL + 2) continue;
      const h = rng.range(24, 42);
      shaftList.push({
        x, y: y + h * 0.44, z,
        rTop: rng.range(1.6, 3.2),
        rBot: rng.range(4.2, 7.6),
        h,
        tiltX: rng.range(0.18, 0.32),
        tiltZ: rng.range(-0.18, 0.14),
        color: [0.95, 1.0, 0.82],
        mode: 0,
      });
    }
    for (let i = 0; i < 56; i++) {
      const a = rng.next() * Math.PI * 2;
      const r = Math.sqrt(rng.next()) * f.radius * 0.96;
      const x = f.x + Math.cos(a) * r;
      const z = f.z + Math.sin(a) * r;
      const y = terrainHeight(world.height, x, z);
      if (y < SEA_LEVEL + 1.5) continue;
      mistList.push({
        x, y: y + rng.range(1.1, 3.2), z,
        rx: rng.range(24, 52),
        rz: rng.range(24, 52),
        rotY: rng.next() * Math.PI * 2,
        color: [0.58, 0.72, 0.64],
        density: rng.range(0.11, 0.2),
      });
    }

    // 2. Citadel skyline diagonal sun shafts catching high-rises.
    const c = world.city;
    for (let i = 0; i < 18; i++) {
      const a = rng.next() * Math.PI * 2;
      const r = rng.range(18, c.radius * 0.85);
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      const y = terrainHeight(world.height, x, z);
      if (y < SEA_LEVEL + 2) continue;
      const h = rng.range(40, 68);
      shaftList.push({
        x, y: y + h * 0.45, z,
        rTop: rng.range(3.5, 6),
        rBot: rng.range(7, 13),
        h,
        tiltX: 0.24,
        tiltZ: 0.12,
        color: [0.92, 0.95, 1.0],
        mode: 0,
      });
    }

    // 3. Cave mouth light shafts streaming into Kestrel Caverns + cool cavern floor mist.
    for (const m of world.mouths) {
      for (let k = 0; k < 3; k++) {
        shaftList.push({
          x: m.x + m.dx * (1 + k * 2.8) + (k - 1) * 1.4,
          y: m.floor + 5.8,
          z: m.z + m.dz * (1 + k * 2.8),
          rTop: 1.4,
          rBot: 3.6 + k * 0.7,
          h: 13.5,
          tiltX: m.dz * 0.35,
          tiltZ: -m.dx * 0.35,
          color: [0.82, 0.96, 1.0],
          mode: 0,
        });
      }
    }
    for (const [idx, node] of world.caveNodes.entries()) {
      for (let k = 0; k < 2; k++) {
        const ox = rng.range(-node.r * 0.45, node.r * 0.45);
        const oz = rng.range(-node.r * 0.45, node.r * 0.45);
        mistList.push({
          x: node.x + ox,
          y: node.floor + 0.65 + k * 0.55,
          z: node.z + oz,
          rx: node.r * 1.5,
          rz: node.r * 1.5,
          rotY: rng.next() * Math.PI * 2,
          color: idx >= 3 ? [0.24, 0.58, 0.64] : [0.34, 0.44, 0.62],
          density: 0.16,
        });
      }
    }

    // 4. Volcanic caldera upward ember-glow columns & sulfuric slope haze.
    const v = world.volcano;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const r = rng.range(12, v.rim * 0.65);
      const h = rng.range(30, 48);
      shaftList.push({
        x: v.x + Math.cos(a) * r,
        y: LAVA_LEVEL + h * 0.44,
        z: v.z + Math.sin(a) * r,
        rTop: rng.range(6, 11),
        rBot: rng.range(3.5, 6.5),
        h,
        tiltX: rng.range(-0.08, 0.08),
        tiltZ: rng.range(-0.08, 0.08),
        color: [0.95, 0.32, 0.06],
        mode: 1,
      });
    }
    for (let i = 0; i < 24; i++) {
      const a = rng.next() * Math.PI * 2;
      const r = rng.range(v.rim * 0.55, v.base * 0.92);
      const x = v.x + Math.cos(a) * r;
      const z = v.z + Math.sin(a) * r;
      const y = Math.max(LAVA_LEVEL + 1.5, terrainHeight(world.height, x, z));
      mistList.push({
        x, y: y + rng.range(1.6, 4.4), z,
        rx: rng.range(24, 48),
        rz: rng.range(24, 48),
        rotY: rng.next() * Math.PI * 2,
        color: r < v.rim * 1.15 ? [0.62, 0.26, 0.12] : [0.38, 0.28, 0.23],
        density: r < v.rim * 1.15 ? 0.07 : 0.08,
      });
    }

    // 5. Coastal sea-spray mist along beaches.
    for (let i = 0; i < 24; i++) {
      const a = rng.next() * Math.PI * 2;
      const r = rng.range(460, 620);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = terrainHeight(world.height, x, z);
      if (y < SEA_LEVEL - 1 || y > SEA_LEVEL + 8) continue;
      mistList.push({
        x, y: Math.max(SEA_LEVEL, y) + rng.range(1.2, 2.8), z,
        rx: rng.range(32, 64),
        rz: rng.range(32, 64),
        rotY: rng.next() * Math.PI * 2,
        color: [0.72, 0.82, 0.86],
        density: 0.09,
      });
    }

    // Build instanced light shafts.
    const shaftGeo = new THREE.CylinderGeometry(0.45, 1, 1, 12, 1, true);
    const sColors = new Float32Array(shaftList.length * 3);
    const sModes = new Float32Array(shaftList.length);
    const shaftMat = new THREE.ShaderMaterial({
      vertexShader: SHAFT_VERT,
      fragmentShader: SHAFT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: shared.uTime,
        uNight: shared.uNight,
        uCloud: this.uCloud,
        uSunColor: shared.uSunColor,
        tNoise: { value: lib.noise },
      },
    });
    this.shafts = new THREE.InstancedMesh(shaftGeo, shaftMat, shaftList.length);
    const dummy = new THREE.Object3D();
    shaftList.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(s.tiltX, 0, s.tiltZ);
      dummy.scale.set(s.rBot, s.h, s.rBot);
      dummy.updateMatrix();
      this.shafts!.setMatrixAt(i, dummy.matrix);
      sColors.set(s.color, i * 3);
      sModes[i] = s.mode;
    });
    shaftGeo.setAttribute("aColor", new THREE.InstancedBufferAttribute(sColors, 3));
    shaftGeo.setAttribute("aMode", new THREE.InstancedBufferAttribute(sModes, 1));
    this.shafts.frustumCulled = false;
    this.shafts.renderOrder = 3;
    this.group.add(this.shafts);

    // Build instanced mist planes.
    const mistGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mColors = new Float32Array(mistList.length * 3);
    const mDensity = new Float32Array(mistList.length);
    const mistMat = new THREE.ShaderMaterial({
      vertexShader: MIST_VERT,
      fragmentShader: MIST_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: shared.uTime,
        uNight: shared.uNight,
        uWind: shared.uWind,
        tNoise: { value: lib.noise },
      },
    });
    this.mist = new THREE.InstancedMesh(mistGeo, mistMat, mistList.length);
    mistList.forEach((m, i) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.rotY, 0);
      dummy.scale.set(m.rx, 1, m.rz);
      dummy.updateMatrix();
      this.mist!.setMatrixAt(i, dummy.matrix);
      mColors.set(m.color, i * 3);
      mDensity[i] = m.density;
    });
    mistGeo.setAttribute("aColor", new THREE.InstancedBufferAttribute(mColors, 3));
    mistGeo.setAttribute("aDensity", new THREE.InstancedBufferAttribute(mDensity, 1));
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 2;
    this.group.add(this.mist);
  }

  get counts(): { shafts: number; mist: number } {
    return { shafts: this.shafts?.count ?? 0, mist: this.mist?.count ?? 0 };
  }

  update(cloud: number): void {
    this.uCloud.value = cloud;
  }

  dispose(): void {
    for (const m of [this.shafts, this.mist]) {
      if (!m) continue;
      m.geometry.dispose();
      m.material.dispose();
      m.dispose();
    }
  }
}
