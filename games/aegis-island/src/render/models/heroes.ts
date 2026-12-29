import * as THREE from "three";
import { loadGlb, publicAssetUrl } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { WeaponId } from "../../content/weapons.ts";

export interface HeroAssets {
  crystal: GLTF | null;
  crate: GLTF | null;
  drone: GLTF | null;
  relay: GLTF | null;
  commander: GLTF | null;
  npcOkafor: GLTF | null;
  npcOkaforLod1: GLTF | null;
  npcRourke: GLTF | null;
  npcRourkeLod1: GLTF | null;
  npcMoss: GLTF | null;
  npcMossLod1: GLTF | null;
  npcWick: GLTF | null;
  npcWickLod1: GLTF | null;
  npcSable: GLTF | null;
  npcSableLod1: GLTF | null;
  trooper: GLTF | null;
  trooperLod1: GLTF | null;
  vk9Rifle: GLTF | null;
  vk9RifleLod1: GLTF | null;
  breakerScatter: GLTF | null;
  breakerScatterLod1: GLTF | null;
  longshoreRail: GLTF | null;
  longshoreRailLod1: GLTF | null;
  kilnArc: GLTF | null;
  kilnArcLod1: GLTF | null;
  empGrenade: GLTF | null;
  handsRifle: GLTF | null;
  handsScatter: GLTF | null;
  handsRail: GLTF | null;
  handsArc: GLTF | null;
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
  npcOkafor: null,
  npcOkaforLod1: null,
  npcRourke: null,
  npcRourkeLod1: null,
  npcMoss: null,
  npcMossLod1: null,
  npcWick: null,
  npcWickLod1: null,
  npcSable: null,
  npcSableLod1: null,
  trooper: null,
  trooperLod1: null,
  vk9Rifle: null,
  vk9RifleLod1: null,
  breakerScatter: null,
  breakerScatterLod1: null,
  longshoreRail: null,
  longshoreRailLod1: null,
  kilnArc: null,
  kilnArcLod1: null,
  empGrenade: null,
  handsRifle: null,
  handsScatter: null,
  handsRail: null,
  handsArc: null,
  muleRover: null,
  campShelter: null,
  campContainer: null,
  aegisTower: null,
  sandbagWall: null,
  crateHero: null,
};

let pending: Promise<void> | null = null;

/** Preloads ComfyUI + TRELLIS.2 + Blender hero GLBs (characters, NPC LOD1s, weapons, hands, props) once on startup. */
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
    load("npcOkafor", "assets/models/npc-okafor.glb"),
    load("npcOkaforLod1", "assets/models/npc-okafor-lod1.glb"),
    load("npcRourke", "assets/models/npc-rourke.glb"),
    load("npcRourkeLod1", "assets/models/npc-rourke-lod1.glb"),
    load("npcMoss", "assets/models/npc-moss.glb"),
    load("npcMossLod1", "assets/models/npc-moss-lod1.glb"),
    load("npcWick", "assets/models/npc-wick.glb"),
    load("npcWickLod1", "assets/models/npc-wick-lod1.glb"),
    load("npcSable", "assets/models/npc-sable.glb"),
    load("npcSableLod1", "assets/models/npc-sable-lod1.glb"),
    load("trooper", "assets/models/resistance-trooper.glb"),
    load("trooperLod1", "assets/models/resistance-trooper-lod1.glb"),
    load("vk9Rifle", "assets/models/vk9-rifle-hero.glb"),
    load("vk9RifleLod1", "assets/models/vk9-rifle-lod1.glb"),
    load("breakerScatter", "assets/models/breaker-scatter-hero.glb"),
    load("breakerScatterLod1", "assets/models/breaker-scatter-lod1.glb"),
    load("longshoreRail", "assets/models/longshore-rail-hero.glb"),
    load("longshoreRailLod1", "assets/models/longshore-rail-lod1.glb"),
    load("kilnArc", "assets/models/kiln-arc-hero.glb"),
    load("kilnArcLod1", "assets/models/kiln-arc-lod1.glb"),
    load("empGrenade", "assets/models/emp-grenade-hero.glb"),
    load("handsRifle", "assets/models/fp-hands-rifle.glb"),
    load("handsScatter", "assets/models/fp-hands-scatter.glb"),
    load("handsRail", "assets/models/fp-hands-rail.glb"),
    load("handsArc", "assets/models/fp-hands-arc.glb"),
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

export function weaponGlb(id: WeaponId): GLTF | null {
  if (id === "rifle") return cache.vk9Rifle;
  if (id === "scatter") return cache.breakerScatter;
  if (id === "rail") return cache.longshoreRail;
  return cache.kilnArc;
}

export function handsGlb(id: WeaponId): GLTF | null {
  if (id === "rifle") return cache.handsRifle;
  if (id === "scatter") return cache.handsScatter;
  if (id === "rail") return cache.handsRail;
  return cache.handsArc;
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
