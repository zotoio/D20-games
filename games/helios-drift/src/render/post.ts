import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const Grade = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 }, uFade: { value: 0 }, uVisor: { value: 0 }, uStatic: { value: 0 }, uFrost: { value: 0 }, uAspect: { value: 1.7 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uHurt; uniform float uFade; uniform float uVisor; uniform float uStatic; uniform float uFrost; uniform float uAspect;
    varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 uv = vUv;
      uv.x += uStatic * (h(vec2(floor(vUv.y * 120.0), floor(uTime * 20.0))) - 0.5) * 0.02;
      vec2 ca = c * r2 * (0.004 + uHurt * 0.03 + uStatic * 0.03 + uFrost * 0.03);
      vec3 col = vec3(texture2D(tDiffuse, uv + ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - ca).b);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // Cool shadows, warm highlights, a gentle contrast curve.
      col += mix(vec3(-0.006, 0.001, 0.010), vec3(0.012, 0.004, -0.012), smoothstep(0.08, 0.8, l));
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.14);
      float edge = length(c * vec2(uAspect * 0.62, 1.0));
      col *= mix(1.0 - 0.2, 1.0, smoothstep(0.88, 0.24, edge));
      // The rim of a helmet.
      vec2 q = abs(c) * vec2(2.0, 2.0);
      float rim = pow(pow(q.x, 5.0) + pow(q.y, 5.0), 0.2);
      col *= 1.0 - uVisor * smoothstep(0.93, 1.06, rim) * 0.92;
      col += uVisor * vec3(0.03, 0.035, 0.04) * smoothstep(0.9, 0.95, rim) * smoothstep(1.0, 0.95, rim);
      col = mix(col, vec3(0.55, 0.05, 0.03) * (0.4 + l), uHurt * smoothstep(0.2, 0.75, edge) * 0.8);
      col = mix(col, vec3(0.72, 0.82, 0.88), uFrost * smoothstep(0.15, 0.7, edge + (h(floor(vUv * 90.0)) - 0.5) * 0.1) * 0.8);
      col += (h(vUv * 917.0 + fract(uTime) * 13.0) - 0.5) * (0.018 + uStatic * 0.3);
      gl_FragColor = vec4(col * (1.0 - uFade), 1.0);
    }`,
};

export interface PostState {
  time: number;
  hurt: number;
  /** 0 clear, 1 black. */
  fade: number;
  visor: number;
  static: number;
  frost: number;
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
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.4, 0.62, 1);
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
    this.bloom.strength = 0.4 * v;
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
    this.composer.render();
  }

  dispose(): void {
    for (const p of [this.world, this.bloom, this.output, this.grade]) p.dispose();
    this.composer.dispose();
  }
}
