import { idsOf, table, type Table } from "@demos/core";

export type CommodityId =
  | "nickel" | "titanium" | "iridium" | "platinum" | "cryoisotope" | "organics" | "biosample" | "hydrate" | "pearl" | "helium3" | "lightglass" | "silica" | "nightcrystal" | "enriched" | "salvage" | "core" | "scrap"
  | "alloy" | "ingot" | "cryofuel" | "biogel" | "optics" | "fuelrod" | "components"
  | "food" | "medicine" | "machinery";

export interface CommodityDef {
  name: string;
  kind: "raw" | "refined" | "goods";
  /** Credits a unit, before any station has an opinion. */
  price: number;
  /** How far the market swings, 0 to 1. */
  swing: number;
  color: number;
  /** What a refinery makes from it: `per` units in for one out. */
  refine?: { to: CommodityId; per: number };
  /** Seconds of cutting for one unit, with the basic tool. */
  hardness?: number;
  /** Tonnes of drive fuel one unit makes, mixed with the reaction ice in the tank jackets. */
  fuel?: number;
  /** What eating one unit restores: pilot health and days of ship supplies. */
  nourishment?: { health: number; days: number };
}

const ROWS: Record<CommodityId, CommodityDef> = {
  nickel: { name: "Nickel-iron", kind: "raw", price: 22, swing: 0.2, color: 0x9a8a78, hardness: 0.55, refine: { to: "alloy", per: 4 } },
  titanium: { name: "Titanium ore", kind: "raw", price: 42, swing: 0.22, color: 0xa7b0b8, hardness: 0.8, refine: { to: "alloy", per: 2 } },
  iridium: { name: "Iridium ore", kind: "raw", price: 165, swing: 0.3, color: 0xe0d4b8, hardness: 1.5, refine: { to: "ingot", per: 2 } },
  platinum: { name: "Platinum-group ore", kind: "raw", price: 128, swing: 0.28, color: 0xd8dbe0, hardness: 1.2, refine: { to: "ingot", per: 3 } },
  cryoisotope: { name: "Cryo-isotope", kind: "raw", price: 54, swing: 0.22, color: 0x9fd4f0, hardness: 0.65, refine: { to: "cryofuel", per: 2 } },
  organics: { name: "Organic resin", kind: "raw", price: 70, swing: 0.25, color: 0x5fc79a, hardness: 0.5, refine: { to: "biogel", per: 2 } },
  biosample: { name: "Bio-sample", kind: "raw", price: 205, swing: 0.35, color: 0xf07ab4, hardness: 0.9, refine: { to: "biogel", per: 1 } },
  hydrate: { name: "Cryo-hydrate", kind: "raw", price: 66, swing: 0.24, color: 0xbfe6ee, hardness: 0.7, refine: { to: "cryofuel", per: 2 } },
  pearl: { name: "Abyssal pearl", kind: "raw", price: 340, swing: 0.4, color: 0x4fd0c8, hardness: 1.4 },
  helium3: { name: "Helium-3", kind: "raw", price: 132, swing: 0.3, color: 0xf0e0a8, hardness: 0.8, refine: { to: "fuelrod", per: 3 } },
  lightglass: { name: "Lightning glass", kind: "raw", price: 240, swing: 0.34, color: 0xb8d4ff, hardness: 1.1, refine: { to: "optics", per: 1 } },
  silica: { name: "Solar silica", kind: "raw", price: 78, swing: 0.24, color: 0xf0c890, hardness: 0.7, refine: { to: "optics", per: 3 } },
  nightcrystal: { name: "Night-side crystal", kind: "raw", price: 188, swing: 0.32, color: 0x88c8e8, hardness: 1.2, refine: { to: "optics", per: 2 } },
  enriched: { name: "Enriched isotope", kind: "raw", price: 210, swing: 0.34, color: 0xb0e848, hardness: 1, refine: { to: "fuelrod", per: 2 } },
  salvage: { name: "Military salvage", kind: "raw", price: 150, swing: 0.3, color: 0x7c8a78, hardness: 0.9, refine: { to: "components", per: 1 } },
  core: { name: "Reactor core", kind: "raw", price: 520, swing: 0.35, color: 0xf0a040, hardness: 2.4 },
  scrap: { name: "Hull scrap", kind: "raw", price: 28, swing: 0.2, color: 0x8a7c6c, hardness: 0.45, refine: { to: "components", per: 5 } },
  alloy: { name: "Titanium alloy", kind: "refined", price: 125, swing: 0.2, color: 0xc2cad0 },
  ingot: { name: "Iridium ingot", kind: "refined", price: 460, swing: 0.26, color: 0xf2e6c8 },
  cryofuel: { name: "Cryo-fuel", kind: "refined", price: 168, swing: 0.24, color: 0x7fc4ec, fuel: 1.5 },
  biogel: { name: "Biogel", kind: "refined", price: 245, swing: 0.28, color: 0x7ee0b0 },
  optics: { name: "Precision optics", kind: "refined", price: 385, swing: 0.28, color: 0xd8ecff },
  fuelrod: { name: "Fuel rods", kind: "refined", price: 540, swing: 0.28, color: 0xd8f078, fuel: 6 },
  components: { name: "Ship components", kind: "refined", price: 215, swing: 0.22, color: 0xb09a70 },
  food: { name: "Provisions", kind: "goods", price: 24, swing: 0.24, color: 0xb8a070, nourishment: { health: 20, days: 1 } },
  medicine: { name: "Medical supplies", kind: "goods", price: 96, swing: 0.28, color: 0xe0dcd4 },
  machinery: { name: "Machine parts", kind: "goods", price: 74, swing: 0.24, color: 0x8a8f94 },
};

export const COMMODITIES: Table<CommodityId, CommodityDef> = table<CommodityId, CommodityDef>(ROWS);
export const COMMODITY_IDS = idsOf(COMMODITIES);
