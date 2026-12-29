import { extractGpuRenderer, probeQualityPreset, type AdaptiveView, type QualityPresetId } from "@demos/quality";
import * as THREE from "three";
import type { Frame } from "./kit.ts";
import { Post, type Rush } from "./post.ts";
import type { Scenery } from "./scenery.ts";
import { Reflections } from "./sky.ts";

/** The renderer, the camera and the lens. It outlives the races, which come and go on it. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.12, 9000);
  readonly post: Post;
  /** Where the road runs to on the screen, 0 to 1. The lens keeps this point clear. */
  readonly centre = new THREE.Vector2(0.5, 0.52);
  /** Skips drawing, for scripts that only want time to pass. */
  idle = false;
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.5);
  private readonly fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.5);
  private scenery: Scenery | null = null;
  private reflections: Reflections | null = null;
  private old: { scenery: Scenery; reflections: Reflections | null } | null = null;
  private slide = 0;
  private scale = 1;
  private _quality: QualityPresetId = "ultra";
  private baseHaze = 0.001;

  constructor(canvas: HTMLCanvasElement, initialQuality?: QualityPresetId) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.info.autoReset = false;
    this._quality = initialQuality ?? probeQualityPreset("auto", extractGpuRenderer(this.renderer.getContext()), "ultra").preset;
    const isLite = this._quality === "mobile" || this._quality === "low";
    this.scene.add(this.sun, this.sun.target, this.fill, this.camera);
    this.post = new Post(this.renderer, this.scene, this.camera, isLite);
    this.applyQuality(this._quality);
    this.resize();
  }

  get quality(): QualityPresetId {
    return this._quality;
  }

  applyQuality(q: QualityPresetId): void {
    this._quality = q;
    const isLite = q === "mobile" || q === "low";
    this.camera.far = q === "mobile" ? 1200 : isLite ? 1800 : q === "medium" ? 5500 : 9000;
    this.camera.updateProjectionMatrix();
    this.post.setLite(isLite);
    if (this.scenery) {
      this.scenery.shared.uniforms.uHaze.value = this.baseHaze * (isLite ? 1.85 : q === "medium" ? 1.3 : 1.0);
    }
    this.resize();
  }

  applyAdaptive(view: AdaptiveView, pixelRatio: number): void {
    const isLite = this._quality === "mobile" || this._quality === "low";
    const baseFar = this._quality === "mobile" ? 1200 : isLite ? 1800 : this._quality === "medium" ? 5500 : 9000;
    const far = baseFar * view.farScale;
    if (Math.abs(this.camera.far - far) > 8) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
    this.post.setLite(isLite || view.postScale < 0.5);
    if (this.scenery) {
      const haze = isLite ? 1.85 : this._quality === "medium" ? 1.3 : 1.0;
      this.scenery.shared.uniforms.uHaze.value = this.baseHaze * haze * view.fogScale;
    }
    if (Math.abs(this.renderer.getPixelRatio() - pixelRatio) > 0.01) {
      this.renderer.setPixelRatio(pixelRatio);
      this.post.size(window.innerWidth || 1, window.innerHeight || 1);
    }
    this.renderer.shadowMap.enabled = view.shadowScale >= 0.75;
  }

  /**
   * Shows another world. The one before is thrown away only once the new one has been drawn, so that every shader
   * they share is still there to be used again.
   */
  enter(scenery: Scenery): void {
    if (scenery === this.scenery) return;
    this.sweep();
    if (this.scenery) {
      this.scenery.object.removeFromParent();
      this.old = { scenery: this.scenery, reflections: this.reflections };
    }
    this.scenery = scenery;
    this.baseHaze = scenery.shared.uniforms.uHaze.value;
    const isLite = this._quality === "mobile" || this._quality === "low";
    scenery.shared.uniforms.uHaze.value = this.baseHaze * (isLite ? 1.85 : this._quality === "medium" ? 1.3 : 1.0);
    this.scene.add(scenery.object);
    this.reflections = new Reflections(this.renderer, scenery.shared, this.scene, isLite);
  }

  private sweep(): void {
    this.old?.scenery.dispose();
    this.old?.reflections?.dispose();
    this.old = null;
  }

  /** Share of the window's own pixels to draw. */
  set resolution(share: number) {
    this.scale = share;
    this.resize();
  }

  resize(): void {
    const [w, h] = [window.innerWidth || 1, window.innerHeight || 1];
    const cap = this._quality === "mobile" ? 1.0 : this._quality === "low" ? 1.0 : this._quality === "medium" ? 1.35 : this._quality === "high" ? 1.75 : 2.0;
    this.renderer.setPixelRatio(Math.min(cap, Math.min(window.devicePixelRatio || 1, cap) * this.scale));
    this.post.size(w, h);
    this.camera.aspect = w / h;
    this.shift = this.slide;
  }

  /** Moves the picture to the right by a share of its width, to leave room for a panel. */
  set shift(share: number) {
    this.slide = share;
    const [w, h] = [window.innerWidth || 1, window.innerHeight || 1];
    if (Math.abs(share) < 0.001) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, -share * w, 0, w, h);
  }
  get shift(): number {
    return this.slide;
  }

  draw(f: Frame, rush: Rush): void {
    const { scenery } = this;
    if (!scenery || this.idle) return;
    this.renderer.info.reset();
    this.sun.color.copy(scenery.shared.colour("sun"));
    this.sun.position.copy(this.camera.position).addScaledVector(scenery.shared.uniforms.uSun.value, 100);
    this.sun.target.position.copy(this.camera.position);
    this.fill.color.copy(scenery.shared.colour("horizon"));
    this.fill.groundColor.copy(scenery.shared.colour("ground"));
    scenery.dust.height = this.renderer.domElement.height;
    scenery.shared.uniforms.uView.value.set(this.renderer.domElement.width || 1, this.renderer.domElement.height || 1);
    this.reflections?.update(f);
    this.post.update(f.dt, f.levels, rush, this.centre);
    this.post.draw(f.dt);
    this.sweep();
  }

  dispose(): void {
    this.sweep();
    this.reflections?.dispose();
    this.scenery?.dispose();
    this.scenery = null;
    this.post.dispose();
    this.renderer.dispose();
  }
}
