import * as THREE from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { cloneSkinnedGlb, loadGlb, publicAssetUrl, type SkinnedInstance } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { SPECIES } from "../../content/species/index.ts";
import type { Genome } from "../../world/breeding.ts";
import { gaitClip, strideRate } from "./gait.ts";
import type { Quality } from "../stage.ts";
import wildlifeManifest from "../../../public/assets/wildlife/manifest.json";

const WALK_STRIDE = new Map(
  (wildlifeManifest as { id: string; stride?: number }[]).map((row) => [row.id, row.stride && row.stride > 0.05 ? row.stride : 0.42]),
);
const WALK_SEC = new Map(
  (wildlifeManifest as { id: string; walkSec?: number }[]).map((row) => [row.id, row.walkSec && row.walkSec > 0.2 ? row.walkSec : 1.1]),
);

type Lod = 0 | 1 | 2;

interface Maps {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture;
  ao: THREE.Texture;
}

interface Live {
  lod: Lod;
  skin: SkinnedInstance;
  clip: string;
}

/** Rigged wildlife GLBs for nearby animals, with impostors farther out. */
export class WildlifeHeroes {
  readonly group = new THREE.Group();
  quality: Quality;
  private readonly gltf = new Map<string, Promise<GLTF | null>>();
  private readonly maps = new Map<string, Promise<Maps | null>>();
  private readonly impostors = new Map<string, THREE.Texture>();
  private readonly live = new Map<string, Live>();
  private readonly sprites = new Map<string, THREE.Sprite>();
  private readonly ktx: KTX2Loader;
  private used = 0;

  constructor(renderer: THREE.WebGLRenderer, quality: Quality) {
    this.quality = quality;
    this.ktx = new KTX2Loader();
    this.ktx.setTranscoderPath(publicAssetUrl("assets/basis/"));
    this.ktx.detectSupport(renderer);
    for (const s of SPECIES) {
      const tex = new THREE.TextureLoader().load(publicAssetUrl(`assets/wildlife/impostor/${s.id}.png`));
      tex.colorSpace = THREE.SRGBColorSpace;
      this.impostors.set(s.id, tex);
    }
  }

  begin(): void {
    this.used = 0;
    for (const live of this.live.values()) live.skin.root.visible = false;
    for (const sprite of this.sprites.values()) sprite.visible = false;
  }

  draw(
    id: string,
    genome: Genome,
    matrix: THREE.Matrix4,
    pose: { mood: string; stride: number; flash: number; hurt: string | null; speed: number; walk: number; run: number; scale: number },
    distance: number,
    dt: number,
  ): boolean {
    const species = genome.species.id;
    const mobile = this.quality === "mobile" || this.quality === "low";
    const far = mobile ? 42 : 90;
    if (distance > far) {
      const map = this.impostors.get(species);
      if (!map) return false;
      this.billboard(id, map, matrix, genome.scale);
      return true;
    }
    const budget = mobile ? 4 : this.quality === "ultra" ? 18 : 12;
    if (this.used >= budget) return false;
    const lod: Lod = mobile || distance > 36 ? 2 : distance > 14 ? 1 : 0;
    const live = this.obtain(id, genome, lod);
    if (!live) return false;
    live.skin.root.visible = true;
    live.skin.root.matrixAutoUpdate = false;
    // GLB bind pose already faces -Z, the same forward as the procedural Flesh mesh.
    // Height scaling left snakes and fish far smaller than a close still can read.
    const fit = this.fitFor(species, genome, lod);
    live.skin.root.matrix.copy(matrix).scale(fit);
    live.skin.root.updateMatrixWorld(true);
    const clip = gaitClip(pose.mood, pose.speed, pose.walk, pose.run, pose.hurt, pose.mood !== "dead");
    const rate = strideRate(pose.speed, clip, pose.scale * fit.x, WALK_STRIDE.get(species) ?? 0.42, WALK_SEC.get(species) ?? 1.1);
    // play() updates timeScale even when the clip is already running.
    live.skin.play(clip, live.clip && live.clip !== clip ? 0.14 : 0, rate);
    if (clip === "death") {
      const action = live.skin.actions.get("death");
      if (action) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
    }
    live.clip = clip;
    if (lod < 2 || (this.used & 1) === 0) live.skin.update(dt);
    if (pose.flash > 0) {
      for (const mesh of live.skin.meshes) {
        const mat = mesh.material;
        if (mat instanceof THREE.MeshStandardMaterial) mat.emissive.setRGB(pose.flash * 0.45, pose.flash * 0.08, pose.flash * 0.04);
      }
    }
    this.used++;
    return true;
  }

  end(): void {
    // Hidden instances stay allocated for the next frame.
  }

  dispose(): void {
    for (const live of this.live.values()) {
      this.group.remove(live.skin.root);
      live.skin.dispose();
    }
    this.live.clear();
    this.group.clear();
  }

  private obtain(id: string, genome: Genome, lod: Lod): Live | null {
    const species = genome.species.id;
    const key = `${id}:${lod}`;
    const hit = this.live.get(key);
    if (hit) return hit;
    const pack = this.gltf.get(`${species}:${lod}`);
    if (!pack) {
      this.gltf.set(
        `${species}:${lod}`,
        loadGlb(publicAssetUrl(`assets/wildlife/${species}-lod${lod}.glb`)).catch(() => null),
      );
      void this.mapsFor(species);
      return null;
    }
    // Synchronously use a resolved GLTF if the promise already settled into the cache slot.
    const ready = this.resolved.get(`${species}:${lod}`);
    const maps = this.readyMaps.get(species);
    if (!ready || !maps) {
      void pack.then((g) => {
        if (!g) return;
        this.resolved.set(`${species}:${lod}`, g);
        g.scene.updateMatrixWorld(true);
        const size = new THREE.Box3().setFromObject(g.scene).getSize(new THREE.Vector3());
        this.modelSize.set(`${species}:${lod}`, size);
      });
      void this.mapsFor(species).then((m) => {
        if (m) this.readyMaps.set(species, m);
      });
      return null;
    }
    const skin = cloneSkinnedGlb(ready);
    const feather = genome.species.plan === "flyer" || genome.species.plan === "strider";
    const plated = species === "shellback" || species === "thornback";
    const hide = species === "basalt-ox";
    const fur = !hide && !feather && !plated && genome.species.plan !== "jelly" && genome.species.plan !== "fish" && genome.species.plan !== "crawler";
    const dress = (source: THREE.Material): THREE.Material => {
      const name = source.name ?? "";
      if (/^(eye|glint)/i.test(name) && source instanceof THREE.MeshStandardMaterial) {
        const eye = source.clone();
        eye.roughness = 0.04;
        eye.metalness = 0.18;
        eye.envMapIntensity = 2.2;
        if (/^glint/i.test(name)) {
          eye.emissive = new THREE.Color(0.85, 0.9, 1);
          eye.emissiveIntensity = 0.85;
        }
        return eye;
      }
      if (/^(muzzle|nose|hoof|beak|ear)/i.test(name)) return source.clone();
      const coat = maps;
      const mat = fur && lod === 0
        ? new THREE.MeshPhysicalMaterial({
            map: coat.albedo,
            normalMap: coat.normal,
            roughnessMap: coat.rough,
            aoMap: coat.ao,
            roughness: 0.78,
            metalness: 0,
            sheen: 0.34,
            sheenRoughness: 0.62,
            sheenColor: new THREE.Color(0.46, 0.5, 0.4),
            envMapIntensity: 0.38,
            normalScale: new THREE.Vector2(1.15, 1.15),
          })
        : new THREE.MeshPhysicalMaterial({
            map: coat.albedo,
            normalMap: coat.normal,
            roughnessMap: coat.rough,
            aoMap: coat.ao,
            roughness: hide ? 0.52 : feather ? 0.58 : 0.48,
            metalness: genome.species.plan === "crawler" ? 0.06 : 0,
            clearcoat: hide || plated ? 0.22 : 0.08,
            clearcoatRoughness: hide ? 0.46 : 0.28,
            envMapIntensity: hide ? 0.5 : 0.55,
            normalScale: new THREE.Vector2(hide ? 1.25 : 1.05, hide ? 1.25 : 1.05),
          });
      mat.name = name || "coat";
      mat.color.setScalar(1.02);
      return mat;
    };
    for (const mesh of skin.meshes) {
      const current = mesh.material;
      mesh.material = Array.isArray(current) ? current.map(dress) : dress(current);
      if (!mesh.geometry.getAttribute("uv2") && mesh.geometry.getAttribute("uv")) mesh.geometry.setAttribute("uv2", mesh.geometry.getAttribute("uv"));
    }
    for (const mesh of skin.meshes) mesh.castShadow = lod === 0;
    this.group.add(skin.root);
    const live = { lod, skin, clip: "" };
    this.live.set(key, live);
    return live;
  }

  private readonly resolved = new Map<string, GLTF>();
  private readonly readyMaps = new Map<string, Maps>();
  private readonly modelSize = new Map<string, THREE.Vector3>();

  private fitFor(species: string, genome: Genome, lod: Lod): THREE.Vector3 {
    const fit = new THREE.Vector3(1, 1, 1);
    if (genome.species.plan !== "serpent" && genome.species.plan !== "fish") return fit;
    const model = this.modelSize.get(`${species}:${lod}`);
    if (!model) return fit;
    // A length stretch turns the short snake rig into a flat ribbon and smears the scales.
    if (genome.species.plan === "serpent") {
      const scale = 0.72 / Math.max(model.y, 0.05);
      if (scale > 1.15) fit.setScalar(scale);
      return fit;
    }
    const along = Math.max(model.x, model.y, model.z, 0.05);
    const target = Math.max(genome.body.len, 0.35) * genome.scale;
    if (along < target * 0.92) fit.setScalar(target / along);
    return fit;
  }

  private mapsFor(species: string): Promise<Maps | null> {
    let pending = this.maps.get(species);
    if (!pending) {
      const root = publicAssetUrl(`assets/wildlife/tex/${species}`);
      pending = Promise.all([
        this.ktx.loadAsync(`${root}-albedo.ktx2`),
        this.ktx.loadAsync(`${root}-normal.ktx2`),
        this.ktx.loadAsync(`${root}-rough.ktx2`),
        this.ktx.loadAsync(`${root}-ao.ktx2`),
      ])
        .then(([albedo, normal, rough, ao]) => {
          albedo.colorSpace = THREE.SRGBColorSpace;
          normal.colorSpace = THREE.NoColorSpace;
          rough.colorSpace = THREE.NoColorSpace;
          ao.colorSpace = THREE.NoColorSpace;
          albedo.flipY = normal.flipY = rough.flipY = ao.flipY = false;
          const row = SPECIES.find((s) => s.id === species);
          const plated = species === "shellback" || species === "thornback";
          const fur = row?.plan === "beast" && !plated;
          const repeat = fur ? 1 : row?.plan === "crawler" || plated ? 1.2 : 1;
          for (const tex of [albedo, normal, rough, ao]) {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set(repeat, repeat);
            tex.anisotropy = 4;
          }
          return { albedo, normal, rough, ao };
        })
        .catch(() => null);
      this.maps.set(species, pending);
    }
    return pending;
  }

  private billboard(id: string, map: THREE.Texture, matrix: THREE.Matrix4, scale: number): void {
    let sprite = this.sprites.get(id);
    if (!sprite) {
      sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      this.sprites.set(id, sprite);
      this.group.add(sprite);
    }
    const p = new THREE.Vector3();
    matrix.decompose(p, new THREE.Quaternion(), new THREE.Vector3());
    sprite.position.copy(p);
    sprite.position.y += 0.4 * scale;
    sprite.scale.setScalar(Math.max(0.7, scale * 1.8));
    sprite.visible = true;
  }
}
