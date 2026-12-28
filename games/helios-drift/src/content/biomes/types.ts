import type { EnemyId } from "../enemies.ts";
import type { CommodityId } from "../commodities.ts";

export type BiomeId = "volcanic" | "crystal" | "jungle" | "shards" | "ocean" | "storm" | "twilight" | "wasteland";
export type ScatterKind = "rock" | "column" | "shard" | "canopy" | "fern" | "spore" | "spike" | "tower" | "rebar" | "spire" | "dune" | "slab";
export type FaunaKind = "skyray" | "crawler" | "beetle" | "strider";
export type WeatherKind = "none" | "ash" | "snow" | "spores" | "dust" | "mist";
export type SurfaceKind = "rock" | "grit" | "ice";

export interface FaunaDef {
  kind: FaunaKind;
  /** Number of creatures maintained in the explorer's vicinity. */
  count: number;
  scale: readonly [number, number];
  /** Primary iridescent carapace/scale pigment. */
  color: number;
  /** Secondary dorsal/wing trim pigment. */
  accent: number;
  /** Bioluminescent / thermal accent colour. */
  glow: number;
  /** Metres above ground for aerial gliders; omit for surface creatures. */
  altitude?: readonly [number, number];
  /** Locomotion speed, m/s. */
  speed: number;
}

/** What standing outside does, per second at full exposure. Zero for things that do not happen here. */
export interface Hazards {
  /** Suit damage from heat, and the share of it the hull takes when landed. */
  heat: number;
  cold: number;
  radiation: number;
  /** Lightning strikes a minute near the player. */
  lightning: number;
  /** Crosswind on a landing ship, m/s. */
  wind: number;
  /** Tonnes the ice carries before it cracks. 0 where the ground is solid. */
  iceLimit: number;
  /** Eruptions a minute near the player. */
  geysers: number;
  /** 0 to 1. How much of the radar and scanner is lost inside hazard pockets. */
  scramble: number;
}

export interface ForageDef {
  /** Chance each instance is edible this session, 0 to 1. */
  chance: number;
  /** What the cutter gathers from one plant. Keep lean so hunting stays worth it. */
  drops: readonly { item: CommodityId; units: number }[];
  /** Seconds of cutter beam to gather one plant. */
  gather: number;
  /** Seconds until a gathered plant regrows in place. */
  regrow: number;
}

export interface ScatterDef {
  kind: ScatterKind;
  /** Copies in one 180 m cell of open ground. */
  count: number;
  scale: readonly [number, number];
  color: number;
  /** Emissive accent, for things that glow. */
  glow?: number;
  /** Seen from far off, so it is drawn over a wider ring of cells. */
  far?: boolean;
  /** Radius that blocks walking, at scale 1. */
  solid?: number;
  /** Steepest ground it stands on, 0 to 1. */
  slope?: number;
  /** Follows the terrain normal instead of standing upright. */
  lean?: boolean;
  /** Surface forage. Omit on barren or purely mineral scatter. */
  forage?: ForageDef;
}

export type BedId = "wind" | "life" | "lava" | "glass" | "static";

export interface BiomeDef {
  name: string;
  /** One line for the scanner. */
  tag: string;
  gravity: number;
  air: {
    /** At the surface, with 1 like Earth. Drag, sound and sky all read it. */
    density: number;
    scale: number;
    scatter: number;
    glow: number;
    /** Extra fog near the ground, as roughly the share lost over two kilometres. */
    haze: number;
  };
  ground: { low: number; mid: number; high: number; steep: number; accent: number; detail: SurfaceKind };
  /** Heights in metres where low ground gives way to middle, and middle to high. */
  bands: readonly [number, number];
  /** Emissive ground: lava, spores, fallout. */
  glow: { color: number; strength: number };
  sea: { level: number; kind: "lava" | "water"; color: number } | null;
  clouds: { cover: number; height: number; color: number } | null;
  weather: { kind: WeatherKind; amount: number; color: number };
  hazards: Hazards;
  /** What the place sounds like, the note its music sits on in semitones, and how uneasy the chords are, 0 to 1. */
  sound: { bed: BedId; root: number; dark: number };
  scatter: readonly ScatterDef[];
  /** Native alien wildlife adapted to this biome. */
  fauna: readonly FaunaDef[];
  /** `light` is the sun's height it forms in, -1 to 1. Only matters on worlds that do not turn. */
  deposits: readonly { item: CommodityId; weight: number; units: readonly [number, number]; light?: readonly [number, number] }[];
  guards: readonly EnemyId[];
  /** Mineral spires that hang in the air near deposits. */
  floaters: number;
  /** Shown when the player steps outside. */
  warning: string;
}

export const CALM: Hazards = { heat: 0, cold: 0, radiation: 0, lightning: 0, wind: 0, iceLimit: 0, geysers: 0, scramble: 0 };
