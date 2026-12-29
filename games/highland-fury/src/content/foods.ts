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
  /** True when feeding this weird coastal treat rolls a heritable Highland lineage mutation! */
  readonly triggersMutation: boolean;
  /** Instant Highland Anger / Rage Charge surge on pickup/feed. */
  readonly rageBoost: number;
  /** True when feeding a friendly cow blooms a bonus mutated Gen 3+ calf into the herd! */
  readonly spawnsCalfBloom: boolean;
  /** Bioluminescent highlight for weird tide treats. */
  readonly glowing: boolean;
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
    triggersMutation: false,
    rageBoost: 0,
    spawnsCalfBloom: false,
    glowing: false,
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
    triggersMutation: false,
    rageBoost: 0,
    spawnsCalfBloom: false,
    glowing: false,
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
    triggersMutation: false,
    rageBoost: 0,
    spawnsCalfBloom: false,
    glowing: false,
  },
  kelpBun: {
    label: "Salted Sea-Kelp Bun",
    zone: "tide" as const,
    hungerRestore: 46,
    friendlinessGain: 15,
    fairBonus: 24,
    washRisk: true,
    spawnWeight: 2,
    baseHex: 0x2fd68e,
    accentHex: 0xf4df8c,
    triggersMutation: true,
    rageBoost: 0,
    spawnsCalfBloom: false,
    glowing: true,
  },
  heatherBerry: {
    label: "Fizzing Heather Berries",
    zone: "dry" as const,
    hungerRestore: 32,
    friendlinessGain: 11,
    fairBonus: 16,
    washRisk: false,
    spawnWeight: 2,
    baseHex: 0xc25496,
    accentHex: 0xffb3df,
    triggersMutation: false,
    rageBoost: 38,
    spawnsCalfBloom: false,
    glowing: true,
  },
  barnacleTruffle: {
    label: "Glowing Barnacle Truffle",
    zone: "tide" as const,
    hungerRestore: 52,
    friendlinessGain: 18,
    fairBonus: 32,
    washRisk: true,
    spawnWeight: 1,
    baseHex: 0x5ee0ff,
    accentHex: 0xffe48f,
    triggersMutation: true,
    rageBoost: 14,
    spawnsCalfBloom: true,
    glowing: true,
  },
});

export type FoodKind = keyof typeof FOODS;
export const FOOD_KINDS: readonly FoodKind[] = idsOf(FOODS);
export const LAND_FOOD_KINDS: readonly FoodKind[] = FOOD_KINDS.filter((k) => !FOODS[k].washRisk);
export const TIDE_FOOD_KINDS: readonly FoodKind[] = FOOD_KINDS.filter((k) => FOODS[k].washRisk);
export const MUTATION_FOOD_KINDS: readonly FoodKind[] = FOOD_KINDS.filter((k) => FOODS[k].triggersMutation);
