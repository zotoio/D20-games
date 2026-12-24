import { idsOf, table, type Table } from "@demos/core";
import type { BiomeId } from "./biomes/types.ts";

export type BodyId = "meridian" | "cinder" | "verdance" | "vitrea" | "carthage" | "shards" | "tempest" | "keraunos" | "nereid";

export interface BodyDef {
  name: string;
  kind: "planet" | "moon" | "belt" | "giant";
  /** Null for a world with nowhere to land. */
  biome: BiomeId | null;
  /** What it circles, and how far out in gigametres (millions of km). */
  parent: BodyId | null;
  orbit: number;
  /** Built radius in metres, about a hundredth of the real one. 0 for a belt. */
  radius: number;
  /** Real radius in km, for how large it looks from far away. */
  realRadius: number;
  /** Seconds for one turn. 0 keeps one face to the star. */
  day: number;
  tint: number;
  sites: number;
  wrecks: number;
  /** 0 to 1. Chance that a crossing from or to here meets trouble. */
  risk: number;
  blurb: string;
}

const ROWS: Record<BodyId, BodyDef> = {
  meridian: { name: "Meridian", kind: "planet", biome: "twilight", parent: null, orbit: 41, radius: 56_000, realRadius: 5600, day: 0, tint: 0xc07a5c, sites: 34, wrecks: 6, risk: 0.35, blurb: "Locked to the star. People only ever lived on the line." },
  cinder: { name: "Cinder", kind: "planet", biome: "volcanic", parent: null, orbit: 68, radius: 52_000, realRadius: 5200, day: 1500, tint: 0xd0562a, sites: 36, wrecks: 4, risk: 0.3, blurb: "The system's smithy. Titanium for whoever can stand the heat." },
  verdance: { name: "Verdance", kind: "planet", biome: "jungle", parent: null, orbit: 124, radius: 60_000, realRadius: 6100, day: 1800, tint: 0x4f9a80, sites: 36, wrecks: 5, risk: 0.2, blurb: "The only thing alive out here, and it glows." },
  vitrea: { name: "Vitrea", kind: "moon", biome: "crystal", parent: "verdance", orbit: 0.46, radius: 38_000, realRadius: 1700, day: 2400, tint: 0xa9c6da, sites: 32, wrecks: 8, risk: 0.08, blurb: "Verdance's moon. Cold, quiet and close to the bar." },
  carthage: { name: "Carthage", kind: "planet", biome: "wasteland", parent: null, orbit: 178, radius: 58_000, realRadius: 6000, day: 1700, tint: 0xa6a060, sites: 38, wrecks: 10, risk: 0.45, blurb: "Eleven billion people, once. The reactors outlived them." },
  shards: { name: "The Shards", kind: "belt", biome: "shards", parent: null, orbit: 262, radius: 0, realRadius: 0, day: 3600, tint: 0x9a8468, sites: 0, wrecks: 3, risk: 0.55, blurb: "A moon that broke. Good metal, bad neighbours." },
  tempest: { name: "Tempest", kind: "giant", biome: null, parent: null, orbit: 430, radius: 0, realRadius: 69_000, day: 1200, tint: 0xc9a070, sites: 0, wrecks: 0, risk: 0.3, blurb: "Bands wider than worlds. Nothing lands here twice." },
  keraunos: { name: "Keraunos", kind: "moon", biome: "storm", parent: "tempest", orbit: 0.92, radius: 46_000, realRadius: 2900, day: 2000, tint: 0xc4a06a, sites: 34, wrecks: 5, risk: 0.35, blurb: "Tempest's near moon, dragged through its weather." },
  nereid: { name: "Nereid", kind: "planet", biome: "ocean", parent: null, orbit: 640, radius: 57_000, realRadius: 5900, day: 2100, tint: 0xbcd3dc, sites: 34, wrecks: 6, risk: 0.4, blurb: "Far enough out that nobody comes to get you." },
};

export const BODIES: Table<BodyId, BodyDef> = table<BodyId, BodyDef>(ROWS);
export const BODY_IDS = idsOf(BODIES);
/** Everywhere a ship can be sent. */
export const PORTS_OF_CALL = BODY_IDS.filter((b) => BODIES[b].biome !== null);
