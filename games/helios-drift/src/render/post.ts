import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const Grade = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 }, uFade: { value: 0 }, uVisor: { value: 0 }, uStatic: { value: 0 }, uFrost: { value: 0 }, uAspect: { value: 1.7 }, uLids: { value: 1 }, uBlur: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uHurt; uniform float uFade; uniform float uVisor; uniform float uStatic; uniform float uFrost; uniform float uAspect; uniform float uLids; uniform float uBlur;
    varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 uv = vUv;
      uv.x += uStatic * (h(vec2(floor(vUv.y * 120.0), floor(uTime * 20.0))) - 0.5) * 0.011;
      vec2 ca = c * r2 * (0.0028 + uHurt * 0.026 + uStatic * 0.018 + uFrost * 0.026);
      vec3 col = vec3(texture2D(tDiffuse, uv + ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - ca).b);
      if (uBlur > 0.001) {
        // Eyes that have not found their focus: a wide soft disc, and the two of them not quite together.
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 28; i++) {
          float a = float(i) * 2.39996;
          vec2 o = vec2(cos(a) / uAspect, sin(a)) * sqrt((float(i) + 0.5) / 28.0) * uBlur * 0.055;
          sum += texture2D(tDiffuse, uv + o + vec2(i % 2 == 0 ? 0.016 : -0.016, 0.0) * uBlur).rgb;
        }
        col = mix(col, sum / 28.0, smoothstep(0.0, 0.12, uBlur));
      }
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // Cool deep shadows, warm sunlit highlights, and a restrained S-curve for rich tonal separation.
      col += mix(vec3(-0.005, 0.001, 0.009), vec3(0.010, 0.003, -0.009), smoothstep(0.06, 0.78, l));
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.12);
      float edge = length(c * vec2(uAspect * 0.62, 1.0));
      col *= mix(0.84, 1.0, smoothstep(0.92, 0.28, edge));
      // Refined helmet visor perimeter with crisp optical edge reflection.
      vec2 q = abs(c) * vec2(2.0, 2.0);
      float rim = pow(pow(q.x, 5.2) + pow(q.y, 5.2), 1.0 / 5.2);
      col *= 1.0 - uVisor * smoothstep(0.955, 1.08, rim) * 0.80;
      col += uVisor * vec3(0.045, 0.068, 0.084) * smoothstep(0.925, 0.96, rim) * smoothstep(1.01, 0.96, rim);
      col = mix(col, vec3(0.55, 0.05, 0.03) * (0.4 + l), uHurt * smoothstep(0.2, 0.75, edge) * 0.8);
      col = mix(col, vec3(0.72, 0.82, 0.88), uFrost * smoothstep(0.15, 0.7, edge + (h(floor(vUv * 90.0)) - 0.5) * 0.1) * 0.8);
      // Triangular-PDF dithering removes 8-bit sky gradient banding while keeping radiation static legible.
      float dither = h(gl_FragCoord.xy + fract(uTime) * 19.0) + h(gl_FragCoord.xy * 1.37 + fract(uTime) * 31.0) - 1.0;
      col += dither * (0.0055 + uStatic * 0.11);
      if (uLids < 0.999) {
        vec2 e = c * 2.0;
        float open = uLids * 2.1;
        float top = open * (1.12 - 0.5 * e.x * e.x);
        float low = -open * (0.92 - 0.42 * e.x * e.x);
        float soft = 0.05 + 0.2 * uLids;
        float seen = smoothstep(top + soft, top - soft, e.y) * smoothstep(low - soft, low + soft, e.y) * smoothstep(0.0, 0.03, uLids);
        // Light comes warm through the edge of a lid.
        float edge = seen * (1.0 - seen) * 4.0;
        col = col * seen + vec3(0.16, 0.035, 0.012) * edge * smoothstep(0.0, 0.2, uLids) * (0.25 + l);
      }
      gl_FragColor = vec4(col * (1.0 - uFade), 1.0);
    }`,
};

/** The most one pixel may lend to the glow. The sun's disc is 56, so nothing drawn on purpose is dimmed. */
const BRIGHTEST = 64;
/** Past this a pixel is broken, or was averaged with one that is. */
const BROKEN = 1000;
/**
 * Picks out what glows. On some cards the stock filter turns a pixel that is not a number into the brightest one a
 * half float holds, and one of those whites out the picture. Here it lends nothing.
 */
const GLOWS = /* glsl */ `
  uniform sampler2D tDiffuse; uniform float luminosityThreshold; uniform float smoothWidth; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    c = all(lessThan(abs(c), vec3(${BROKEN.toFixed(1)}))) ? clamp(c, 0.0, ${BRIGHTEST.toFixed(1)}) : vec3(0.0);
    float a = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, luminance(c));
    gl_FragColor = vec4(c * a, a);
  }`;

export interface PostState {
  time: number;
  hurt: number;
  /** 0 clear, 1 black. */
  fade: number;
  visor: number;
  static: number;
  frost: number;
  /** How far the eyes are open, 1 for all the way, and how out of focus. */
  lids: number;
  blur: number;
}

/** The scene, bloom, tone mapping, then a grade on the finished picture. */
export class Post {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly grade: ShaderPass;
  private readonly output = new OutputPass();
  private readonly world: RenderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, samples: number) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples }));
    this.world = new RenderPass(scene, camera);
    // Selective HDR bloom: high threshold preserves crisp sunlit ice/interiors while letting true emissives halo.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.30, 0.46, 1.18);
    this.bloom.materialHighPassFilter.fragmentShader = GLOWS;
    this.grade = new ShaderPass(Grade);
    for (const p of [this.world, this.bloom, this.output, this.grade]) this.composer.addPass(p);
  }

  setSize(w: number, h: number, ratio: number): void {
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.bloom.setSize((w * ratio) / 2, (h * ratio) / 2);
    this.grade.uniforms.uAspect!.value = w / h;
  }

  set glow(v: number) {
    this.bloom.strength = 0.30 * v;
    this.bloom.enabled = v > 0;
  }

  render(s: PostState): void {
    const u = this.grade.uniforms;
    u.uTime!.value = s.time % 100;
    u.uHurt!.value = s.hurt;
    u.uFade!.value = s.fade;
    u.uVisor!.value = s.visor;
    u.uStatic!.value = s.static;
    u.uFrost!.value = s.frost;
    u.uLids!.value = s.lids;
    u.uBlur!.value = s.blur;
    this.composer.render();
  }

  dispose(): void {
    for (const p of [this.world, this.bloom, this.output, this.grade]) p.dispose();
    this.composer.dispose();
  }
}
