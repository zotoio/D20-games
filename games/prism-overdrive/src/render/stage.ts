import type { AdaptiveView, QualityPresetId } from "@demos/quality";
import * as THREE from "three";
import { prismFar, prismHaze, prismLite } from "./tune.ts";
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
  quality: QualityPresetId = "ultra";
  private governedRatio = 1;
  private baseHaze = 0.001;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.info.autoReset = false;
    this.scene.add(this.sun, this.sun.target, this.fill, this.camera);
    this.post = new Post(this.renderer, this.scene, this.camera);
    this.resize();
  }

  applyAdaptive(preset: QualityPresetId, view: AdaptiveView, pixelRatio: number): void {
    this.quality = preset;
    this.governedRatio = pixelRatio;
    this.camera.far = prismFar(preset, view.farScale);
    this.camera.updateProjectionMatrix();
    this.post.setLite(prismLite(preset) || view.postScale < 0.5);
    this.reflections?.setLite(prismLite(preset));
    if (this.scenery) this.scenery.shared.uniforms.uHaze.value = this.baseHaze * prismHaze(preset, view.fogScale);
    this.resize();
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
    scenery.shared.uniforms.uHaze.value = this.baseHaze * prismHaze(this.quality, 1);
    this.scene.add(scenery.object);
    this.reflections = new Reflections(this.renderer, scenery.shared, this.scene, prismLite(this.quality));
  }

  async warmup(): Promise<void> {
    const hidden = this.revealHidden();
    this.reflections?.bake();
    const renderer = this.renderer as THREE.WebGLRenderer & {
      compileAsync?: (scene: THREE.Scene, camera: THREE.Camera) => Promise<unknown>;
    };
    if (typeof renderer.compileAsync === "function") await renderer.compileAsync(this.scene, this.camera);
    else renderer.compile(this.scene, this.camera);
    this.post.draw(0);
    this.restoreHidden(hidden);
  }

  compileNow(): void {
    const hidden = this.revealHidden();
    this.reflections?.bake();
    this.renderer.compile(this.scene, this.camera);
    this.post.draw(0);
    this.restoreHidden(hidden);
  }

  /** Hidden rift, echo and portal meshes still need their programs before the first time they draw. */
  private revealHidden(): THREE.Object3D[] {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((object) => {
      if (!object.visible) {
        hidden.push(object);
        object.visible = true;
      }
    });
    return hidden;
  }

  private restoreHidden(hidden: THREE.Object3D[]): void {
    for (const object of hidden) object.visible = false;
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
    this.renderer.setPixelRatio(this.governedRatio || Math.min(window.devicePixelRatio || 1, 2) * this.scale);
    this.renderer.setSize(w, h, false);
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
