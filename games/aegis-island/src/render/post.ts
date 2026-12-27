import * as THREE from "three";
import { CINEMATIC_GRADE_GLSL, nanSafeBloomHighPass } from "@demos/render";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const Grade = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uHurt: { value: 0 },
    uGlitch: { value: 0 },
    uWater: { value: 0 },
    uAspect: { value: 1.7 },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uSat: { value: 1 },
    uContrast: { value: 1 },
    uGrain: { value: 1 },
    uEdge: { value: 1 },
    uFringe: { value: 1 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uHurt; uniform float uGlitch; uniform float uWater; uniform float uAspect;
    uniform vec2 uTexel;
    uniform float uSat; uniform float uContrast; uniform float uGrain; uniform float uEdge; uniform float uFringe;
    varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    ${CINEMATIC_GRADE_GLSL}
    void main() {
      vec2 c = vUv - 0.5;
      vec2 uv = vUv;
      uv += uWater * 0.004 * vec2(sin(vUv.y * 22.0 + uTime * 2.3), cos(vUv.x * 18.0 + uTime * 1.9));
      float row = floor(vUv.y * 90.0);
      uv.x += uGlitch * (h(vec2(row, floor(uTime * 24.0))) - 0.5) * 0.05 * step(0.6, h(vec2(row * 0.3, floor(uTime * 12.0))));
      float r2 = dot(c, c);
      vec2 ca = c * r2 * (0.0045 * uFringe + uHurt * 0.03 + uGlitch * 0.05);
      vec3 col = vec3(texture2D(tDiffuse, uv + ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - ca).b);
      col = applyClarity(tDiffuse, uv, col, uTexel * 1.35, 0.24);
      col = cinematicToneBalance(col, 1.08 * uSat, 1.04 * uContrast, vec3(-0.009, 0.003, 0.015), vec3(0.018, 0.007, -0.013), 0.18);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, col * vec3(0.45, 0.86, 0.9), uWater);
      float v = smoothstep(0.88, 0.24, length(c * vec2(uAspect * 0.62, 1.0)));
      col *= mix(1.0 - 0.18 * uEdge, 1.0, v);
      col = mix(col, vec3(0.62, 0.05, 0.02) * (0.4 + l), uHurt * (1.0 - v) * 0.85);
      col += (h(vUv * 917.0 + fract(uTime) * 13.0) - 0.5) * 0.016 * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export interface PictureOptions {
  saturation: number;
  contrast: number;
  grain: number;
  edgeDark: number;
  fringe: number;
  bloom: number;
}

export interface PostState {
  time: number;
  hurt: number;
  glitch: number;
  water: number;
}

/** World pass, viewmodel pass with its own depth, bloom, tone mapping, then a display-space grade. */
export class Post {
  readonly composer: EffectComposer;
  private readonly world: RenderPass;
  private readonly view: RenderPass;
  private readonly bloom: UnrealBloomPass;
  private readonly grade: ShaderPass;
  private readonly output = new OutputPass();

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, viewScene: THREE.Scene, viewCamera: THREE.Camera, samples: number) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples });
    this.composer = new EffectComposer(renderer, target);
    this.world = new RenderPass(scene, camera);
    this.view = new RenderPass(viewScene, viewCamera);
    this.view.clear = false;
    this.view.clearDepth = true;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.34, 0.52, 1.12);
    this.bloom.materialHighPassFilter.fragmentShader = nanSafeBloomHighPass(48, 1000);
    this.grade = new ShaderPass(Grade);
    for (const p of [this.world, this.view, this.bloom, this.output, this.grade]) this.composer.addPass(p);
  }

  setSize(w: number, h: number, ratio: number): void {
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.bloom.setSize((w * ratio) / 2, (h * ratio) / 2);
    this.grade.uniforms.uAspect!.value = w / h;
    (this.grade.uniforms.uTexel!.value as THREE.Vector2).set(1 / Math.max(1, w * ratio), 1 / Math.max(1, h * ratio));
  }

  configure(o: PictureOptions): void {
    const u = this.grade.uniforms;
    u.uSat!.value = o.saturation;
    u.uContrast!.value = o.contrast;
    u.uGrain!.value = o.grain;
    u.uEdge!.value = o.edgeDark;
    u.uFringe!.value = o.fringe;
    this.bloom.strength = 0.36 * o.bloom;
    this.bloom.enabled = o.bloom > 0;
  }

  render(s: PostState, showView: boolean): void {
    this.view.enabled = showView;
    const u = this.grade.uniforms;
    u.uTime!.value = s.time % 100;
    u.uHurt!.value = s.hurt;
    u.uGlitch!.value = s.glitch;
    u.uWater!.value = s.water;
    this.composer.render();
  }

  dispose(): void {
    for (const p of [this.world, this.view, this.bloom, this.output, this.grade]) p.dispose();
    this.composer.dispose();
  }
}
