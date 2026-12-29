import * as THREE from "three";
import { loadGlb, publicAssetUrl } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

export interface HeroAssets {
  crystal: GLTF | null;
  crate: GLTF | null;
  drone: GLTF | null;
  relay: GLTF | null;
  commander: GLTF | null;
  vk9Rifle: GLTF | null;
  muleRover: GLTF | null;
  campShelter: GLTF | null;
  campContainer: GLTF | null;
  aegisTower: GLTF | null;
  sandbagWall: GLTF | null;
  crateHero: GLTF | null;
}

const cache: HeroAssets = {
  crystal: null,
  crate: null,
  drone: null,
  relay: null,
  commander: null,
  vk9Rifle: null,
  muleRover: null,
  campShelter: null,
  campContainer: null,
  aegisTower: null,
  sandbagWall: null,
  crateHero: null,
};

let pending: Promise<void> | null = null;

/** Preloads ComfyUI + TRELLIS.2 + Blender hard-surface hero GLBs once on startup. */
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
    load("vk9Rifle", "assets/models/vk9-rifle-hero.glb"),
    load("muleRover", "assets/models/mule-rover-hero.glb"),
    load("campShelter", "assets/models/camp-shelter-hero.glb"),
    load("campContainer", "assets/models/camp-container-hero.glb"),
    load("aegisTower", "assets/models/aegis-tower-hero.glb"),
    load("sandbagWall", "assets/models/sandbag-wall-hero.glb"),
    load("crateHero", "assets/models/aegis-crate-hero.glb"),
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
