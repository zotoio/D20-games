import { idsOf, table } from "@demos/core";
import { PALETTE } from "./palette.ts";

export type ForageZone = "pasture" | "dry" | "tide";

export interface FoodDef {
  readonly label: string;
  readonly zone: ForageZone;
  readonly hungerRestore: number;
  readonly friendlinessGain: number;
  readonly fairBonus: number;
  readonly washRisk: boolean;
  readonly spawnWeight: number;
  readonly baseHex: number;
  readonly accentHex: number;
}

export const FOODS = table({
  seaweed: {
    label: "Salt Kelp",
    zone: "tide" as const,
    hungerRestore: 48,
    friendlinessGain: 10,
    fairBonus: 16,
    washRisk: true,
    spawnWeight: 3,
    baseHex: 0x3b6a4e,
    accentHex: 0x628c5a,
  },
  hay: {
    label: "Coastal Hay",
    zone: "pasture" as const,
    hungerRestore: 38,
    friendlinessGain: 7,
    fairBonus: 10,
    washRisk: false,
    spawnWeight: 4,
    baseHex: 0xc29e53,
    accentHex: 0x9b7938,
  },
  clover: {
    label: "Wild Clover",
    zone: "dry" as const,
    hungerRestore: 34,
    friendlinessGain: 9,
    fairBonus: 12,
    washRisk: false,
    spawnWeight: 3,
    baseHex: PALETTE.turfLushHex,
    accentHex: PALETTE.goldenBellHex,
  },
});

export type FoodKind = keyof typeof FOODS;
export const FOOD_KINDS: readonly FoodKind[] = idsOf(FOODS);
export const LAND_FOOD_KINDS: readonly FoodKind[] = FOOD_KINDS.filter((k) => !FOODS[k].washRisk);
export const TIDE_FOOD_KINDS: readonly FoodKind[] = FOOD_KINDS.filter((k) => FOODS[k].washRisk);
