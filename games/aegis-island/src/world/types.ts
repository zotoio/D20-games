export const WORLD_SIZE = 2048;
export const HALF = WORLD_SIZE / 2;
export const GRID = 1025;
export const CELL = WORLD_SIZE / (GRID - 1);
export const SEA_LEVEL = 0;
export const LAVA_LEVEL = 153;

export type BiomeId = "city" | "volcano" | "rainforest" | "caves" | "coast";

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

export type EnemyKind = "drone" | "mech" | "stalker";

export interface Garrison {
  id: string;
  x: number;
  z: number;
  y: number;
  radius: number;
  units: EnemyKind[];
}

export interface RelaySite {
  id: "city" | "rainforest" | "caves" | "nexus";
  name: string;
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
  tier: 1 | 2 | 3;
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

export type VehicleKind = "rover" | "skiff";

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
  canisters: CanisterSite[];
  npcs: NpcSite[];
  vehicles: VehicleSite[];
  spawn: { x: number; y: number; z: number; yaw: number };
}

export const BIOMES: readonly BiomeId[] = ["city", "volcano", "rainforest", "caves", "coast"];
/** Road distance is stored in 8 bits: value = (sd + ROAD_BIAS) / ROAD_SPAN. */
export const ROAD_BIAS = 8;
export const ROAD_SPAN = 32;
