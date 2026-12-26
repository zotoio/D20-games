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
  private scale = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.info.autoReset = false;
    this.scene.add(this.sun, this.sun.target, this.fill, this.camera);
    this.post = new Post(this.renderer, this.scene, this.camera);
    this.resize();
  }

  enter(scenery: Scenery): void {
    this.leave();
    this.scenery = scenery;
    this.scene.add(scenery.object);
    this.reflections = new Reflections(this.renderer, scenery.shared, this.scene);
  }

  leave(): void {
    this.reflections?.dispose();
    this.reflections = null;
    this.scenery?.dispose();
    this.scenery = null;
  }

  /** Share of the window's own pixels to draw. */
  set resolution(share: number) {
    this.scale = share;
    this.resize();
  }

  resize(): void {
    const [w, h] = [window.innerWidth || 1, window.innerHeight || 1];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.scale);
    this.post.size(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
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
    this.reflections?.update(f);
    this.post.update(f.dt, f.levels, rush, this.centre);
    this.post.draw(f.dt);
  }

  dispose(): void {
    this.leave();
    this.post.dispose();
    this.renderer.dispose();
  }
}
