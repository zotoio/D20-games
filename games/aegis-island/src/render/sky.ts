import * as THREE from "three";
import { SunLight } from "three/addons/lights/SunLight.js";
import { clamp01, lerp, smoothstep } from "@demos/core";
import type { BiomeId } from "../content/biomes.ts";
import type { Weather } from "../content/weather.ts";
import { moonLit } from "../world/weather.ts";
import { shared } from "./materials.ts";

const TMP = new THREE.Color();

const BIOME_GROUND: Record<BiomeId, THREE.Color> = {
  city: new THREE.Color(0x282d33),
  volcano: new THREE.Color(0x3a2016),
  rainforest: new THREE.Color(0x1f301b),
  caves: new THREE.Color(0x14262b),
  coast: new THREE.Color(0x353226),
};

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
uniform float uTime; uniform float uNight; uniform float uDisc; uniform float uCloud; uniform float uGrey; uniform float uStars; uniform float uFlash; uniform float uPhase; uniform float uVolcano; uniform sampler2D tNoise;
uniform vec3 uDrift;
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float cloudField(vec2 p, vec2 w) {
  vec2 warp = (texture2D(tNoise, p * 0.045 + w * 0.55).rg - 0.5) * 0.55;
  vec2 q = p + warp;
  float c0 = texture2D(tNoise, q * 0.068 + w).r;
  float c1 = texture2D(tNoise, q * 0.19 - w * 1.45 + 0.17).g;
  float c2 = texture2D(tNoise, q * 0.48 + w * 2.6 + 0.41).b;
  float c3 = texture2D(tNoise, q * 1.05 - w * 3.2).r;
  return c0 * 0.52 + c1 * 0.28 + c2 * 0.14 + c3 * 0.06;
}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float mu = dot(d, uSun);
  // Rich Rayleigh atmospheric depth: deep cerulean zenith -> azure mid-sky -> warm coastal horizon.
  float horizon = exp(-up * 4.2);
  float band = exp(-up * 13.5);
  vec3 col = mix(uZenith, uHorizon, horizon);
  col += uGlow * band * 0.24 * (1.0 - uGrey * 0.85) * (1.0 - uVolcano * 0.65);
  // Mie forward scattering solar aureole + soft atmospheric halo.
  float mie = pow(max(mu, 0.0), 4.2) * 0.44 + pow(max(mu, 0.0), 28.0) * 0.58 + pow(max(mu, 0.0), 160.0) * 0.85;
  col += uGlow * mie * (0.35 + horizon * 0.9) * (1.0 - uVolcano * 0.62);
  // Subtle volcano caldera under-glow hugging the low horizon without washing out the sky.
  col += vec3(0.42, 0.1, 0.03) * exp(-up * 9.5) * uVolcano * (0.75 + 0.25 * uNight);
  // Subtle night horizon airglow.
  col += vec3(0.014, 0.032, 0.044) * band * uNight * (1.0 - uGrey * 0.7);
  col = mix(col, uHorizon * 0.38, smoothstep(0.0, -0.25, d.y));

  // Multi-deck sculpted clouds: billowing trade-wind cumulus (present even on clear days!) + high wispy cirrus.
  if (d.y > 0.008) {
    vec2 uv = d.xz / (d.y + 0.155);
    vec2 w = uDrift.xy;
    float dens = cloudField(uv, w);
    // Clear tropical days carry rich trade-wind cumulus banks across the sky dome; storms close the deck.
    float gap = mix(-0.035, -0.38, smoothstep(0.0, 1.0, uCloud));
    float lo = 0.50 + gap;
    float hi = 0.72 + gap * 0.82;
    float cover = smoothstep(lo, hi, dens);
    // 3-tap directional sun march for realistic volumetric self-shadowing & puffy sunlit tops.
    vec2 sunStep = normalize(uSun.xz + vec2(0.001, 0.001)) * 0.18;
    float d1 = cloudField(uv + sunStep * 0.75, w);
    float d2 = cloudField(uv + sunStep * 1.9, w);
    float d3 = cloudField(uv + sunStep * 3.4, w);
    float occ = clamp((d1 * 0.5 + d2 * 0.33 + d3 * 0.17 - lo) * 3.1, 0.0, 1.0);
    float lit = clamp(0.92 - occ * 0.86 + (dens - d1) * 2.2, 0.04, 1.0);
    // Deep cool shadow undersides contrasting crisp creamy sunlit tops.
    vec3 cloudShadow = mix(uZenith * 0.42 + uHorizon * 0.34, vec3(0.11, 0.08, 0.08), uVolcano * 0.8);
    vec3 cloudLit = mix(uSunCol * 0.94 + uHorizon * 0.42 + vec3(0.08), vec3(0.46, 0.24, 0.16), uVolcano * 0.72);
    vec3 shade = mix(cloudShadow, cloudLit, smoothstep(0.08, 0.88, lit));
    // Warm silver-lining Mie scattering along sunlit cloud edges + powder-effect bright fringes.
    float rim = smoothstep(0.03, 0.48, cover) * (1.0 - smoothstep(0.42, 0.92, cover));
    float forward = pow(max(mu, 0.0), 10.0) * 1.15 + pow(max(mu, 0.0), 3.0) * 0.24;
    shade += (uSunCol + vec3(0.12)) * forward * rim * 1.25 * (1.0 - uGrey * 0.78) * (1.0 - uVolcano * 0.7);
    // Subtle magma underlighting on volcano ash-cloud bellies.
    shade += vec3(0.44, 0.12, 0.04) * (1.0 - lit) * uVolcano * 0.65;
    // Closed overcast deck transitions smoothly into dramatic sculpted grey undersides.
    shade = mix(shade, uHorizon * mix(0.44, 1.02, smoothstep(0.28, 0.82, dens)), uGrey);
    shade += vec3(0.64, 0.74, 0.98) * uFlash * (0.3 + 0.95 * smoothstep(0.35, 0.75, dens));
    float fadeIn = smoothstep(0.015, mix(0.19, 0.06, uGrey), d.y);
    float distFade = 1.0 - smoothstep(0.015, 0.16, d.y) * 0.0;
    float alpha = cover * fadeIn * mix(0.92, 0.985, uGrey) * distFade;
    // High-altitude wispy cirrus streaks painted behind the cumulus deck.
    vec2 cUv = d.xz / (d.y + 0.09);
    float ciWarp = texture2D(tNoise, cUv * 0.04 + w * 0.35).r * 0.8;
    float cirrus = texture2D(tNoise, cUv * vec2(0.025, 0.12) + vec2(ciWarp * 0.22, 0.0) + w * 0.45).r * 0.65
                 + texture2D(tNoise, cUv * vec2(0.08, 0.26) - w * 0.6).g * 0.35;
    float ciAlpha = smoothstep(0.57, 0.84, cirrus) * 0.42 * smoothstep(0.03, 0.24, d.y) * (1.0 - uGrey * 0.8) * (1.0 - uVolcano * 0.75);
    vec3 ciCol = mix(uHorizon * 0.75 + uSunCol * 0.55, uSunCol * 1.1 + uGlow * 0.35, pow(max(mu, 0.0), 4.0));
    col = mix(col, ciCol, ciAlpha);
    col = mix(col, shade, alpha);
    if (uNight > 0.02) {
      vec3 cell = floor(d * 200.0);
      float s0 = h31(cell);
      float twinkle = 0.75 + 0.25 * sin(uTime * (2.0 + s0 * 4.0) + s0 * 40.0);
      float s = step(0.9968, s0) * (0.45 + 0.55 * h31(cell + 7.0)) * twinkle;
      vec3 starCol = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.9, 0.74), h31(cell + 19.0));
      col += starCol * s * uStars * uNight * (1.0 - alpha) * smoothstep(0.03, 0.3, d.y);
      float m = dot(d, uMoon);
      float full = 0.5 - 0.5 * cos(uPhase * 6.2832);
      if (m > 0.999) {
        // The disc is a small sphere lit from the side the phase says, with a hint of earthshine.
        vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), my = cross(uMoon, mx);
        vec2 q = vec2(dot(d, mx), dot(d, my)) / 0.0285;
        float rr = dot(q, q);
        if (rr < 1.0) {
          float turn = uPhase * 6.2832;
          float face = dot(vec3(q, sqrt(1.0 - rr)), vec3(sin(turn), 0.0, -cos(turn)));
          float seas = texture2D(tNoise, q * 0.11 + 0.3).g;
          float disc = smoothstep(1.0, 0.92, rr);
          col = mix(col, vec3(0.78, 0.87, 1.0) * (0.025 + smoothstep(-0.04, 0.22, face) * mix(1.1, 2.15, smoothstep(0.35, 0.6, seas))), disc * uNight * (1.0 - alpha * 0.93));
        }
      }
      col += vec3(0.62, 0.76, 1.0) * (pow(max(m, 0.0), 480.0) * 0.24 + pow(max(m, 0.0), 22.0) * 0.026) * full * uNight * (1.0 - alpha * 0.45);
    }
    col += uSunCol * smoothstep(0.99962, 0.99982, mu) * 24.0 * uDisc * (1.0 - min(1.0, alpha * mix(0.93, 1.0, uGrey))) * (1.0 - uVolcano * 0.55);
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Linear-HDR environment cubemap shader for PMREM reflections (no tonemapping or sRGB conversion).
 * Preserves true HDR sun specular highlights, cloud luminescence, horizon glow, and biome/ocean ground bounce
 * so chrome barrels, optics, visors, windshields, clearcoat hulls, and water reflect crisp physical highlights.
 */
const ENV_SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uSun; uniform vec3 uMoon; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uSunCol;
uniform vec3 uGround; uniform float uNight; uniform float uDisc; uniform float uCloud; uniform float uGrey; uniform float uCoast; uniform float uVolcano;
uniform sampler2D tNoise; uniform vec3 uDrift;
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float mu = dot(d, uSun);
  float horizon = exp(-up * 4.2);
  float band = exp(-up * 12.0);
  vec3 col = mix(uZenith * 1.15, uHorizon * 1.15, horizon);
  col += uGlow * band * 0.34 * (1.0 - uGrey * 0.8) * (1.0 - uVolcano * 0.65);
  // Wide Mie atmospheric glow + crisp HDR solar specular lobe for physical reflections.
  float mie = pow(max(mu, 0.0), 5.0) * 0.58 + pow(max(mu, 0.0), 36.0) * 1.7 + pow(max(mu, 0.0), 220.0) * 4.6;
  col += uGlow * mie * (0.45 + horizon * 0.85) * (1.0 - uGrey * 0.78) * (1.0 - uVolcano * 0.65);
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.16);
    vec2 w = uDrift.xy;
    float base = texture2D(tNoise, uv * 0.072 + w).r;
    float det = texture2D(tNoise, uv * 0.24 - w * 1.5).g;
    float dens = base * 0.64 + det * 0.36;
    float gap = mix(0.055, -0.34, smoothstep(0.0, 1.0, uCloud));
    float cover = smoothstep(0.51 + gap, 0.72 + gap * 0.82, dens);
    vec3 shade = mix(uHorizon * 0.52 + uZenith * 0.35, uSunCol * 1.25 + uHorizon * 0.6, clamp(0.45 + det * 0.7, 0.0, 1.0));
    shade = mix(shade, uHorizon * 0.72, uGrey);
    float fadeIn = smoothstep(0.01, 0.2, d.y);
    col = mix(col, shade, cover * fadeIn * 0.86);
    // Crisp linear-HDR sun disc & corona for sharp mirror highlights on smooth metals, glass & clearcoat.
    float sunCore = smoothstep(0.9965, 0.9994, mu) * 16.0 + pow(max(mu, 0.0), 420.0) * 7.5;
    col += uSunCol * sunCore * uDisc * (1.0 - min(0.92, cover * mix(0.85, 0.98, uGrey))) * (1.0 - uVolcano * 0.55);
    if (uNight > 0.05) {
      float m = dot(d, uMoon);
      col += vec3(0.55, 0.72, 1.0) * (pow(max(m, 0.0), 260.0) * 3.8 + pow(max(m, 0.0), 20.0) * 0.25) * uNight * (1.0 - cover * 0.7);
    }
  } else {
    // Lower hemisphere: realistic island terrain + coastal sea glint bounce so curved undersides reflect real color.
    float down = clamp(-d.y, 0.0, 1.0);
    vec3 seaCol = mix(vec3(0.04, 0.16, 0.22), uHorizon * 0.58, exp(-down * 5.0));
    float seaSun = pow(max(dot(normalize(vec3(d.x, -d.y, d.z)), uSun), 0.0), 32.0) * 1.6 * uDisc * (1.0 - uGrey * 0.8);
    vec3 gnd = mix(uGround * 1.15, seaCol + uSunCol * seaSun * 0.45, uCoast * smoothstep(0.0, 0.45, d.x * 0.5 + 0.5));
    col = mix(uHorizon * 0.85, gnd, smoothstep(0.0, 0.22, down));
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

export const DAY_MINUTES = 15;
export const NIGHT_MINUTES = 6;

/** Time of day and moon shared by everyone online, taken from the wall clock. */
export function sharedTime(now: number): { time: number; day: number } {
  const [d, n] = [DAY_MINUTES * 60, NIGHT_MINUTES * 60];
  const t = now / 1000;
  const s = t % (d + n);
  const time = s < d ? 0.25 + (s / d) * 0.5 : (0.75 + ((s - d) / n) * 0.5) % 1;
  return { time, day: Math.floor(t / (d + n)) + (time < 0.25 ? 1 : 0) };
}

export type MoonMode = "cycle" | "full" | "half" | "crescent" | "new";
const FIXED: Record<Exclude<MoonMode, "cycle">, number> = { full: 0.5, half: 0.25, crescent: 0.12, new: 0 };
/** The first night of an island has a nearly full moon. */
const FIRST_MOON = 3;

export type Tint = { fog: THREE.Color; density: number; ambient: number };

/** Sun, moon, sky dome, image-based light and fog, all driven by one time-of-day value. */
export class Sky {
  readonly light: SunLight;
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x3b342c, 0.44);
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  readonly moonDir = new THREE.Vector3(-0.4, 0.62, 0.5);
  readonly lightDir = new THREE.Vector3(0, 1, 0);
  readonly lightColor = new THREE.Color();
  readonly fog = new THREE.FogExp2(0x9fb4bd, 0.0011);
  /** 0..1, where 0.25 is sunrise, 0.5 noon and 0.75 sunset. */
  time = 0.66;
  night = 0;
  /** Midnights passed on this island. */
  day = 0;
  flows = true;
  daySeconds = DAY_MINUTES * 60;
  nightSeconds = NIGHT_MINUTES * 60;
  moon: MoonMode = "cycle";
  nightLight = 1;
  stars = 1;
  brightFlash = 1;
  /** Far clip distance. Haze thickens to hide it when it is set close. */
  farthest = 3000;
  envIntensity = 1.05;
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly envScene = new THREE.Scene();
  private readonly envDome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly envGroundCol = new THREE.Color(0x2b2a22);
  private readonly pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private envStamp = "";
  private envWait = 0;
  private readonly drift = new THREE.Vector3();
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
        uMoon: { value: this.moonDir },
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: this.horizon },
        uGlow: { value: new THREE.Color() },
        uSunCol: { value: this.sunColor },
        uTime: shared.uTime,
        uNight: { value: 0 },
        uDisc: { value: 1 },
        uCloud: { value: 0.4 },
        uGrey: { value: 0 },
        uStars: { value: 1 },
        uFlash: { value: 0 },
        uPhase: { value: 0.5 },
        uVolcano: { value: 0 },
        uDrift: { value: this.drift },
        tNoise: { value: noise },
      },
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;

    // Dedicated linear-HDR dome for PMREM reflections (no tonemap/sRGB clamp, true HDR solar & coastal bounce).
    const envMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: ENV_SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uSun: mat.uniforms.uSun!,
        uMoon: mat.uniforms.uMoon!,
        uZenith: mat.uniforms.uZenith!,
        uHorizon: mat.uniforms.uHorizon!,
        uGlow: mat.uniforms.uGlow!,
        uSunCol: mat.uniforms.uSunCol!,
        uGround: { value: this.envGroundCol },
        uNight: mat.uniforms.uNight!,
        uDisc: mat.uniforms.uDisc!,
        uCloud: mat.uniforms.uCloud!,
        uGrey: mat.uniforms.uGrey!,
        uCoast: { value: 0.8 },
        uVolcano: mat.uniforms.uVolcano!,
        uDrift: mat.uniforms.uDrift!,
        tNoise: mat.uniforms.tNoise!,
      },
    });
    this.envDome = new THREE.Mesh(this.dome.geometry, envMat);
    this.envDome.frustumCulled = false;
    this.envScene.add(this.envDome);

    this.light = new SunLight(0xffffff, 3);
    this.light.castShadow = true;
    this.light.shadow.bias = -0.00018;
    this.light.shadow.normalBias = 0.038;
    this.light.shadow.radius = 1.8;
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

  /** 0 new, 0.5 full, back to 1. */
  get phase(): number {
    return this.moon === "cycle" ? ((this.day + FIRST_MOON) % 8) / 8 : FIXED[this.moon];
  }

  /** `under` is 0 outdoors and 1 deep inside a cave. */
  update(dt: number, tint: Tint, under: number, scene: THREE.Scene, w: Weather, flash: number, biome: BiomeId = "coast"): void {
    const daylight = this.time > 0.25 && this.time < 0.75;
    if (this.flows) this.time += (dt * 0.5) / (daylight ? this.daySeconds : this.nightSeconds);
    if (this.time >= 1) {
      this.time %= 1;
      this.day++;
    }
    const a = (this.time - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(a) * 0.92, Math.sin(a) * 0.86 + 0.06, 0.42).normalize();
    const el = this.sunDir.y;
    const day = smoothstep(-0.06, 0.22, el);
    this.night = 1 - smoothstep(-0.12, 0.08, el);
    const low = 1 - smoothstep(0.02, 0.42, el);
    const u = this.dome.material.uniforms as Record<string, { value: never }>;
    const c = (key: string) => u[key]!.value as THREE.Color;
    c("uZenith").setRGB(lerp(0.004, 0.048, day), lerp(0.009, 0.175, day), lerp(0.025, 0.54, day)).lerp(new THREE.Color(0.08, 0.11, 0.34), low * day * 0.55);
    this.horizon.setRGB(lerp(0.012, 0.46, day), lerp(0.02, 0.64, day), lerp(0.04, 0.78, day)).lerp(new THREE.Color(0.96, 0.44, 0.18), low * day * 0.82);
    c("uGlow").setRGB(1, lerp(0.76, 0.36, low), lerp(0.46, 0.1, low)).multiplyScalar(day * lerp(0.75, 1.52, low));
    this.sunColor.setRGB(1, lerp(0.93, 0.46, low), lerp(0.78, 0.2, low)).multiplyScalar(day);
    const set = (key: string, v: number) => {
      (u[key] as { value: number }).value = v;
    };
    const ma = (this.time - 0.75) * Math.PI * 2;
    this.moonDir.set(Math.cos(ma) * 0.86, Math.sin(ma) * 0.62 + 0.2, -0.46).normalize();
    this.drift.x += dt * 0.0021 * w.wind;
    this.drift.y += dt * 0.0012 * w.wind;

    // Cloud takes the colour out of the sky first, then the light.
    const grey = smoothstep(0.55, 0.95, w.cloud);
    const murk = clamp01(w.ash);
    const wash = (col: THREE.Color, k: number, dim: number) => {
      const l = col.r * 0.25 + col.g * 0.6 + col.b * 0.15;
      col.lerp(TMP.setRGB(l * 0.97, l, l * 1.04), k).multiplyScalar(dim);
    };
    wash(c("uZenith"), grey * 0.85, lerp(1, 0.9, grey));
    c("uZenith").lerp(TMP.copy(this.horizon).multiplyScalar(0.6), grey * 0.5);
    wash(this.horizon, grey * lerp(0.85, 0.45, low), lerp(1, lerp(0.74, 0.5, clamp01(w.rain * 0.4 + w.bolt * 0.5)), grey));
    this.horizon.lerp(TMP.setRGB(0.2, 0.12, 0.1).multiplyScalar(lerp(0.05, 1, day)), murk * 0.82);
    c("uZenith").lerp(TMP.setRGB(0.09, 0.07, 0.08).multiplyScalar(lerp(0.05, 1, day)), murk * 0.82);
    const volTarget = under > 0.45 ? 0 : biome === "volcano" ? 1 : 0;
    const prevVol = (u.uVolcano as { value: number }).value;
    const vol = prevVol + (volTarget - prevVol) * (1 - Math.exp(-Math.max(dt, 0.016) * 2.2));
    if (vol > 0.002) {
      // Brooding dark volcanic twilight: charcoal-indigo zenith, deep ember horizon, crisp dark contrast!
      c("uZenith").lerp(TMP.setRGB(0.045, 0.048, 0.072), vol * 0.78);
      this.horizon.lerp(TMP.setRGB(0.22, 0.11, 0.085), vol * 0.82);
      c("uGlow").multiplyScalar(1 - vol * 0.55);
      this.sunColor.multiplyScalar(1 - vol * 0.34);
    }
    c("uGlow").multiplyScalar(1 - grey * 0.92);
    wash(this.sunColor, grey * 0.6, 1);
    set("uCloud", w.cloud);
    set("uGrey", grey);
    set("uVolcano", vol);
    set("uStars", this.stars);
    set("uFlash", flash * this.brightFlash);
    set("uPhase", this.phase);
    set("uNight", this.night);
    set("uDisc", smoothstep(-0.04, 0.03, el));

    const moonlit = this.night > 0.5;
    this.lightDir.copy(moonlit ? this.moonDir : this.sunDir);
    if (this.lightDir.y < 0.06) this.lightDir.setY(0.06).normalize();
    this.lightColor.copy(moonlit ? new THREE.Color(0.42, 0.56, 0.85) : this.sunColor);
    const lit = this.nightLight * lerp(0.42, 1.12, moonLit(this.phase));
    const strength = (1 - grey * 0.9) * (moonlit ? 1.85 * lit * smoothstep(0.5, 0.9, this.night) : 4.85 * (1 - this.night * 2) * lerp(1, 0.86, low)) * (1 - under);
    this.light.position.copy(this.lightDir);
    this.light.color.copy(this.lightColor);
    this.light.intensity = Math.max(0, strength);
    const outside = lerp(0.46 * lerp(0.55, 1, clamp01(lit)) * Math.max(1, this.nightLight), 0.36, day) * (1 + grey * 0.75) * tint.ambient;
    const boom = flash * this.brightFlash * (1 - under);
    this.hemi.intensity = lerp(outside, 0.62, under) + boom * 3.4;
    this.hemi.color.copy(this.horizon).lerp(new THREE.Color(0.88, 0.95, 1), 0.28).lerp(new THREE.Color(0.18, 0.48, 0.56), under).lerp(TMP.setRGB(0.8, 0.88, 1), Math.min(1, boom));
    const bounce = BIOME_GROUND[under > 0.45 ? "caves" : biome];
    this.hemi.groundColor.lerp(bounce, 1 - Math.exp(-dt * 2));
    this.envGroundCol.copy(this.hemi.groundColor).multiplyScalar(lerp(0.28, 1.15, day));
    (this.envDome.material.uniforms.uCoast as { value: number }).value = under > 0.45 ? 0 : biome === "coast" ? 0.95 : biome === "city" ? 0.55 : 0.25;

    this.fog.color.copy(this.horizon).multiplyScalar(0.86).lerp(tint.fog, clamp01(under * 0.97 + (1 - under) * tint.density * 0.12));
    if (under < 0.5) this.fog.color.lerp(tint.fog, 0.24 * day);
    this.fog.color.addScalar(boom * 0.12);
    const thick = 0.00072 * tint.density + w.fog * 0.0125 + w.rain * 0.0016 + w.ash * 0.0035;
    const horizonFloor = this.farthest < 1600 ? 2.8 / this.farthest : 2.0 / this.farthest;
    this.fog.density = lerp(Math.max(thick, horizonFloor), 0.011, under);
    this.envIntensity = lerp(0.96 * lerp(0.54 * clamp01(0.55 + 0.45 * this.nightLight), 1, day), 0.28, under);
    scene.environmentIntensity = this.envIntensity;
    shared.uSkyZenith.value.copy(c("uZenith"));
    shared.uSkyHorizon.value.copy(this.horizon);
    shared.uFogSun.value.copy(this.sunColor).multiplyScalar(0.95).lerp(this.horizon, lerp(0.35, 1, Math.max(grey, clamp01(w.fog))));
    shared.uSunDir.value.copy(this.lightDir);
    shared.uSunColor.value.copy(this.lightColor).multiplyScalar((moonlit ? 0.25 : 1) * (1 - grey * 0.9));
    shared.uNight.value = this.night;
    shared.uUnder.value = under;

    this.envWait -= dt;
    const stamp = `${Math.round(this.time * 160)}:${Math.round(w.cloud * 12)}:${Math.round(w.ash * 4)}:${under > 0.45 ? "c" : biome}`;
    if (stamp !== this.envStamp && this.envWait <= 0) {
      this.envStamp = stamp;
      this.envWait = 0.4;
      const next = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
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
    this.envDome.material.dispose();
    this.envTarget?.dispose();
    this.pmrem.dispose();
    this.light.dispose();
    void this.renderer;
  }
}
