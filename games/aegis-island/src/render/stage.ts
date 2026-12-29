import * as THREE from "three";
import { clamp01, damp, hash2 } from "@demos/core";
import { extractGpuRenderer, probeQualityPreset, type AdaptiveView } from "@demos/quality";
import { BIOMES, BIOME_IDS, type BiomeId } from "../content/biomes.ts";
import type { Settings } from "../content/settings/index.ts";
import type { Genome } from "../world/breeding.ts";
import { CollisionWorld } from "../world/collision.ts";
import { biomeAt, terrainHeight } from "../world/sample.ts";
import { LAVA_LEVEL, SEA_LEVEL, type World } from "../world/types.ts";
import { Climate } from "../world/weather.ts";
import { Ambience } from "./ambience.ts";
import { Atmosphere } from "./atmosphere.ts";
import { CityAudio } from "./city-audio.ts";
import { CityCrowd } from "./city-crowd.ts";
import { CityFires } from "./city-fires.ts";
import { CityLiving, preloadCityKitAssets } from "./city-living.ts";
import { CreatureMeshes } from "./creatures/index.ts";
import { Dressing } from "./dressing.ts";
import { Foliage, type FoliageQuality } from "./foliage.ts";
import { Fx } from "./fx.ts";
import { MaterialLibrary, patch, shared } from "./materials.ts";
import { configureGlbDecoders, publicAssetUrl } from "@demos/render";
import { preloadHeroAssets } from "./models/heroes.ts";
import { preloadHumanGlb } from "./models/human.ts";
import { ModelFactory } from "./models/index.ts";
import { PAL } from "./palette.ts";
import { Post } from "./post.ts";
import { Precipitation } from "./precipitation.ts";
import { Sky, type Tint } from "./sky.ts";
import { CaveMesh, Structures } from "./structures.ts";
import { Terrain, WorldTextures, createLavaLake, createOcean } from "./terrain.ts";

export type Quality = "mobile" | "low" | "medium" | "high" | "ultra";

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
  atmosphere: boolean;
  dressing: number;
  aniso: number;
  npcLodDistance: number;
  pbrTier: "low" | "medium" | "high" | "ultra";
}

const PRESETS: Record<Quality, Preset> = {
  mobile: { texture: 256, foliage: { near: 14, mid: 36, far: 480, grass: 9000 }, detail: 0.55, shadowSize: 512, shadowFar: 62, maxRatio: 1.5, samples: 0, post: false, particles: 1400, view: 1150, atmosphere: false, dressing: 0.38, aniso: 2, npcLodDistance: 14, pbrTier: "low" },
  low: { texture: 256, foliage: { near: 16, mid: 52, far: 680, grass: 0 }, detail: 0.65, shadowSize: 1024, shadowFar: 95, maxRatio: 1, samples: 0, post: false, particles: 1600, view: 2400, atmosphere: false, dressing: 0.35, aniso: 2, npcLodDistance: 18, pbrTier: "low" },
  medium: { texture: 512, foliage: { near: 32, mid: 100, far: 1150, grass: 24000 }, detail: 1.05, shadowSize: 2048, shadowFar: 140, maxRatio: 1.35, samples: 2, post: true, particles: 3500, view: 3000, atmosphere: true, dressing: 0.7, aniso: 8, npcLodDistance: 24, pbrTier: "medium" },
  high: { texture: 1024, foliage: { near: 44, mid: 142, far: 1900, grass: 52000 }, detail: 1.55, shadowSize: 2048, shadowFar: 185, maxRatio: 1.75, samples: 4, post: true, particles: 6000, view: 3600, atmosphere: true, dressing: 1.0, aniso: 8, npcLodDistance: 28, pbrTier: "high" },
  ultra: { texture: 2048, foliage: { near: 72, mid: 220, far: 2600, grass: 138000 }, detail: 2.0, shadowSize: 4096, shadowFar: 240, maxRatio: 2.0, samples: 4, post: true, particles: 8500, view: 4200, atmosphere: true, dressing: 1.35, aniso: 16, npcLodDistance: 28, pbrTier: "ultra" },
};

export function resolveAegisQuality(choice: Settings["quality"], renderer: THREE.WebGLRenderer): Quality {
  return probeQualityPreset(choice, extractGpuRenderer(renderer.getContext()), "ultra").preset;
}

const TINTS = Object.fromEntries(BIOME_IDS.map((b) => [b, { ...BIOMES[b].air, fog: new THREE.Color(BIOMES[b].air.fog) }])) as Record<BiomeId, Tint>;
const LIT = new THREE.Color();
const UNDERGROUND = new THREE.Color(0x0b1a1a);
const VIEW_KEY_TINT = new THREE.Color(0xfff1dc);
const VIEW_RIM_TINT = new THREE.Color(0x8ec4ff);
const VIEW_FILL_TINT = new THREE.Color(0xe6f0fa);
const VIEW_ENV_BIAS = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0.42, 0.12));
const VIEW_SUN_DIR_TMP = new THREE.Vector3();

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
  builtQuality: Quality;
  npcLodDistance: number;
  private adaptiveFarScale = 1;
  private adaptiveLodBias = 1;
  private adaptiveFogScale = 1;
  private adaptiveParticleScale = 1;
  private adaptivePost = true;
  private lastAdaptiveRatio = 0;
  private lastFoliageKey = "";
  private readonly renderer: THREE.WebGLRenderer;
  private preset: Preset;
  private readonly createdGrass: number;
  private readonly createdFar: number;
  private readonly tex: WorldTextures;
  private readonly terrain: Terrain;
  private readonly ocean: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly lava: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly structures: Structures;
  private readonly caves: CaveMesh;
  private readonly foliage: Foliage;
  private readonly dressing: Dressing;
  private readonly cityLiving: CityLiving;
  private readonly cityFires: CityFires;
  private readonly cityCrowd: CityCrowd;
  private readonly cityAudio: CityAudio;
  private readonly atmosphere: Atmosphere;
  private readonly precipitation: Precipitation;
  private readonly craterGlow: THREE.PointLight;
  private readonly caveCyan = new THREE.PointLight(0x2ef4ec, 0, 38, 1.45);
  private readonly caveViolet = new THREE.PointLight(0xb05cff, 0, 34, 1.5);
  private readonly pylonMats: THREE.Material[] = [];
  private readonly pylonMeshes: THREE.InstancedMesh[] = [];
  private readonly viewSun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  private readonly viewHemi = new THREE.HemisphereLight(0xd8e8ff, 0x26221c, 0.36);
  private readonly viewRim = new THREE.DirectionalLight(0x9ecaff, 1.35);
  private readonly viewFill = new THREE.DirectionalLight(0xdceeff, 0.85);
  private readonly viewFlash = new THREE.PointLight(0xffb060, 0, 2.4);
  private post: Post | null = null;
  private options: GraphicsOptions;
  private readonly ambience = new Ambience();
  private sunlit = 1;
  private sunClock = 0;

  private constructor(renderer: THREE.WebGLRenderer, world: World, collision: CollisionWorld, options: GraphicsOptions, builtQuality: Quality, parts: { lib: MaterialLibrary; tex: WorldTextures; foliage: Foliage }) {
    this.renderer = renderer;
    this.world = world;
    this.collision = collision;
    this.options = options;
    this.builtQuality = builtQuality;
    this.preset = PRESETS[builtQuality];
    this.createdGrass = this.preset.foliage.grass;
    this.createdFar = this.preset.foliage.far;
    this.npcLodDistance = this.preset.npcLodDistance;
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
    this.dressing = new Dressing(world, this.models, this.preset.dressing, options.shadows);
    this.cityLiving = new CityLiving(world, this.lib, options.shadows);
    this.cityFires = new CityFires(world, builtQuality);
    this.cityCrowd = new CityCrowd(world, this.models, builtQuality);
    this.cityAudio = new CityAudio(world);
    this.atmosphere = new Atmosphere(world, this.lib, this.preset.atmosphere);
    this.fx = new Fx(this.lib, world.lights, shared.uTime, shared.uWind, this.preset.particles, this.models.hard);
    this.fx.onMuzzle = (p) => this.cityCrowd.notifyGunfire(p.x, p.z);
    this.precipitation = new Precipitation(this.preset.particles / 3000);
    // Warm upward caldera magma fill illuminating the volcanic spires & geothermal rim.
    this.craterGlow = new THREE.PointLight(0xff5a18, 90, world.volcano.rim * 3.4, 1.35);
    this.craterGlow.position.set(world.volcano.x, LAVA_LEVEL + 16, world.volcano.z);
    this.scene.add(
      this.creatures.group,
      this.precipitation.group,
      this.terrain.group,
      this.ocean,
      this.lava,
      this.structures.group,
      this.cityLiving.group,
      this.cityFires.group,
      this.cityCrowd.group,
      this.caves.group,
      this.foliage.group,
      this.dressing.group,
      this.atmosphere.group,
      this.craterGlow,
      this.caveCyan,
      this.caveViolet,
      this.fx.group,
    );
    this.buildPylons();
    this.viewRim.position.set(-2.4, 1.8, -1.2);
    this.viewFill.position.set(-2.1, 0.65, 2.2);
    this.viewScene.add(this.viewCamera, this.viewSun, this.viewSun.target, this.viewHemi, this.viewRim, this.viewRim.target, this.viewFill, this.viewFill.target, this.viewFlash);
    this.viewFlash.position.set(0.1, -0.05, -0.9);
    if (this.preset.post) this.post = new Post(renderer, this.scene, this.camera, this.viewScene, this.viewCamera, this.preset.samples);
    shared.uCity.value.set(world.city.x, world.city.z, world.city.radius);
    shared.uPower.value = 1;
    this.apply(options);
  }

  static async create(renderer: THREE.WebGLRenderer, world: World, options: GraphicsOptions, progress: (f: number, label: string) => Promise<void>, qualityOverride?: Quality): Promise<Stage> {
    const builtQuality = qualityOverride ?? resolveAegisQuality(options.quality, renderer);
    const preset = PRESETS[builtQuality];
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95 * options.brightness;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.enabled = true;
    const aniso = Math.min(preset.aniso, renderer.capabilities.getMaxAnisotropy());
    const lib = new MaterialLibrary(preset.texture, aniso);
    const names = [
      "jungle",
      "sand",
      "basalt",
      "cave_rock",
      "concrete",
      "asphalt",
      "ash",
      "metal",
      "stone",
      "gunmetal",
      "titanium",
      "carbon",
      "fabric",
      "rubber",
      "leather",
      "palm_bark",
      "lava_crust",
      "plaster",
      "brick",
      "corrugated",
      "painted_wood",
      "cobble",
    ] as const;
    await progress(0.05, "Loading photogrammetry surfaces");
    await lib.preload(preset.pbrTier, names, (f) => progress(0.05 + f * 0.55, "Loading photogrammetry surfaces"));
    for (const n of names) lib.surface(n);
    await progress(0.7, "Growing the rainforest");
    const tex = new WorldTextures(world);
    configureGlbDecoders({ dracoDecoderPath: publicAssetUrl("assets/draco/") });
    const [foliage] = await Promise.all([
      Foliage.create(world, tex, renderer, { ...preset.foliage, shadows: options.shadows }, aniso),
      preloadHumanGlb(),
      preloadHeroAssets(),
      preloadCityKitAssets(),
    ]);
    await progress(0.85, "Cutting the caves");
    const collision = new CollisionWorld(world);
    const stage = new Stage(renderer, world, collision, options, builtQuality, { lib, tex, foliage });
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
    this.renderer.toneMappingExposure = 0.95 * o.brightness;
    this.camera.far = this.preset.view * o.viewRange * this.adaptiveFarScale;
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
    this.precipitation.density(o.particles * this.adaptiveParticleScale);
    this.foliage.tune(o.treeRange * this.adaptiveLodBias, o.grass * this.adaptiveParticleScale);
    this.fx.brightFlash = o.flashes;
    this.post?.configure(o);
    this.resize();
  }

  resize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const aspect = w / h;
    const ratio =
      this.lastAdaptiveRatio > 0
        ? this.lastAdaptiveRatio
        : Math.min(this.preset.maxRatio, Math.min(window.devicePixelRatio || 1, this.preset.maxRatio) * this.options.renderScale);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = this.viewCamera.aspect = aspect;
    // Aspect-aware viewmodel FOV: widen on narrow portrait phones while preserving supported 40-80 settings on landscape.
    const baseFov = this.options.weaponFov;
    const portraitBoost = aspect < 1 ? Math.min(26, (1 / Math.max(aspect, 0.42) - 1) * 20) : 0;
    this.viewCamera.fov = Math.min(92, baseFov + portraitBoost);
    this.camera.updateProjectionMatrix();
    this.viewCamera.updateProjectionMatrix();
    this.post?.setSize(w, h, ratio);
  }

  /** Applies a cheaper runtime preset after Auto demotes, without rebuilding the island. */
  setRuntimeQuality(quality: Quality): void {
    if (quality === this.builtQuality) return;
    this.builtQuality = quality;
    this.preset = PRESETS[quality];
    this.npcLodDistance = this.preset.npcLodDistance;
    this.adaptivePost = this.preset.post && this.adaptivePost;
    const cover = this.createdGrass > 0 ? this.preset.foliage.grass / this.createdGrass : 0;
    const range = this.createdFar > 0 ? this.preset.foliage.far / this.createdFar : 1;
    this.foliage.setQuality({ ...this.preset.foliage, shadows: this.options.shadows });
    this.foliage.tune(this.options.treeRange * range * this.adaptiveLodBias, cover * this.options.grass * this.adaptiveParticleScale);
    this.lastFoliageKey = "";
    const far = this.preset.view * this.options.viewRange * this.adaptiveFarScale;
    this.camera.far = far;
    this.sky.farthest = far;
    this.camera.updateProjectionMatrix();
  }

  applyAdaptive(view: AdaptiveView, pixelRatio: number): void {
    this.adaptiveFarScale = view.farScale;
    this.adaptiveFogScale = view.fogScale;
    this.adaptiveLodBias = view.lodBias;
    this.adaptiveParticleScale = view.particleScale;
    this.adaptivePost = view.postScale >= 0.5;
    this.renderer.shadowMap.enabled = this.options.shadows && view.shadowScale >= 0.75;
    if (Math.abs(pixelRatio - this.lastAdaptiveRatio) > 0.01) {
      this.lastAdaptiveRatio = pixelRatio;
      this.renderer.setPixelRatio(pixelRatio);
      this.resize();
    }
    const far = this.preset.view * this.options.viewRange * view.farScale;
    if (Math.abs(this.camera.far - far) > 4) {
      this.camera.far = far;
      this.sky.farthest = far;
      this.camera.updateProjectionMatrix();
    }
    const cover = this.createdGrass > 0 ? this.preset.foliage.grass / this.createdGrass : this.preset.foliage.grass > 0 ? 1 : 0;
    const range = this.createdFar > 0 ? this.preset.foliage.far / this.createdFar : 1;
    const foliageKey = `${this.builtQuality}:${view.lodBias.toFixed(3)}:${view.particleScale.toFixed(3)}`;
    if (foliageKey !== this.lastFoliageKey) {
      this.lastFoliageKey = foliageKey;
      this.precipitation.density(this.options.particles * view.particleScale * (this.preset.particles / Math.max(1, PRESETS.ultra.particles)));
      this.foliage.tune(this.options.treeRange * range * view.lodBias, cover * this.options.grass * view.particleScale);
    }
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
    this.sky.update(dt, this.tint, this.under, this.scene, w, this.precipitation.flash, this.biome);
    this.atmosphere.update(w.cloud);
    const wash = LIT.copy(this.sky.fog.color).multiplyScalar(0.9).addScalar(0.02 + 0.05 * (1 - this.sky.night));
    this.precipitation.update(dt, cam, this.submerged ? 0 : w.rain * open, this.submerged ? 0 : w.ash * open, wash, this.collision);
    if (this.submerged) {
      this.sky.fog.color.setRGB(0.02, 0.16, 0.18);
      this.sky.fog.density = 0.055;
    } else {
      this.sky.fog.density *= this.adaptiveFogScale;
    }
    this.fx.ambient = clamp01(1 - this.sky.night * 0.86) * (1 - this.under * 0.75) * (1 - w.cloud * 0.25);

    // Subtle pulsing upward thermal glow over the magma caldera (controlled so magma crust stays crisp).
    const craterPulse = 0.88 + 0.12 * Math.sin(shared.uTime.value * 2.1) + 0.06 * Math.sin(shared.uTime.value * 5.7);
    this.craterGlow.intensity = (46 + this.sky.night * 34) * craterPulse * open;

    // Dynamic bioluminescent crystal lights track the nearest cyan & amethyst clusters underground.
    if (this.under > 0.05 && this.world.crystals.length > 0) {
      let bestC = this.world.crystals[0]!;
      let bestV = this.world.crystals[0]!;
      let dC = 1e9;
      let dV = 1e9;
      for (const c of this.world.crystals) {
        const d2 = (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2;
        if (c.kind === 0 && d2 < dC) { dC = d2; bestC = c; }
        else if (c.kind !== 0 && d2 < dV) { dV = d2; bestV = c; }
      }
      const pulseC = 0.88 + 0.12 * Math.sin(shared.uTime.value * 1.6);
      const pulseV = 0.88 + 0.12 * Math.sin(shared.uTime.value * 1.2 + 2.1);
      this.caveCyan.position.set(bestC.x, bestC.y + 2.4, bestC.z);
      this.caveCyan.intensity = 38 * this.under * pulseC;
      this.caveViolet.position.set(bestV.x, bestV.y + 2.4, bestV.z);
      this.caveViolet.intensity = 32 * this.under * pulseV;
    } else {
      this.caveCyan.intensity = 0;
      this.caveViolet.intensity = 0;
    }

    const deep = this.under > 0.93;
    const lite = this.builtQuality === "low" || this.builtQuality === "mobile";
    this.terrain.group.visible = !deep;
    this.structures.group.visible = true;
    this.structures.setDeep(deep);
    this.cityLiving.group.visible = !deep && !lite;
    this.cityFires.group.visible = !deep && !lite;
    this.cityCrowd.group.visible = !deep && !lite;
    this.ocean.visible = !deep;
    this.lava.visible = !deep;
    this.caves.group.visible = this.world.mouths.some((m) => Math.hypot(m.x - cam.x, m.z - cam.z) < 160) || this.under > 0;
    this.terrain.update(cam, this.preset.detail * this.options.groundDetail);
    this.camera.updateMatrixWorld();
    this.foliage.update(this.camera, deep);
    this.dressing.update(cam, this.under);
    if (!deep && !lite) {
      this.cityLiving.update(dt, this.sky.night, cam);
      this.cityFires.update(dt, cam, this.sky.night);
      this.cityCrowd.update(dt, cam, shared.uTime.value);
    }
    this.cityAudio.update(dt, cam, w.wind, this.sky.night, this.under, this.options.master * this.options.ambience * 0.75);
    this.ocean.position.x = Math.round(cam.x / 40) * 40;
    this.ocean.position.z = Math.round(cam.z / 40) * 40;

    this.sunClock -= dt;
    if (this.sunClock <= 0) {
      this.sunClock = 0.2;
      const d = this.sky.lightDir;
      this.sunTarget = this.collision.raycast(cam.x, cam.y, cam.z, d.x, d.y, d.z, 160) ? 0.12 : 1;
    }
    this.sunlit = damp(this.sunlit, this.sunTarget, 6, dt);
    // Crisp 3-point hero viewmodel lighting: oblique warm key, cool silhouette rim, grazing left-hand fill.
    this.viewSun.color.copy(this.sky.lightColor).lerp(VIEW_KEY_TINT, 0.35);
    this.viewSun.intensity = Math.max(1.55, this.sky.light.intensity * this.sunlit * 1.18) + this.precipitation.flash * this.options.flashes * open * 2;
    VIEW_SUN_DIR_TMP.copy(this.sky.lightDir).transformDirection(this.camera.matrixWorldInverse).multiplyScalar(3.6);
    this.viewSun.position.set(1.85, 1.55, 1.15).lerp(VIEW_SUN_DIR_TMP, 0.32);
    this.viewHemi.color.copy(this.sky.hemi.color);
    this.viewHemi.groundColor.copy(this.sky.hemi.groundColor).multiplyScalar(0.65);
    this.viewHemi.intensity = Math.max(0.22, this.sky.hemi.intensity * 0.48);
    this.viewRim.color.copy(this.sky.hemi.color).lerp(VIEW_RIM_TINT, 0.55);
    this.viewRim.intensity = (1.15 + 0.55 * (1 - this.sky.night)) * (1 - this.under * 0.35);
    this.viewFill.color.copy(this.sky.hemi.color).lerp(VIEW_FILL_TINT, 0.45);
    this.viewFill.intensity = (0.72 + 0.35 * (1 - this.sky.night)) * (1 - this.under * 0.35);
    this.viewScene.environment = this.scene.environment;
    this.viewScene.environmentIntensity = Math.max(0.28, this.sky.envIntensity * 1.48);
    // Offset env rotation obliquely so specular horizon bands trace receiver chamfers & knuckle shells.
    this.viewScene.environmentRotation.setFromQuaternion(this.camera.quaternion.clone().invert().multiply(VIEW_ENV_BIAS));
    this.viewFlash.intensity *= Math.exp(-dt * 26);
    this.ambience.update(dt, () => ({
      fx: this.fx, world: this.world, eye: cam, biome: this.biome, under: this.under, light: this.fx.ambient, scale: (this.preset.particles / 3000) * this.options.particles,
      crater: Math.hypot(cam.x - this.world.volcano.x, cam.z - this.world.volcano.z),
      fumaroles: this.dressing.fumaroles,
    }));
    this.fx.update(dt, cam, this.collision);
  }

  /** Summary of living city systems for QA inspection and preset verification. */
  get cityStats() {
    return {
      ...this.cityLiving.counts,
      crowd: this.cityCrowd.count,
      riggedCrowd: this.cityCrowd.riggedCount,
      fires: this.cityFires.activeCount,
      fireLights: this.cityFires.lightBudget.total,
      fireShadowLights: this.cityFires.lightBudget.shadows,
    };
  }

  /** Summary of static & instanced world objects for diagnostics and QA reporting. */
  get objectCounts() {
    const boxes = this.structures.counts.boxes;
    const rocks = this.structures.counts.rocks;
    const trees = this.foliage.counts.trees;
    const covers = this.foliage.counts.covers;
    const dressing = this.dressing.counts;
    const caves = this.caves.counts;
    const placed = boxes + rocks + trees + dressing.total + caves.crystals + caves.stalactites + caves.stalagmites + this.world.pylons.length;
    return {
      placed,
      withGroundCover: placed + covers,
      boxes,
      rocks,
      trees,
      covers,
      dressing,
      caves,
      pylons: this.world.pylons.length,
    };
  }

  private sunTarget = 1;
  portrait(g: Genome, w: number, h: number): HTMLCanvasElement {
    return this.creatures.portrait(this.renderer, g, w, h, this.sky.environment);
  }

  render(): void {
    if (this.post && this.adaptivePost) this.post.render({ time: shared.uTime.value, hurt: this.hurt, glitch: this.glitch, water: this.submerged }, this.showView);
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
    this.cityLiving.dispose();
    this.cityFires.dispose();
    this.cityCrowd.dispose();
    this.cityAudio.dispose();
    this.caves.dispose();
    this.foliage.dispose();
    this.dressing.dispose();
    this.atmosphere.dispose();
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
