import type { QualityBudget } from "@demos/quality";
import * as THREE from "three";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const SsaoShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 40 },
    resolution: { value: new THREE.Vector2(1, 1) },
    intensity: { value: 0.55 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform vec2 resolution;
    uniform float intensity;
    varying vec2 vUv;
    float linearDepth(vec2 uv) {
      float z = texture2D(tDepth, uv).x;
      float ndc = z * 2.0 - 1.0;
      return (2.0 * cameraNear * cameraFar) / (cameraFar + cameraNear - ndc * (cameraFar - cameraNear));
    }
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float depth = linearDepth(vUv);
      float occ = 0.0;
      vec2 texel = 1.0 / resolution;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.785398;
        vec2 o = vec2(cos(a), sin(a)) * texel * 3.2;
        float sampleDepth = linearDepth(vUv + o);
        occ += clamp((depth - sampleDepth) * 8.0, 0.0, 1.0);
      }
      occ = clamp(1.0 - (occ / 8.0) * intensity, 0.62, 1.0);
      gl_FragColor = vec4(color.rgb * occ, color.a);
    }
  `,
};

export class FacetfallPost {
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private bokeh: BokehPass | null = null;
  private ssao: ShaderPass | null = null;
  private depthTarget: THREE.WebGLRenderTarget | null = null;
  enabled = false;

  resize(width: number, height: number, pixelRatio: number): void {
    const w = Math.max(1, Math.floor(width * pixelRatio));
    const h = Math.max(1, Math.floor(height * pixelRatio));
    this.composer?.setSize(w, h);
    this.bloom?.setSize(w, h);
    this.depthTarget?.setSize(w, h);
    if (this.ssao) this.ssao.uniforms.resolution.value.set(w, h);
  }

  configure(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    budget: QualityBudget,
    width: number,
    height: number,
  ): void {
    this.dispose();
    const ultra = budget.id === "ultra" || budget.id === "high";
    this.enabled = budget.postEnabled && ultra;
    const useSsao = true;
    if (!this.enabled) return;
    const pixelRatio = renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(width * pixelRatio));
    const h = Math.max(1, Math.floor(height * pixelRatio));
    this.depthTarget = new THREE.WebGLRenderTarget(w, h);
    this.depthTarget.depthTexture = new THREE.DepthTexture(w, h);
    this.depthTarget.depthTexture.type = THREE.UnsignedIntType;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    if (useSsao) {
      this.ssao = new ShaderPass(SsaoShader);
      this.ssao.uniforms.tDepth.value = this.depthTarget.depthTexture;
      this.ssao.uniforms.cameraNear.value = camera.near;
      this.ssao.uniforms.cameraFar.value = camera.far;
      this.ssao.uniforms.resolution.value.set(w, h);
      this.ssao.uniforms.intensity.value = budget.id === "ultra" ? 0.42 : 0.28;
      this.composer.addPass(this.ssao);
    }
    if (budget.bloomEnabled) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), budget.id === "ultra" ? 0.22 : 0.08, 0.22, 0.78);
      this.composer.addPass(this.bloom);
    }
    if (budget.id === "ultra") {
      this.bokeh = new BokehPass(scene, camera, { focus: 2.9, aperture: 0.00012, maxblur: 0.008 });
      this.composer.addPass(this.bokeh);
    }
    this.composer.addPass(new OutputPass());
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.enabled || !this.composer) {
      renderer.render(scene, camera);
      return;
    }
    if (this.depthTarget) {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(this.depthTarget);
      renderer.render(scene, camera);
      renderer.setRenderTarget(prev);
    }
    this.composer.render();
  }

  dispose(): void {
    this.composer?.dispose();
    this.depthTarget?.dispose();
    this.composer = null;
    this.bloom = null;
    this.bokeh = null;
    this.ssao = null;
    this.depthTarget = null;
    this.enabled = false;
  }
}
