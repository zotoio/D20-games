import * as THREE from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { cloneSkinnedGlb, loadGlb, publicAssetUrl, type SkinnedInstance } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { SPECIES } from "../../content/species/index.ts";
import type { Genome } from "../../world/breeding.ts";
import type { Quality } from "../stage.ts";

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

const CLIP: Record<string, string> = {
  rest: "idle",
  graze: "graze",
  roam: "walk",
  alert: "alert",
  flee: "flee",
  stalk: "threat",
  attack: "attack",
  feed: "graze",
  dead: "death",
};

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
    pose: { mood: string; stride: number; flash: number; hurt: string | null },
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
    live.skin.root.matrix.copy(matrix);
    live.skin.root.updateMatrixWorld(true);
    const clip = pose.hurt ?? (pose.stride > 0.72 ? "run" : pose.stride > 0.38 ? "trot" : CLIP[pose.mood] ?? "idle");
    if (live.clip !== clip) {
      live.skin.play(clip, 0.16, pose.mood === "flee" ? 1.2 : 1);
      live.clip = clip;
    }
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
        if (g) this.resolved.set(`${species}:${lod}`, g);
      });
      void this.mapsFor(species).then((m) => {
        if (m) this.readyMaps.set(species, m);
      });
      return null;
    }
    const skin = cloneSkinnedGlb(ready);
    const feather = genome.species.plan === "flyer" || genome.species.plan === "strider";
    for (const mesh of skin.meshes) {
      const coat = maps;
      const mat = new THREE.MeshStandardMaterial({
        map: coat.albedo,
        normalMap: coat.normal,
        roughnessMap: coat.rough,
        aoMap: coat.ao,
        roughness: feather ? 0.72 : 0.86,
        metalness: 0,
        envMapIntensity: 0.55,
      });
      // Albedo already carries the coat. A small lift keeps fur readable in daylight.
      mat.color.setScalar(1.04);
      mesh.material = mat;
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
