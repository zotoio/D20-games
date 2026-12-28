import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  type OptionalAssetManifest,
  OptionalAssetManifestSchema,
} from "../content/assets.ts";

export interface LoadedOptionalAssets {
  readonly manifest: OptionalAssetManifest;
  readonly models: ReadonlyMap<string, THREE.Group>;
  readonly textures: ReadonlyMap<string, THREE.Texture>;
  readonly introVideoUrl: string | null;
  dispose(): void;
}

const EMPTY_MANIFEST: OptionalAssetManifest = {
  version: 1,
  models: {},
  textures: {},
  voices: {},
};

/**
 * Enforces the approved wool-felt / stop-motion matte material contract on any
 * loaded Blender 5.2.1 hero GLB so zero glossy plastic ever appears in-scene.
 */
function enforceMatteCraftMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
        mat.roughness = Math.max(0.78, mat.roughness);
        mat.metalness = Math.min(0.16, mat.metalness);
      }
    }
  });
}

/**
 * Fetches and strictly Zod-validates `public/assets/manifest.json`, then opportunistically
 * loads any configured Blender 5.2.1 hero GLBs, ComfyUI matte PBR maps, and intro video path.
 * Silently falls back to procedural wool-felt assets if the manifest is empty or unavailable.
 */
export async function loadOptionalAssets(manifestUrl = "../assets/manifest.json"): Promise<LoadedOptionalAssets> {
  const models = new Map<string, THREE.Group>();
  const textures = new Map<string, THREE.Texture>();
  const owned: { dispose(): void }[] = [];

  let manifest: OptionalAssetManifest = EMPTY_MANIFEST;
  if (typeof fetch === "function") {
    try {
      const res = await fetch(manifestUrl, { cache: "no-cache" });
      if (res.ok) {
        const parsed = OptionalAssetManifestSchema.safeParse(await res.json());
        if (parsed.success) {
          manifest = parsed.data;
        }
      }
    } catch {
      // Offline / headless environment without asset server — keep empty manifest.
    }
  }

  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();

  const modelEntries = Object.entries(manifest.models).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
  );
  await Promise.all(
    modelEntries.map(async ([slot, url]) => {
      try {
        const gltf = await gltfLoader.loadAsync(url);
        enforceMatteCraftMaterials(gltf.scene);
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            if (obj.geometry) owned.push(obj.geometry);
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) owned.push(m);
          }
        });
        models.set(slot, gltf.scene);
      } catch {
        // Optional hero GLB missing — procedural wool-felt mesh remains active.
      }
    }),
  );

  const texEntries = Object.entries(manifest.textures).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
  );
  await Promise.all(
    texEntries.map(async ([slot, url]) => {
      try {
        const tex = await texLoader.loadAsync(url);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = slot.toLowerCase().includes("bump") ? THREE.NoColorSpace : THREE.SRGBColorSpace;
        owned.push(tex);
        textures.set(slot, tex);
      } catch {
        // Optional ComfyUI PBR map missing — procedural matte CanvasTexture remains active.
      }
    }),
  );

  return {
    manifest,
    models,
    textures,
    introVideoUrl: manifest.introVideo ?? null,
    dispose() {
      for (const item of owned) {
        try {
          item.dispose();
        } catch {
          // Ignore double-disposal on shared GLTF materials.
        }
      }
      owned.length = 0;
      models.clear();
      textures.clear();
    },
  };
}
