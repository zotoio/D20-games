import type { BiomeId } from "../content/biomes.ts";
import type { CrateTier } from "../content/crates.ts";
import type { EnemyKind } from "../content/enemies.ts";
import type { RelayId } from "../content/relays.ts";
import type { WeaponId } from "../content/weapons.ts";
import type { VehicleKind } from "../content/vehicles.ts";

export const WORLD_SIZE = 2048;
export const HALF = WORLD_SIZE / 2;
export const GRID = 1025;
export const CELL = WORLD_SIZE / (GRID - 1);
export const SEA_LEVEL = 0;
export const LAVA_LEVEL = 153;

export interface Vec2 {
  x: number;
  z: number;
}

export type BoxMaterial = "concrete" | "dark" | "facade" | "metal" | "stone" | "hazard" | "glow" | "glowWarm" | "glowCool" | "canvas";

/** Yawed box. `y` is the underside. */
export interface Box {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yaw: number;
  mat: BoxMaterial;
  tint: number;
  solid: boolean;
}

export interface Placement {
  x: number;
  y: number;
  z: number;
  s: number;
  rot: number;
  kind: number;
}

export interface CaveNode {
  x: number;
  z: number;
  floor: number;
  r: number;
  height: number;
}

export interface CaveEdge {
  a: number;
  b: number;
  r: number;
  /** Set when endpoint `a` opens to the surface. */
  mouth: boolean;
}

export interface CaveMouth {
  x: number;
  z: number;
  /** Unit vector pointing into the hill. */
  dx: number;
  dz: number;
  floor: number;
}

export interface Landmark {
  id: string;
  name: string;
  biome: BiomeId;
  x: number;
  z: number;
  y: number;
  radius: number;
}

export interface Garrison {
  id: string;
  x: number;
  z: number;
  y: number;
  radius: number;
  units: EnemyKind[];
}

export interface RelaySite {
  id: RelayId;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface TerminalSite {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface CrateSite {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  tier: CrateTier;
}

export interface CanisterSite {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface NpcSite {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface VehicleSite {
  id: string;
  kind: VehicleKind;
  x: number;
  z: number;
  yaw: number;
}

export interface LightSite {
  x: number;
  y: number;
  z: number;
  color: number;
  intensity: number;
  range: number;
  /** Open flame: the renderer adds fire, sparks and smoke just below the light. */
  flame?: boolean;
}

export interface Road {
  id: string;
  points: { x: number; z: number; y: number }[];
  halfWidth: number;
  blend: number;
  paved: boolean;
}

export interface CityLayout {
  x: number;
  z: number;
  y: number;
  yaw: number;
  radius: number;
}

export type ShopKind = "general" | "food" | "workshop" | "cafe" | "radio" | "pharmacy";
export type FireKind = "brazier" | "cooking" | "barrel" | "wreck";
export type CrowdRole = "walker" | "chat" | "shopkeeper" | "cafe" | "carrier" | "kid" | "tender";
export type RoofKind = "gable" | "parapet" | "stepped" | "shed";
export type WallMat = "plaster" | "brick" | "corrugated" | "painted_wood" | "concrete";
export type StallGoods = "produce" | "fish" | "salvage" | "cloth" | "electronics" | "spices";

export interface CityBuildingMeta {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yaw: number;
  roof: RoofKind;
  wall: WallMat;
  tint: number;
  balconies: number;
  hasStairs: boolean;
  hasWaterTank: boolean;
  hasChimney: boolean;
  hasAntenna: boolean;
  damage: number;
  shutters: number;
}

export interface CityShop {
  id: string;
  kind: ShopKind;
  sign: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  awningColor: number;
  interiorColor: number;
  neonColor: number;
}

export interface CityStall {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  canopyColor: number;
  goods: StallGoods;
  hasLantern: boolean;
}

export interface CityFire {
  id: string;
  kind: FireKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
  intensity: number;
  smokeHeight: number;
  shimmer: boolean;
}

export interface CityWire {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  sag: number;
  laundry: boolean;
  stringBulbs: boolean;
}

export interface CitySteamVent {
  x: number;
  y: number;
  z: number;
  strength: number;
}

export interface CityFlag {
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: number;
  height: number;
}

export interface CityNeonSign {
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: number;
  label: string;
  vertical: boolean;
}

export interface CityGullFlock {
  x: number;
  y: number;
  z: number;
  radius: number;
  count: number;
}

export interface CityCrowdSpawn {
  id: string;
  role: CrowdRole;
  x: number;
  y: number;
  z: number;
  yaw: number;
  waypoints: { x: number; z: number }[];
  suit: number;
  armor: number;
  accent: number;
  skin: number;
  scale: number;
  speed: number;
}

export interface CityData {
  marketCenter: { x: number; y: number; z: number; size: number };
  buildings: CityBuildingMeta[];
  shops: CityShop[];
  stalls: CityStall[];
  fires: CityFire[];
  wires: CityWire[];
  alleys: { x: number; y: number; z: number; yaw: number; len: number; width: number }[];
  steamVents: CitySteamVent[];
  flags: CityFlag[];
  neonSigns: CityNeonSign[];
  gulls: CityGullFlock[];
  crowd: CityCrowdSpawn[];
}

export interface CacheSite {
  id: string;
  weapon: WeaponId;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface World {
  seed: number;
  height: Float32Array;
  /** RGBA: jungle, sand, rock, concrete. */
  splatA: Uint8Array;
  /** RGBA: lava, ash, encoded road distance, paved. */
  splatB: Uint8Array;
  biome: Uint8Array;
  roads: Road[];
  city: CityLayout;
  volcano: { x: number; z: number; rim: number; base: number };
  forest: { x: number; z: number; radius: number };
  highland: { x: number; z: number; radius: number };
  caveNodes: CaveNode[];
  caveEdges: CaveEdge[];
  mouths: CaveMouth[];
  boxes: Box[];
  trees: Placement[];
  rocks: Placement[];
  crystals: Placement[];
  pylons: { x: number; y: number; z: number; h: number }[];
  lights: LightSite[];
  landmarks: Landmark[];
  garrisons: Garrison[];
  relays: RelaySite[];
  terminals: TerminalSite[];
  crates: CrateSite[];
  caches: CacheSite[];
  canisters: CanisterSite[];
  npcs: NpcSite[];
  vehicles: VehicleSite[];
  spawn: { x: number; y: number; z: number; yaw: number };
  cityData?: CityData;
}

/** Road distance is stored in 8 bits: value = (sd + ROAD_BIAS) / ROAD_SPAN. */
export const ROAD_BIAS = 8;
export const ROAD_SPAN = 32;
