import * as THREE from "three";
import { loadGlb, publicAssetUrl } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

export interface HeroAssets {
  crystal: GLTF | null;
  crate: GLTF | null;
  drone: GLTF | null;
  relay: GLTF | null;
  commander: GLTF | null;
}

const cache: HeroAssets = {
  crystal: null,
  crate: null,
  drone: null,
  relay: null,
  commander: null,
};

let pending: Promise<void> | null = null;

/** Preloads ComfyUI + TRELLIS.2 + Blender Draco-compressed hero GLBs once on startup. */
export function preloadHeroAssets(): Promise<void> {
  if (pending) return pending;
  const load = async (key: keyof HeroAssets, rel: string) => {
    try {
      cache[key] = await loadGlb(publicAssetUrl(rel));
    } catch {
      cache[key] = null;
    }
  };
  pending = Promise.all([
    load("crystal", "assets/models/cave-crystal.glb"),
    load("crate", "assets/models/aegis-crate.glb"),
    load("drone", "assets/models/aegis-drone.glb"),
    load("relay", "assets/models/aegis-relay.glb"),
    load("commander", "assets/models/resistance-commander-rigged.glb"),
  ]).then(() => undefined);
  return pending;
}

export function heroAssets(): Readonly<HeroAssets> {
  return cache;
}

/** Extracts the first mesh's BufferGeometry + material clone from a loaded static hero GLB. */
export function firstMesh(gltf: GLTF | null): { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null {
  if (!gltf) return null;
  let found: THREE.Mesh | null = null;
  gltf.scene.traverse((o) => {
    if (!found && o instanceof THREE.Mesh) found = o;
  });
  if (!found) return null;
  const mesh = found as THREE.Mesh;
  const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
  return { geometry: mesh.geometry, material: mat };
}
