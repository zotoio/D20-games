import * as THREE from "three";
import { SunLight } from "three/addons/lights/SunLight.js";
import { clamp01, lerp, smoothstep } from "@demos/core";
import { shared } from "./materials.ts";

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uSun; uniform vec3 uMoon; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uSunCol;
uniform float uTime; uniform float uNight; uniform float uDisc; uniform float uAshAmt; uniform sampler2D tNoise;
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float mu = dot(d, uSun);
  float horizon = exp(-up * 5.2);
  vec3 col = mix(uZenith, uHorizon, horizon);
  float g = pow(max(mu, 0.0), 5.0) * 0.5 + pow(max(mu, 0.0), 40.0) * 0.6;
  col += uGlow * g * (0.35 + horizon);
  col = mix(col, uHorizon * 0.42, smoothstep(0.0, -0.25, d.y));

  // Two cloud decks projected on planes: broken cumulus and high streaks, lit from the sun side.
  if (d.y > 0.01) {
    vec2 uv = d.xz / (d.y + 0.16);
    vec2 w = vec2(uTime * 0.0021, uTime * 0.0012);
    float base = texture2D(tNoise, uv * 0.085 + w).r;
    float det = texture2D(tNoise, uv * 0.31 + w * 2.1).g;
    float dens = base * 0.72 + det * 0.34;
    float cover = smoothstep(0.55, 0.78, dens);
    float toward = texture2D(tNoise, (uv + normalize(uSun.xz + 0.001) * 0.28) * 0.085 + w).r * 0.72 + det * 0.34;
    float lit = clamp(0.62 + (dens - toward) * 3.4, 0.0, 1.0);
    vec3 shade = mix(uHorizon * 0.55 + uZenith * 0.25, uSunCol * 0.62 + uHorizon * 0.45, lit);
    shade += uSunCol * pow(max(mu, 0.0), 12.0) * (1.0 - cover) * 0.9;
    float fadeIn = smoothstep(0.02, 0.22, d.y);
    col = mix(col, shade, cover * fadeIn * 0.88);
    float hi = texture2D(tNoise, uv * vec2(0.03, 0.12) + w * 0.6 + 0.4).r;
    col = mix(col, shade * 1.05, smoothstep(0.56, 0.86, hi) * 0.35 * fadeIn * (1.0 - cover));
    if (uNight > 0.02) {
      vec3 cell = floor(d * 190.0);
      float s = step(0.9972, h31(cell)) * (0.4 + 0.6 * h31(cell + 7.0));
      col += vec3(0.8, 0.9, 1.0) * s * uNight * (1.0 - cover) * smoothstep(0.03, 0.3, d.y);
      float m = dot(d, uMoon);
      col += vec3(0.75, 0.86, 1.0) * (smoothstep(0.99955, 0.9997, m) * 2.2 + pow(max(m, 0.0), 600.0) * 0.25) * uNight * (1.0 - cover * 0.8);
    }
    col += uSunCol * smoothstep(0.99962, 0.99982, mu) * 26.0 * uDisc * (1.0 - cover * 0.93);
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const DAY_SECONDS = 900;
const NIGHT_SECONDS = 330;

/** Time of day shared by everyone online, taken from the wall clock. */
export function sharedTime(now: number): number {
  const s = (now / 1000) % (DAY_SECONDS + NIGHT_SECONDS);
  return s < DAY_SECONDS ? 0.25 + (s / DAY_SECONDS) * 0.5 : (0.75 + ((s - DAY_SECONDS) / NIGHT_SECONDS) * 0.5) % 1;
}

export type Tint = { fog: THREE.Color; density: number; ambient: number };

/** Sun, moon, sky dome, image-based light and fog, all driven by one time-of-day value. */
export class Sky {
  readonly light: SunLight;
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x3b342c, 0.4);
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  readonly lightDir = new THREE.Vector3(0, 1, 0);
  readonly lightColor = new THREE.Color();
  readonly fog = new THREE.FogExp2(0x9fb4bd, 0.0011);
  /** 0..1, where 0.25 is sunrise, 0.5 noon and 0.75 sunset. */
  time = 0.66;
  night = 0;
  envIntensity = 0.6;
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly envScene = new THREE.Scene();
  private readonly pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private envStamp = -1;
  private readonly horizon = new THREE.Color();
  private readonly sunColor = new THREE.Color();
  private readonly renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, noise: THREE.Texture) {
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSun: { value: this.sunDir },
        uMoon: { value: new THREE.Vector3(-0.4, 0.62, 0.5).normalize() },
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: this.horizon },
        uGlow: { value: new THREE.Color() },
        uSunCol: { value: this.sunColor },
        uTime: shared.uTime,
        uNight: { value: 0 },
        uDisc: { value: 1 },
        uAshAmt: { value: 0 },
        tNoise: { value: noise },
      },
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;

    // The environment capture reuses the dome plus a ground disc so undersides pick up bounce light.
    const envDome = new THREE.Mesh(this.dome.geometry, mat);
    envDome.frustumCulled = false;
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 24).rotateX(-Math.PI / 2).translate(0, -3, 0), new THREE.MeshBasicMaterial({ color: 0x2b2a22 }));
    this.envScene.add(envDome, ground);

    this.light = new SunLight(0xffffff, 3);
    this.light.castShadow = true;
    this.light.shadow.bias = -0.00025;
    this.light.shadow.normalBias = 0.06;
    this.light.shadow.radius = 2.2;
  }

  addTo(scene: THREE.Scene): void {
    scene.add(this.dome, this.light, this.hemi);
    scene.fog = this.fog;
  }

  configureShadows(enabled: boolean, size: number, distance: number): void {
    this.light.castShadow = enabled;
    this.light.shadow.camera.far = distance;
    if (this.light.shadow.mapSize.x !== size) {
      this.light.shadow.mapSize.set(size, size);
      this.light.shadow.map?.dispose();
      this.light.shadow.map = null;
    }
  }

  /** `under` is 0 outdoors and 1 deep inside a cave. */
  update(dt: number, tint: Tint, under: number, scene: THREE.Scene): void {
    const daylight = this.time > 0.25 && this.time < 0.75;
    this.time = (this.time + (dt * 0.5) / (daylight ? DAY_SECONDS : NIGHT_SECONDS)) % 1;
    const a = (this.time - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(a) * 0.92, Math.sin(a) * 0.86 + 0.06, 0.42).normalize();
    const el = this.sunDir.y;
    const day = smoothstep(-0.06, 0.22, el);
    this.night = 1 - smoothstep(-0.12, 0.08, el);
    const low = 1 - smoothstep(0.02, 0.42, el);
    const u = this.dome.material.uniforms as Record<string, { value: never }>;
    const c = (key: string) => u[key]!.value as THREE.Color;
    c("uZenith").setRGB(lerp(0.004, 0.085, day), lerp(0.009, 0.2, day), lerp(0.024, 0.46, day)).lerp(new THREE.Color(0.1, 0.13, 0.3), low * day * 0.45);
    this.horizon.setRGB(lerp(0.012, 0.5, day), lerp(0.02, 0.62, day), lerp(0.04, 0.72, day)).lerp(new THREE.Color(0.86, 0.45, 0.24), low * day * 0.72);
    c("uGlow").setRGB(1, lerp(0.74, 0.4, low), lerp(0.5, 0.14, low)).multiplyScalar(day * lerp(0.6, 1.25, low));
    this.sunColor.setRGB(1, lerp(0.93, 0.52, low), lerp(0.82, 0.26, low)).multiplyScalar(day);
    (u.uNight as { value: number }).value = this.night;
    (u.uDisc as { value: number }).value = smoothstep(-0.04, 0.03, el);

    const moonlit = this.night > 0.5;
    this.lightDir.copy(moonlit ? (u.uMoon!.value as THREE.Vector3) : this.sunDir);
    if (!moonlit && this.lightDir.y < 0.06) this.lightDir.setY(0.06).normalize();
    this.lightColor.copy(moonlit ? new THREE.Color(0.42, 0.56, 0.85) : this.sunColor);
    const strength = (moonlit ? 1.7 * smoothstep(0.5, 0.9, this.night) : 4.1 * (1 - this.night * 2) * lerp(1, 0.82, low)) * (1 - under);
    this.light.position.copy(this.lightDir);
    this.light.color.copy(this.lightColor);
    this.light.intensity = Math.max(0, strength);
    this.hemi.intensity = lerp(lerp(0.5, 0.42, day) * tint.ambient, 1.15, under);
    this.hemi.color.copy(this.horizon).lerp(new THREE.Color(1, 1, 1), 0.3).lerp(new THREE.Color(0.32, 0.56, 0.6), under);

    this.fog.color.copy(this.horizon).multiplyScalar(0.86).lerp(tint.fog, clamp01(under * 0.97 + (1 - under) * tint.density * 0.12));
    if (under < 0.5) this.fog.color.lerp(tint.fog, 0.28 * day);
    this.fog.density = lerp(0.00088 * tint.density, 0.0095, under);
    this.envIntensity = lerp(0.62 * lerp(0.55, 1, day), 0.13, under);
    scene.environmentIntensity = this.envIntensity;
    shared.uFogSun.value.copy(this.sunColor).multiplyScalar(0.95).lerp(this.horizon, 0.35);
    shared.uSunDir.value.copy(this.lightDir);
    shared.uSunColor.value.copy(this.lightColor).multiplyScalar(moonlit ? 0.25 : 1);
    shared.uNight.value = this.night;
    shared.uUnder.value = under;

    const stamp = Math.round(this.time * 160);
    if (stamp !== this.envStamp) {
      this.envStamp = stamp;
      (u.uDisc as { value: number }).value = 0;
      const next = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 100);
      (u.uDisc as { value: number }).value = smoothstep(-0.04, 0.03, el);
      scene.environment = next.texture;
      this.envTarget?.dispose();
      this.envTarget = next;
    }
  }

  get environment(): THREE.Texture | null {
    return this.envTarget?.texture ?? null;
  }

  dispose(): void {
    this.dome.geometry.dispose();
    this.dome.material.dispose();
    this.envTarget?.dispose();
    this.pmrem.dispose();
    this.light.dispose();
    void this.renderer;
  }
}
