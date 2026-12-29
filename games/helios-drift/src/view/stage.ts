import { clamp01, damp, lerp, smoothstep } from "@demos/core";
import { extractGpuRenderer, probeQualityPreset, type AdaptiveView, type QualityPresetId } from "@demos/quality";
import * as THREE from "three";
import { QUALITY, type Settings } from "../content/settings.ts";
import type { Game } from "../game/game.ts";
import { setAir, shared, sunAtHeight } from "../render/air.ts";
import { Library } from "../render/materials.ts";
import { Post, type PostState } from "../render/post.ts";
import { Surroundings } from "../render/sky.ts";

const SUN = new THREE.Color(1, 0.93, 0.83);
const sun = new THREE.Vector3();
const c1 = new THREE.Color();
const c2 = new THREE.Color();
const v = new THREE.Vector3();
const invCamQ = new THREE.Quaternion();

/** The renderer, the camera and the lights. Everything else hangs its meshes on `scene`. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 2e6);
  readonly vmScene = new THREE.Scene();
  readonly vmCamera = new THREE.PerspectiveCamera(62, 16 / 9, 0.02, 10);
  private readonly vmSun = new THREE.DirectionalLight(0xffffff, 2.2);
  private readonly vmSky = new THREE.HemisphereLight(0xaac8e8, 0x2a2f3a, 0.85);
  private readonly vmRim = new THREE.DirectionalLight(0x7ad4ff, 0.75);
  readonly lib: Library;
  readonly surroundings: Surroundings;
  readonly sun = new THREE.DirectionalLight(0xffffff, 0);
  readonly sky = new THREE.HemisphereLight(0xffffff, 0x000000, 0);
  readonly lamp = new THREE.SpotLight(0xfff0d8, 0, 160, 0.52, 0.55, 1.6);
  private readonly sparks: { light: THREE.PointLight; power: number; fade: number }[] = [];
  private spark = 0;
  private post: Post;
  quality: QualityPresetId;
  private width = 1;
  private height = 1;
  private ratio = 1;
  /** Scales the resolution when frames take too long. */
  scale = 1;
  /** Governor pixel ratio. When set, resize uses this instead of the quality cap. */
  drawRatio = 0;
  adaptiveFarScale = 1;
  adaptiveLodBias = 1;
  private envAge = 1e9;
  private readonly envWas = { up: new THREE.Vector3(), sun: new THREE.Vector3(), day: -1, space: -1 };
  private exposure = 1;
  /** 0 night to 1 day where the player is, and 0 on the ground to 1 in space. */
  day = 1;
  space = 1;
  /** Skips drawing, for tests that only need time to pass. */
  idle = false;

  constructor(canvas: HTMLCanvasElement, settings: Settings) {
    this.renderer = new THREE.WebGLRenderer({ canvas, logarithmicDepthBuffer: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The post chain draws several times a frame, and the counts should cover all of it.
    this.renderer.info.autoReset = false;
    this.quality = probeQualityPreset(settings.quality, extractGpuRenderer(this.renderer.getContext()), "ultra").preset;
    this.lib = new Library(this.quality === "low" || this.quality === "mobile" ? 256 : 512);
    this.syncAirAndAniso();
    this.surroundings = new Surroundings(this.renderer);
    for (const m of [this.lib.wall, this.lib.fitting, this.lib.suit, this.lib.glass, this.lib.mfdGlass]) {
      m.envMap = this.surroundings.cabin;
    }
    this.sun.shadow.bias = -0.00025;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 2.2;
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 0, 2);
      this.sparks.push({ light, power: 0, fade: 1 });
    }
    this.clear();
    this.vmSun.position.set(1.8, 2.2, 1.4);
    this.vmRim.position.set(-2.0, 1.2, -1.6);
    this.vmScene.add(this.vmSun, this.vmSky, this.vmRim);
    this.post = this.makePost();
    this.shadows();
  }

  /** Empties the scene down to the lights. */
  clear(): void {
    this.scene.clear();
    this.scene.add(this.sun, this.sun.target, this.sky, this.lamp, this.lamp.target, ...this.sparks.map((s) => s.light));
  }

  private syncAirAndAniso(): void {
    const q = QUALITY[this.quality];
    shared.uAirSteps.value = this.quality === "mobile" ? 5 : q.postLite ? 7 : 14;
    const cap = q.postLite ? 2 : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const clampTex = (t: THREE.Texture | null | undefined) => {
      if (!t || t.anisotropy <= cap) return;
      t.anisotropy = cap;
      t.needsUpdate = true;
    };
    clampTex(this.lib.noise);
    for (const t of Object.values(this.lib.surfaces)) clampTex(t);
  }

  private makePost(): Post {
    const q = QUALITY[this.quality];
    return new Post(this.renderer, this.scene, this.camera, q.samples, this.vmScene, this.vmCamera, q.postLite);
  }

  private shadows(): void {
    const size = QUALITY[this.quality].shadow;
    this.renderer.shadowMap.enabled = size > 0;
    this.sun.castShadow = size > 0;
    if (size > 0 && this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  apply(s: Settings): void {
    const nextQ = probeQualityPreset(s.quality, extractGpuRenderer(this.renderer.getContext()), "ultra").preset;
    if (nextQ !== this.quality) {
      this.quality = nextQ;
      this.syncAirAndAniso();
      this.shadows();
      this.post.dispose();
      this.post = this.makePost();
      this.resize(this.width, this.height, this.ratio);
      this.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) (m as THREE.Material).needsUpdate = true;
      });
    }
    this.post.glow = QUALITY[this.quality].postLite ? 0 : s.bloom;
  }

  applyAdaptive(view: AdaptiveView, pixelRatio?: number): void {
    this.adaptiveFarScale = view.farScale;
    this.adaptiveLodBias = view.lodBias;
    this.scale = view.resolutionScale;
    if (pixelRatio !== undefined && pixelRatio > 0) this.drawRatio = pixelRatio;
    this.post.glow = QUALITY[this.quality].postLite || view.postScale < 0.5 ? 0 : this.post.glow;
    const shadowsOn = QUALITY[this.quality].shadow > 0 && view.shadowScale >= 0.75;
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sun.castShadow = shadowsOn;
  }

  resize(w: number, h: number, device: number): void {
    this.width = w;
    this.height = h;
    this.ratio = device;
    const r =
      this.drawRatio > 0
        ? this.drawRatio
        : Math.min(QUALITY[this.quality].ratio, Math.min(device, QUALITY[this.quality].ratio) * this.scale);
    this.renderer.setPixelRatio(r);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, r);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vmCamera.aspect = w / h;
    this.vmCamera.fov = w / Math.max(1, h) < 0.85 ? 74 : w / Math.max(1, h) < 1.2 ? 68 : 62;
    this.vmCamera.updateProjectionMatrix();
  }

  /** Pixels a metre covers one metre away. */
  get pixels(): number {
    return (this.height * this.renderer.getPixelRatio()) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }
  get pixelRatio(): number {
    return this.renderer.getPixelRatio();
  }

  /** Tells the shaders about a new place. */
  enter(game: Game): void {
    const { planet, biome } = game.place;
    setAir(planet && biome ? { radius: planet.radius, ...biome.air } : null);
    this.envAge = 1e9;
    for (const s of this.sparks) s.power = 0;
  }

  flash(pos: { x: number; y: number; z: number }, color: number, power: number, reach: number, fade: number): void {
    const s = this.sparks[(this.spark = (this.spark + 1) % this.sparks.length)]!;
    s.light.position.set(pos.x, pos.y, pos.z);
    s.light.color.set(color);
    s.light.distance = reach;
    s.power = power;
    s.fade = fade;
  }

  /**
   * Sun, sky and lamp for where the player is. `inside` narrows the shadow to the ship. `reach` is half the width of
   * the ground that gets shadows.
   */
  light(game: Game, dt: number, focus: THREE.Vector3, reach: number, inside: boolean, bolt: number): void {
    const { place, state } = game;
    const s = place.sun(state.time);
    sun.set(s.x, s.y, s.z);
    shared.uSun.value.copy(sun);
    shared.uSunColor.value.copy(SUN);
    shared.uTime.value = state.played;
    const planet = place.planet;
    const h = planet ? this.camera.position.length() - planet.radius : 1e9;
    const { up } = game;
    const c = up.dot(sun);
    sunAtHeight(h, c, c1);
    const strength = 3.5;
    this.sun.color.copy(c1).multiply(SUN);
    this.sun.intensity = strength;
    const { biome } = place;
    const thick = biome && planet ? clamp01(Math.sqrt(biome.air.density)) : 0;
    this.space = planet ? smoothstep(0, biome!.air.scale * 5, h) : 1;
    this.day = planet ? smoothstep(-0.22, 0.24, c) : 1;

    // Shadows cover a box round the focus, moved a whole texel at a time so their edges hold still.
    if (this.sun.castShadow) {
      const cam = this.sun.shadow.camera;
      if (cam.right !== reach) {
        cam.left = cam.bottom = -reach;
        cam.right = cam.top = reach;
        cam.near = 1;
        cam.far = reach * 8 + 400;
        cam.updateProjectionMatrix();
      }
      const texel = (reach * 2) / this.sun.shadow.mapSize.x;
      this.sun.shadow.normalBias = inside ? 0.02 : Math.max(0.03, texel * 1.4);
      const side = v.crossVectors(sun, Math.abs(sun.y) > 0.9 ? THREE.Object3D.DEFAULT_UP.clone().set(1, 0, 0) : THREE.Object3D.DEFAULT_UP).normalize().clone();
      const top = v.crossVectors(side, sun).clone();
      const a = Math.round(focus.dot(side) / texel) * texel - focus.dot(side);
      const b = Math.round(focus.dot(top) / texel) * texel - focus.dot(top);
      this.sun.target.position.copy(focus).addScaledVector(side, a).addScaledVector(top, b);
    } else this.sun.target.position.copy(focus);
    this.sun.position.copy(this.sun.target.position).addScaledVector(sun, reach * 4 + 200);

    const low = 1 - this.space;
    const scatter = c2.set(biome?.air.scatter ?? 0x20242c);
    const m = Math.max(scatter.r, scatter.g, scatter.b, 0.001);
    this.sky.position.copy(up);
    this.sky.color.copy(scatter).multiplyScalar(1 / m).lerp(SUN, 0.3);
    this.sky.groundColor.set(biome?.ground.mid ?? 0x30343a).multiplyScalar(0.8);
    this.sky.intensity = lerp(0.17, (0.12 + 0.9 * thick) * this.day + 0.26, low) + bolt * 3 * low;

    for (const p of this.sparks) {
      p.power *= Math.exp(-dt * p.fade);
      p.light.intensity = p.power < 0.05 ? 0 : p.power;
    }

    // What the eye has got used to: brighter pictures in the dark, a little darker in full sun.
    const want = inside ? 1.06 : planet ? lerp(1.88, 0.98, clamp01(this.day * 1.2) * (0.6 + 0.4 * c1.g)) : 1.06;
    this.exposure = damp(this.exposure, want, 1.6, dt);
    this.renderer.toneMappingExposure = this.exposure;

    // Sync viewmodel lighting direction & color to world sun/sky so the EVA suit & tools stay grounded in-place
    this.vmSun.color.copy(this.sun.color);
    this.vmSun.intensity = Math.max(1.2, Math.min(3.2, this.sun.intensity * 0.82));
    const camInvQ = v.copy(sun).applyQuaternion(invCamQ.copy(this.camera.quaternion).invert());
    this.vmSun.position.set(camInvQ.x * 2.5 + 0.6, Math.max(0.6, camInvQ.y * 2.5 + 0.8), camInvQ.z * 2.5 + 0.5);
    this.vmSky.color.copy(this.sky.color);
    this.vmSky.groundColor.copy(this.sky.groundColor);
    this.vmSky.intensity = Math.max(0.65, this.sky.intensity * 1.15);
    this.vmScene.environment = this.scene.environment;

    this.envAge += dt;
    const w = this.envWas;
    const envHold = QUALITY[this.quality].postLite ? 2.4 : 0.8;
    if (this.envAge > envHold && (this.envAge > 1e8 || w.up.dot(up) < 0.995 || w.sun.dot(sun) < 0.997 || Math.abs(w.day - this.day) > 0.05 || Math.abs(w.space - this.space) > 0.12)) {
      this.envAge = 0;
      w.up.copy(up);
      w.sun.copy(sun);
      w.day = this.day;
      w.space = this.space;
      const air = low * thick * this.day;
      const topColor = scatter.clone().multiplyScalar((0.68 * air) / m).addScalar(0.025);
      const edge = new THREE.Color(biome?.air.glow ?? 0x1c2838).multiplyScalar(Math.max(0.88 * air, planet ? 0.24 * this.day : 0.06)).addScalar(0.03);
      const ground = new THREE.Color(planet ? biome!.ground.mid : 0x0b0e14).multiplyScalar(planet ? 0.56 * this.day + 0.04 : 1);
      const cloud = planet && biome?.clouds ? clamp01(biome.clouds.cover) : 0;
      this.scene.environment = this.surroundings.render({
        up,
        sun,
        sunColor: this.sun.color.clone(),
        top: topColor,
        edge,
        ground,
        space: this.space,
        day: this.day,
        cloud,
      });
    }
  }

  render(s: PostState): void {
    if (this.idle) return;
    this.renderer.info.reset();
    this.post.render(s);
  }

  dispose(): void {
    this.post.dispose();
    this.surroundings.dispose();
    this.lib.dispose();
    this.sun.shadow.map?.dispose();
    this.sun.dispose();
    this.renderer.dispose();
  }
}
