import { idsOf, table, type Table } from "@demos/core";
import type { BodyId } from "./bodies.ts";
import type { CommodityId } from "./commodities.ts";
import type { ShipId } from "./ships/types.ts";
import type { UpgradeId } from "./upgrades.ts";

export type StationId = "harrow" | "canopy" | "anvil" | "pike" | "ferry" | "tern" | "scrapline";
export type StationKind = "hub" | "spire" | "freeport" | "foundry";
export type ContractKind = "delivery" | "bounty" | "survey";

export interface StationDef {
  name: string;
  kind: StationKind;
  body: BodyId;
  /** On the ground at a spot, or in orbit above it. Degrees and metres. */
  site: { lat: number; lon: number; altitude: number; surface: boolean };
  /** What it pays over or under the going rate, by commodity. Anything not listed trades at 1. */
  wants: Partial<Record<CommodityId, number>>;
  /** What it keeps on the shelf. It buys everything. */
  stocks: readonly CommodityId[];
  refinery: boolean;
  ships: readonly ShipId[];
  upgrades: readonly UpgradeId[];
  contracts: readonly ContractKind[];
  /** Credits a tonne. */
  fuel: number;
  blurb: string;
}

/** What each kind of station is short of and what it makes. A station's own `wants` go on top. */
export const STATION_KINDS: Table<StationKind, { name: string; wants: Partial<Record<CommodityId, number>> }> = table<StationKind, { name: string; wants: Partial<Record<CommodityId, number>> }>({
  hub: { name: "Mining hub", wants: { nickel: 0.85, titanium: 0.88, platinum: 0.9, food: 1.4, machinery: 1.35, components: 1.3, medicine: 1.2 } },
  spire: { name: "Research spire", wants: { biosample: 1.3, organics: 1.15, pearl: 1.25, nightcrystal: 1.22, lightglass: 1.2, optics: 1.3, medicine: 0.8, biogel: 1.18 } },
  freeport: { name: "Free port", wants: { salvage: 1.25, core: 1.2, pearl: 1.15, scrap: 1.15, food: 0.85, biogel: 1.12, ingot: 1.12, fuelrod: 1.1 } },
  foundry: { name: "Industrial foundry", wants: { nickel: 1.25, titanium: 1.22, iridium: 1.2, platinum: 1.18, scrap: 1.3, silica: 1.2, enriched: 1.15, helium3: 1.2, alloy: 0.85, components: 0.85, machinery: 0.8 } },
});

const ALL_UPGRADES: readonly UpgradeId[] = ["sensors", "engine", "tank", "shield", "guns", "plating", "laser", "cutter", "suit", "reactor"];

const ROWS: Record<StationId, StationDef> = {
  harrow: { name: "Harrow Freeport", kind: "freeport", body: "vitrea", site: { lat: 14, lon: 20, altitude: 13_000, surface: false }, wants: { cryoisotope: 1.2, hydrate: 1.15 }, stocks: ["food", "medicine", "machinery", "scrap", "cryofuel"], refinery: false, ships: ["dart", "vanguard"], upgrades: ALL_UPGRADES, contracts: ["delivery", "bounty", "survey"], fuel: 52, blurb: "Bar, bunks and a board full of work. Everyone starts here." },
  canopy: { name: "Canopy Spire", kind: "spire", body: "verdance", site: { lat: 24, lon: -40, altitude: 17_000, surface: false }, wants: { biosample: 1.15 }, stocks: ["medicine", "food", "biogel", "optics"], refinery: false, ships: ["horizon"], upgrades: ["sensors", "suit", "cutter", "shield", "reactor"], contracts: ["survey", "delivery"], fuel: 60, blurb: "Xenobiologists with a budget. They pay for looking as well as for finding." },
  anvil: { name: "Anvil Foundry", kind: "foundry", body: "cinder", site: { lat: 8, lon: 64, altitude: 0, surface: true }, wants: { cryofuel: 1.35, food: 1.3 }, stocks: ["alloy", "components", "machinery", "nickel", "ingot"], refinery: true, ships: ["mule", "vanguard"], upgrades: ["engine", "tank", "plating", "laser", "guns", "reactor"], contracts: ["delivery", "bounty"], fuel: 66, blurb: "Built on the one lava plain that has stopped moving." },
  pike: { name: "Pike's Anchor", kind: "hub", body: "shards", site: { lat: 0, lon: 0, altitude: 0, surface: false }, wants: { fuelrod: 1.25 }, stocks: ["nickel", "titanium", "platinum", "cryofuel"], refinery: true, ships: ["mule", "dart"], upgrades: ["laser", "cutter", "tank", "plating", "engine", "guns"], contracts: ["bounty", "delivery", "survey"], fuel: 58, blurb: "A hub bolted to the largest rock nobody has mined yet." },
  scrapline: { name: "Scrapline Yard", kind: "foundry", body: "carthage", site: { lat: -18, lon: 110, altitude: 16_000, surface: false }, wants: { salvage: 1.3, core: 1.15 }, stocks: ["components", "scrap", "machinery", "fuelrod"], refinery: true, ships: ["vanguard", "mule"], upgrades: ["guns", "shield", "plating", "reactor", "engine"], contracts: ["bounty", "delivery"], fuel: 63, blurb: "Buys the old war by the tonne." },
  ferry: { name: "Ferryman's Rest", kind: "freeport", body: "keraunos", site: { lat: 30, lon: -95, altitude: 15_000, surface: false }, wants: { food: 1.35, medicine: 1.3, machinery: 1.25 }, stocks: ["helium3", "cryofuel", "food", "fuelrod"], refinery: false, ships: ["horizon", "dart"], upgrades: ["tank", "engine", "suit", "sensors", "shield"], contracts: ["delivery", "bounty", "survey"], fuel: 74, blurb: "Last fuel before the long dark, priced accordingly." },
  tern: { name: "Tern Deep", kind: "spire", body: "nereid", site: { lat: -12, lon: -20, altitude: 0, surface: true }, wants: { food: 1.6, medicine: 1.5, components: 1.45, machinery: 1.5, fuelrod: 1.3, biogel: 1.25 }, stocks: ["hydrate", "cryofuel", "optics"], refinery: false, ships: ["horizon"], upgrades: ["sensors", "suit", "cutter", "reactor", "tank"], contracts: ["survey", "delivery"], fuel: 82, blurb: "Bored into bedrock where the ice is thin. Pays well for groceries." },
};

export const STATIONS: Table<StationId, StationDef> = table<StationId, StationDef>(ROWS);
export const STATION_IDS = idsOf(STATIONS);
