import type { WeaponId } from "../render/models.ts";

export type { WeaponId };

export type Team = "resistance" | "aegis" | "corsair";
export type DamageKind = WeaponId | "turret" | "ram" | "emp" | "blast" | "plasma" | "melee" | "fall" | "lava";

export interface WeaponDef {
  id: WeaponId;
  name: string;
  blurb: string;
  damage: number;
  pellets: number;
  /** Shots per second. */
  rate: number;
  auto: boolean;
  mag: number;
  maxReserve: number;
  reload: number;
  /** Cone half angle in radians: hip, aimed. */
  spread: readonly [number, number];
  recoil: number;
  range: number;
  falloff: number;
  zoom: number;
  /** Metres at which machines hear it. */
  noise: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  rifle: { id: "rifle", name: "VK-9 Pulse Rifle", blurb: "Steady automatic fire. Good at every range you can see.", damage: 15, pellets: 1, rate: 10.5, auto: true, mag: 36, maxReserve: 252, reload: 1.7, spread: [0.013, 0.0032], recoil: 0.0085, range: 380, falloff: 130, zoom: 1.35, noise: 85 },
  scatter: { id: "scatter", name: "Breaker Scattergun", blurb: "Nine slugs at once. Ends arguments inside fifteen metres.", damage: 12, pellets: 9, rate: 1.35, auto: false, mag: 6, maxReserve: 42, reload: 2.1, spread: [0.05, 0.034], recoil: 0.05, range: 75, falloff: 16, zoom: 1.2, noise: 95 },
  rail: { id: "rail", name: "Longshore Rail Lance", blurb: "Punches through one machine and into the next.", damage: 125, pellets: 1, rate: 0.95, auto: false, mag: 4, maxReserve: 24, reload: 2.4, spread: [0.02, 0.0004], recoil: 0.06, range: 850, falloff: 900, zoom: 3.4, noise: 140 },
  arc: { id: "arc", name: "Kiln Arc Launcher", blurb: "Lobs a bursting charge. Mind the blast.", damage: 95, pellets: 1, rate: 1.4, auto: false, mag: 5, maxReserve: 25, reload: 2.6, spread: [0.006, 0.003], recoil: 0.045, range: 300, falloff: 999, zoom: 1.2, noise: 110 },
};
export const WEAPON_ORDER: readonly WeaponId[] = ["rifle", "scatter", "rail", "arc"];

export type ItemId = "med" | "cell" | "emp" | "shard" | "keycard";

export const ITEMS: Record<ItemId, { name: string; blurb: string; max: number; use: string | null; key: "med" | "emp" | null }> = {
  med: { name: "Med-stim", blurb: "Restores health over two seconds.", max: 6, use: "Inject", key: "med" },
  cell: { name: "Repair cell", blurb: "Refills your shield, or repairs the vehicle you are in.", max: 6, use: "Charge", key: null },
  emp: { name: "EMP charge", blurb: "Stuns every machine within 14 metres for five seconds.", max: 5, use: "Throw", key: "emp" },
  shard: { name: "Data shard", blurb: "Stripped from AEGIS hardware. Spend them to tune your weapons.", max: 99, use: null, key: null },
  keycard: { name: "Kestrel keycard", blurb: "Opens the relay cage in Vault Kestrel.", max: 1, use: null, key: null },
};
export const ITEM_ORDER: readonly ItemId[] = ["med", "cell", "emp", "shard", "keycard"];

export const upgradeCost = (level: number): number => 2 + level;
export const MAX_UPGRADE = 3;
export const damageScale = (level: number): number => 1 + level * 0.15;

export type RelayId = "city" | "rainforest" | "caves" | "nexus";
export const RELAYS: readonly RelayId[] = ["city", "rainforest", "caves", "nexus"];
export const RELAY_NAMES: Record<RelayId, string> = { city: "Citadel Relay", rainforest: "Canopy Relay", caves: "Vault Relay", nexus: "Geothermal Nexus" };

export const BIOME_NAMES = { city: "Citadel District", volcano: "Ashfall Slopes", rainforest: "The Drowned Canopy", caves: "Kestrel Caverns", coast: "Landfall Coast" } as const;

/** Deterministic look-ups for corpses, crates and pickups all key off these string ids. */
export interface Ammo {
  mag: number;
  reserve: number;
}
