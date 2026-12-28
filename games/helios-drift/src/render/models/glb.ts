import { loadGlb, publicAssetUrl } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { ShipId } from "../../content/ships/index.ts";

export interface HeliosGlbCache {
  pilot: GLTF | null;
  walker: GLTF | null;
  ships: Partial<Record<ShipId, GLTF>>;
}

const cache: HeliosGlbCache = {
  pilot: null,
  walker: null,
  ships: {},
};

const promises = {
  pilot: null as Promise<GLTF | null> | null,
  walker: null as Promise<GLTF | null> | null,
  ships: {} as Partial<Record<ShipId, Promise<GLTF | null>>>,
};

const SHIP_IDS: readonly ShipId[] = ["vanguard", "dart", "horizon", "mule"];

function safeLoad(relPath: string): Promise<GLTF | null> {
  return loadGlb(publicAssetUrl(relPath)).catch(() => null);
}

export function getPilotGlb(): GLTF | null {
  return cache.pilot;
}

export function loadPilotGlb(): Promise<GLTF | null> {
  if (cache.pilot) return Promise.resolve(cache.pilot);
  promises.pilot ??= safeLoad("assets/models/eva-pilot.glb").then((g) => {
    if (g) cache.pilot = g;
    return g;
  });
  return promises.pilot;
}

export function getWalkerGlb(): GLTF | null {
  return cache.walker;
}

export function loadWalkerGlb(): Promise<GLTF | null> {
  if (cache.walker) return Promise.resolve(cache.walker);
  promises.walker ??= safeLoad("assets/models/guardian-mech.glb").then((g) => {
    if (g) cache.walker = g;
    return g;
  });
  return promises.walker;
}

export function getShipGlb(id: ShipId): GLTF | null {
  return cache.ships[id] ?? null;
}

export function loadShipGlb(id: ShipId): Promise<GLTF | null> {
  if (cache.ships[id]) return Promise.resolve(cache.ships[id]!);
  promises.ships[id] ??= safeLoad(`assets/models/ships/${id}.glb`).then((g) => {
    if (g) cache.ships[id] = g;
    return g;
  });
  return promises.ships[id]!;
}

/** Preloads all Blender hero GLBs once on app startup so careers use them on Frame 1 with zero leaks. */
export function preloadHeliosGlbs(): Promise<void> {
  return Promise.all([loadPilotGlb(), loadWalkerGlb(), ...SHIP_IDS.map((id) => loadShipGlb(id))]).then(() => {});
}

// Kick off background preload immediately on module import.
if (typeof window !== "undefined") void preloadHeliosGlbs();
