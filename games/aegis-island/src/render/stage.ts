import * as THREE from "three";
import { clamp01, damp, hash2, smoothstep } from "@demos/core";
import { CollisionWorld } from "../world/collision.ts";
import { biomeAt, terrainHeight } from "../world/sample.ts";
import { LAVA_LEVEL, SEA_LEVEL, type BiomeId, type World } from "../world/types.ts";
import type { Genome } from "../world/creatures.ts";
import { Climate } from "../world/weather.ts";
import type { Settings } from "../game/settings.ts";
import { CreatureMeshes } from "./creatures.ts";
import { Foliage, type FoliageQuality } from "./foliage.ts";
import { CELL_GLOW, CELL_SMOKE, CELL_SPARK, Fx } from "./fx.ts";
import { MaterialLibrary, patch, shared } from "./materials.ts";
import { ModelFactory } from "./models.ts";
import { PAL } from "./palette.ts";
import { Post } from "./post.ts";
import { Precipitation } from "./precipitation.ts";
import { Sky, type Tint } from "./sky.ts";
import { CaveMesh, Structures } from "./structures.ts";
import { Terrain, WorldTextures, createLavaLake, createOcean } from "./terrain.ts";

export type Quality = "low" | "medium" | "high";

/** Everything the renderer reads from the settings. `renderScale` already includes automatic scaling. */
export type GraphicsOptions = Settings;

interface Preset {
  texture: number;
  foliage: Omit<FoliageQuality, "shadows">;
  detail: number;
  shadowSize: number;
  shadowFar: number;
  maxRatio: number;
  samples: number;
  post: boolean;
  particles: number;
  view: number;
}

const PRESETS: Record<Quality, Preset> = {
  low: { texture: 256, foliage: { near: 14, mid: 46, far: 620, grass: 0 }, detail: 0.6, shadowSize: 1024, shadowFar: 90, maxRatio: 1, samples: 0, post: false, particles: 1400, view: 2400 },
  medium: { texture: 512, foliage: { near: 30, mid: 95, far: 1000, grass: 16000 }, detail: 1, shadowSize: 2048, shadowFar: 130, maxRatio: 1.25, samples: 2, post: true, particles: 3000, view: 3000 },
  high: { texture: 512, foliage: { near: 48, mid: 150, far: 1700, grass: 34000 }, detail: 1.5, shadowSize: 2048, shadowFar: 170, maxRatio: 1.75, samples: 4, post: true, particles: 5000, view: 3600 },
};

const TINTS: Record<BiomeId, Tint> = {
  city: { fog: new THREE.Color(0x8d9298), density: 1.15, ambient: 1 },
  volcano: { fog: new THREE.Color(0x6b4a3b), density: 1.9, ambient: 0.85 },
  rainforest: { fog: new THREE.Color(0x8fa596), density: 1.75, ambient: 1.05 },
  caves: { fog: new THREE.Color(0x9a978c), density: 1, ambient: 1 },
  coast: { fog: new THREE.Color(0xa9bcc2), density: 0.85, ambient: 1.05 },
};
const LIT = new THREE.Color();
const UNDERGROUND = new THREE.Color(0x0b1a1a);

const FLAME = [new THREE.Color(3.4, 1.0, 0.16), new THREE.Color(4.2, 1.7, 0.35), new THREE.Color(2.2, 0.45, 0.07)] as const;

/** Everything on screen for one island. Building a new island disposes this and makes another. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  /** The first-person weapon lives in its own scene so it never clips into walls. */
  readonly viewScene = new THREE.Scene();
  readonly viewCamera: THREE.PerspectiveCamera;
  readonly lib: MaterialLibrary;
  readonly models: ModelFactory;
  readonly fx: Fx;
  readonly creatures: CreatureMeshes;
  readonly sky: Sky;
  readonly climate: Climate;
  /** Shared clock in seconds when online, otherwise null and the island keeps its own time. */
  wall: number | null = null;
  /** Called for each lightning strike with its distance in metres. */
  onStrike: ((at: THREE.Vector3, distance: number) => void) | null = null;
  readonly world: World;
  readonly collision: CollisionWorld;
  readonly tint: Tint = { fog: new THREE.Color(0xa9bcc2), density: 1, ambient: 1 };
  biome: BiomeId = "coast";
  under = 0;
  hurt = 0;
  glitch = 0;
  submerged = 0;
  showView = true;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly preset: Preset;
  private readonly tex: WorldTextures;
  private readonly terrain: Terrain;
  private readonly ocean: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly lava: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly structures: Structures;
  private readonly caves: CaveMesh;
  private readonly foliage: Foliage;
  private readonly precipitation: Precipitation;
  private readonly pylonMats: THREE.Material[] = [];
  private readonly pylonMeshes: THREE.InstancedMesh[] = [];
  private readonly viewSun = new THREE.DirectionalLight(0xffffff, 2);
  private readonly viewFlash = new THREE.PointLight(0xffb060, 0, 2.4);
  private post: Post | null = null;
  private options: GraphicsOptions;
  private emitClock = 0;
  private sunlit = 1;
  private sunClock = 0;

  private constructor(renderer: THREE.WebGLRenderer, world: World, collision: CollisionWorld, options: GraphicsOptions, parts: { lib: MaterialLibrary; tex: WorldTextures; foliage: Foliage }) {
    this.renderer = renderer;
    this.world = world;
    this.collision = collision;
    this.options = options;
    this.preset = PRESETS[options.quality];
    this.lib = parts.lib;
    this.tex = parts.tex;
    this.foliage = parts.foliage;
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.12, this.preset.view);
    this.viewCamera = new THREE.PerspectiveCamera(options.weaponFov, 1, 0.01, 6);
    this.models = new ModelFactory(this.lib);
    this.creatures = new CreatureMeshes(this.lib, options.shadows);
    this.sky = new Sky(renderer, this.lib.noise);
    this.sky.addTo(this.scene);
    this.climate = new Climate(world.seed);
    this.terrain = new Terrain(world, this.tex, this.lib);
    this.ocean = createOcean(this.tex);
    this.lava = createLavaLake(world, this.lib);
    this.structures = new Structures(world, this.lib);
    this.caves = new CaveMesh(world, this.lib);
    this.fx = new Fx(this.lib, world.lights, shared.uTime, shared.uWind, this.preset.particles, this.models.hard);
    this.precipitation = new Precipitation(this.preset.particles / 3000);
    this.scene.add(this.creatures.group, this.precipitation.group, this.terrain.group, this.ocean, this.lava, this.structures.group, this.caves.group, this.foliage.group, this.fx.group);
    this.buildPylons();
    this.viewScene.add(this.viewCamera, this.viewSun, this.viewSun.target, this.viewFlash);
    this.viewFlash.position.set(0.1, -0.05, -0.9);
    if (this.preset.post) this.post = new Post(renderer, this.scene, this.camera, this.viewScene, this.viewCamera, this.preset.samples);
    shared.uCity.value.set(world.city.x, world.city.z, world.city.radius);
    shared.uPower.value = 1;
    this.apply(options);
  }

  static async create(renderer: THREE.WebGLRenderer, world: World, options: GraphicsOptions, progress: (f: number, label: string) => Promise<void>): Promise<Stage> {
    const preset = PRESETS[options.quality];
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92 * options.brightness;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.enabled = true;
    const aniso = Math.min(options.quality === "low" ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
    const lib = new MaterialLibrary(preset.texture, aniso);
    const names = ["jungle", "sand", "basalt", "concrete", "asphalt", "ash", "metal", "stone"] as const;
    for (const [i, n] of names.entries()) {
      await progress(i / 12, "Casting rock, steel and soil");
      lib.surface(n);
    }
    await progress(0.7, "Growing the rainforest");
    const tex = new WorldTextures(world);
    const foliage = await Foliage.create(world, tex, lib, renderer, { ...preset.foliage, shadows: options.shadows }, aniso);
    await progress(0.85, "Cutting the caves");
    const collision = new CollisionWorld(world);
    const stage = new Stage(renderer, world, collision, options, { lib, tex, foliage });
    await progress(0.95, "Compiling shaders");
    return stage;
  }

  private buildPylons(): void {
    const { body, eye } = this.models.pylonGeometry();
    const n = Math.max(1, this.world.pylons.length);
    const glow = patch(new THREE.MeshBasicMaterial({ color: PAL.aegis }), "pylon-eye", (s) => {
      s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "float sc = pow(0.5 + 0.5 * sin(vWPos.y * 0.9 - uTime * 4.0 + vWPos.x), 6.0); diffuseColor.rgb *= 0.8 + sc * (5.0 + uAlert * 6.0);");
    });
    this.pylonMats.push(glow);
    for (const [geo, mat] of [[body, this.models.hard], [eye, glow]] as const) {
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      this.world.pylons.forEach((p, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(hash2(i, 3, 1) * 6).setPosition(p.x, p.y, p.z)));
      mesh.castShadow = mat !== glow;
      mesh.receiveShadow = mat !== glow;
      mesh.computeBoundingSphere();
      this.pylonMeshes.push(mesh);
      this.scene.add(mesh);
    }
  }

  apply(options: GraphicsOptions): void {
    const o = options;
    this.options = o;
    this.sky.configureShadows(o.shadows, o.shadowDetail === "auto" ? this.preset.shadowSize : Number(o.shadowDetail), this.preset.shadowFar * o.shadowRange);
    this.renderer.toneMappingExposure = 0.92 * o.brightness;
    this.camera.far = this.preset.view * o.viewRange;
    this.viewCamera.fov = o.weaponFov;
    this.sky.flows = o.timeFlows;
    this.sky.daySeconds = o.dayLength * 60;
    this.sky.nightSeconds = o.nightLength * 60;
    this.sky.moon = o.moon;
    this.sky.nightLight = o.nightLight;
    this.sky.stars = o.stars;
    this.sky.brightFlash = o.flashes;
    this.sky.farthest = this.camera.far;
    const before = JSON.stringify(this.climate.rules);
    this.climate.rules = { mode: o.weather, pace: o.weatherPace, roughness: o.roughness, rainfall: o.rainfall, wind: o.wind, haze: o.haze, cloud: o.cloudCover, lightning: o.lightning, puddles: o.puddles };
    if (JSON.stringify(this.climate.rules) !== before) this.climate.settle();
    this.precipitation.density(o.particles);
    this.foliage.tune(o.treeRange, o.grass);
    this.fx.brightFlash = o.flashes;
    this.post?.configure(o);
    this.resize();
  }

  resize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, this.preset.maxRatio) * this.options.renderScale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = this.viewCamera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.updateProjectionMatrix();
    this.post?.setSize(w, h, ratio);
  }

  viewKick(k: number): void {
    this.viewFlash.intensity = k;
  }

  /** Relights, re-fogs and re-sorts the world around the camera. Call once per rendered frame. */
  update(dt: number, alert: number): void {
    const cam = this.camera.position;
    shared.uTime.value += dt;
    shared.uAlert.value = alert;
    this.biome = biomeAt(this.world, cam.x, cam.z);
    this.under = damp(this.under, this.collision.caveDepth(cam.x, cam.y, cam.z), 5, dt);
    if (this.under < 0.002) this.under = 0;
    const t = TINTS[this.biome];
    const k = 1 - Math.exp(-dt * 0.7);
    this.tint.fog.lerp(this.under > 0.4 ? UNDERGROUND : t.fog, this.under > 0.4 ? 1 - Math.exp(-dt * 4) : k);
    this.tint.density += (t.density - this.tint.density) * k;
    this.tint.ambient += (t.ambient - this.tint.ambient) * k;
    this.climate.update(dt, this.biome, this.wall);
    const w = this.climate.now;
    const open = 1 - this.under;
    shared.uWind.value.set(0.8, 0.45).multiplyScalar(w.wind);
    shared.uWet.value = this.climate.wet * open;
    shared.uRain.value = w.rain * open;
    const strike = this.climate.strike();
    if (strike && this.under < 0.9) {
      const at = new THREE.Vector3(cam.x + Math.cos(strike.angle) * strike.distance, 0, cam.z + Math.sin(strike.angle) * strike.distance);
      at.y = Math.max(SEA_LEVEL, terrainHeight(this.world.height, at.x, at.z));
      this.precipitation.strike(at, cam);
      this.onStrike?.(at, strike.distance);
    }
    this.submerged = cam.y < SEA_LEVEL - 0.05 && this.under < 0.1 ? 1 : 0;
    this.sky.update(dt, this.tint, this.under, this.scene, w, this.precipitation.flash);
    const wash = LIT.copy(this.sky.fog.color).multiplyScalar(0.9).addScalar(0.02 + 0.05 * (1 - this.sky.night));
    this.precipitation.update(dt, cam, this.submerged ? 0 : w.rain * open, this.submerged ? 0 : w.ash * open, wash, this.collision);
    if (this.submerged) {
      this.sky.fog.color.setRGB(0.02, 0.16, 0.18);
      this.sky.fog.density = 0.055;
    }
    this.fx.ambient = clamp01(1 - this.sky.night * 0.86) * (1 - this.under * 0.75) * (1 - w.cloud * 0.25);

    const deep = this.under > 0.93;
    this.terrain.group.visible = !deep;
    this.structures.group.visible = true;
    this.ocean.visible = !deep;
    this.lava.visible = !deep;
    this.caves.group.visible = this.world.mouths.some((m) => Math.hypot(m.x - cam.x, m.z - cam.z) < 160) || this.under > 0;
    this.terrain.update(cam, this.preset.detail * this.options.groundDetail);
    this.camera.updateMatrixWorld();
    this.foliage.update(this.camera, deep);
    this.ocean.position.x = Math.round(cam.x / 40) * 40;
    this.ocean.position.z = Math.round(cam.z / 40) * 40;

    this.sunClock -= dt;
    if (this.sunClock <= 0) {
      this.sunClock = 0.2;
      const d = this.sky.lightDir;
      this.sunTarget = this.collision.raycast(cam.x, cam.y, cam.z, d.x, d.y, d.z, 160) ? 0.12 : 1;
    }
    this.sunlit = damp(this.sunlit, this.sunTarget, 6, dt);
    this.viewSun.color.copy(this.sky.lightColor);
    this.viewSun.intensity = this.sky.light.intensity * this.sunlit + this.precipitation.flash * this.options.flashes * open * 2;
    this.viewSun.position.copy(this.sky.lightDir).transformDirection(this.camera.matrixWorldInverse).multiplyScalar(4);
    this.viewScene.environment = this.scene.environment;
    this.viewScene.environmentIntensity = Math.max(0.09, this.sky.envIntensity);
    this.viewScene.environmentRotation.setFromQuaternion(this.camera.quaternion.clone().invert());
    this.viewFlash.intensity *= Math.exp(-dt * 26);
    this.ambientEmitters(dt, cam);
    this.fx.update(dt, cam, this.collision);
  }

  private sunTarget = 1;
  private plumeReady = false;

  /** Volcano plume, falling ash, jungle motes and mist, cave dust and the odd wet drip. */
  private ambientEmitters(dt: number, cam: THREE.Vector3): void {
    this.emitClock += dt;
    if (this.emitClock < 0.05) return;
    const scale = (this.preset.particles / 3000) * this.options.particles;
    const v = this.world.volcano;
    const vd = Math.hypot(cam.x - v.x, cam.z - v.z);
    const amb = this.fx.ambient;
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    this.emitClock = 0;
    for (const f of this.world.lights) {
      if (!f.flame || Math.hypot(f.x - cam.x, f.z - cam.z) > 110) continue;
      const y = f.y - 0.75;
      for (let i = 0; i < 3; i++) this.fx.particle({ x: f.x + r(-0.22, 0.22), y: y + r(0, 0.12), z: f.z + r(-0.22, 0.22), vx: r(-0.15, 0.15), vy: r(0.7, 1.7), vz: r(-0.15, 0.15), life: r(0.35, 0.75), s0: r(0.4, 0.6), s1: 0.08, color: FLAME[i]!, add: 1, alpha: 0.7, cell: CELL_SMOKE, drag: 0.4 });
      if (Math.random() < 0.25) this.fx.particle({ x: f.x + r(-0.2, 0.2), y: y + 0.4, z: f.z + r(-0.2, 0.2), vx: r(-0.5, 0.5), vy: r(1.2, 2.8), vz: r(-0.5, 0.5), life: r(0.8, 1.8), s0: 0.035, s1: 0.01, color: FLAME[1]!, add: 1, cell: CELL_GLOW, drag: 0.4 });
      if (Math.random() < 0.18) this.fx.particle({ x: f.x, y: y + 1.1, z: f.z, vx: r(-0.2, 0.2), vy: r(0.9, 1.5), vz: r(-0.2, 0.2), life: r(3, 6), s0: 0.4, s1: 2.2, color: new THREE.Color(0x8a8680).multiplyScalar(0.12 + amb * 0.7), add: 0, alpha: 0.16, cell: CELL_SMOKE, drag: 0.1 });
    }
    const rate = 0.32 * scale + 0.1;
    const smoke = (age: number) => {
      const a = r(0, 6.28);
      const d = r(0, 34);
      const c = new THREE.Color(0x6d615a).multiplyScalar(0.12 + amb * r(0.5, 0.85)).add(new THREE.Color(0.012, 0.003, 0.001));
      this.fx.particle({ x: v.x + Math.cos(a) * d, y: LAVA_LEVEL + 12, z: v.z + Math.sin(a) * d, vx: r(-1, 1), vy: r(9, 15), vz: r(-1, 1), life: r(20, 30), s0: 24, s1: r(110, 190), color: c, add: 0, alpha: 0.4, cell: CELL_SMOKE, drag: 0.045, age });
    };
    if (!this.plumeReady) {
      this.plumeReady = true;
      for (let age = 26; age > 0; age -= 0.05 / rate) smoke(age);
    }
    if (this.under < 0.8 && Math.random() < rate) {
      smoke(0);
      const a = r(0, 6.28);
      const d = r(0, 30);
      if (vd > 160) this.fx.particle({ x: v.x + Math.cos(a) * d, y: LAVA_LEVEL + 10, z: v.z + Math.sin(a) * d, vy: r(8, 13), life: r(4, 7), s0: 26, s1: 50, color: new THREE.Color(0.55, 0.12, 0.03), add: 1, alpha: 0.2, cell: CELL_SMOKE, drag: 0.05 });
    }
    if (vd < 420 && this.under < 0.5) {
      const near = 1 - smoothstep(60, 420, vd);
      if (Math.random() < near * scale) this.fx.particle({ x: cam.x + r(-22, 22), y: cam.y + r(3, 12), z: cam.z + r(-22, 22), vx: r(-0.6, 0.6), vy: r(-1.3, -0.6), vz: r(-0.6, 0.6), life: r(5, 9), s0: 0.05, s1: 0.05, color: new THREE.Color(0xb5aca4).multiplyScalar(0.15 + amb * 0.7), add: 0, alpha: 0.75, cell: CELL_GLOW });
      if (vd < 170) for (let i = 0; i < 2; i++) this.fx.particle({ x: v.x + r(-56, 56), y: LAVA_LEVEL + 1, z: v.z + r(-56, 56), vx: r(-2, 2), vy: r(3, 9), vz: r(-2, 2), life: r(3, 7), s0: 0.16, s1: 0.03, color: new THREE.Color(8, 2.2, 0.4), add: 1, cell: CELL_GLOW, drag: 0.2 });
    }
    if (this.biome === "rainforest" && this.under < 0.1) {
      if (Math.random() < 0.5 * scale) this.fx.particle({ x: cam.x + r(-14, 14), y: cam.y + r(-1, 4), z: cam.z + r(-14, 14), vx: r(-0.3, 0.3), vy: r(-0.1, 0.25), vz: r(-0.3, 0.3), life: r(4, 8), s0: 0.03, s1: 0.03, color: new THREE.Color(1.6, 1.7, 0.8).multiplyScalar(0.25 + amb), add: 1, alpha: 0.6, cell: CELL_GLOW });
      if (Math.random() < 0.12 * scale) {
        const x = cam.x + r(-46, 46);
        const z = cam.z + r(-46, 46);
        this.fx.particle({ x, y: terrainHeight(this.world.height, x, z) + r(0.5, 2.5), z, vx: r(-0.2, 0.2), vz: r(-0.2, 0.2), life: r(8, 14), s0: 7, s1: 16, color: new THREE.Color(0xb7c6bb).multiplyScalar(0.12 + amb * 0.72), add: 0, alpha: 0.12, cell: CELL_SMOKE });
      }
    }
    if (this.under > 0.4 && Math.random() < 0.5) this.fx.particle({ x: cam.x + r(-9, 9), y: cam.y + r(-1, 3), z: cam.z + r(-9, 9), vx: r(-0.1, 0.1), vy: r(-0.12, 0.06), vz: r(-0.1, 0.1), life: r(4, 8), s0: 0.02, s1: 0.02, color: new THREE.Color(0.4, 1.1, 1), add: 1, alpha: 0.5, cell: CELL_GLOW });
    if (this.biome === "city" && Math.random() < 0.08) {
      const p = this.world.pylons[Math.floor(Math.random() * this.world.pylons.length)];
      if (p && Math.hypot(p.x - cam.x, p.z - cam.z) < 90) for (let i = 0; i < 6; i++) this.fx.particle({ x: p.x, y: p.y + r(8, 16), z: p.z, vx: r(-3, 3), vy: r(0, 3), vz: r(-3, 3), life: r(0.5, 1.2), s0: 0.05, s1: 0.02, color: new THREE.Color(9, 2.6, 1), add: 1, cell: CELL_SPARK, gravity: 9, drag: 0.6 });
    }
  }

  portrait(g: Genome, w: number, h: number): HTMLCanvasElement {
    return this.creatures.portrait(this.renderer, g, w, h, this.sky.environment);
  }

  render(): void {
    if (this.post) this.post.render({ time: shared.uTime.value, hurt: this.hurt, glitch: this.glitch, water: this.submerged }, this.showView);
    else {
      const r = this.renderer;
      r.autoClear = true;
      r.render(this.scene, this.camera);
      if (this.showView) {
        r.autoClear = false;
        r.clearDepth();
        r.render(this.viewScene, this.viewCamera);
        r.autoClear = true;
      }
    }
  }

  dispose(): void {
    this.post?.dispose();
    this.terrain.dispose();
    this.tex.dispose();
    for (const m of [this.ocean, this.lava]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.structures.dispose();
    this.caves.dispose();
    this.foliage.dispose();
    this.precipitation.dispose();
    this.creatures.dispose();
    this.fx.dispose();
    for (const m of this.pylonMeshes) m.dispose();
    for (const m of this.pylonMats) m.dispose();
    this.models.dispose();
    this.sky.dispose();
    this.lib.dispose();
    this.scene.clear();
    this.viewScene.clear();
  }
}
