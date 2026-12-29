import { idsOf } from "@demos/core";

export type BeachZone = "dune" | "dry" | "wet";

export interface FoodDef {
  readonly name: string;
  /** Hunger restored to a cow when fed (0..100 scale). */
  readonly nutrition: number;
  /** Score awarded to the player on feeding this item. */
  readonly points: number;
  /** Beach zone where this food spawns. */
  readonly zone: BeachZone;
  /** Relative spawn weight within non-tide food rolls. */
  readonly spawnWeight: number;
  /** Whether an incoming tide surge sweeps this item out to sea. */
  readonly washRisk: boolean;
  /** Whether this food spawns primarily from receding tide surges. */
  readonly tideSpawn: boolean;
  /** Grey-box semantic flat colour (hex). */
  readonly color: number;
  /** Accent stripe/highlight colour (hex). */
  readonly accentColor: number;
  /** Half-size in metres. */
  readonly radius: number;
  /** Scale step lift for musical feedback when fed. */
  readonly musicalLift: number;
}

/** Data table for every cow food type on the beach. */
export const FOODS = {
  seaweed: {
    name: "Seaweed",
    nutrition: 42,
    points: 26,
    zone: "wet",
    spawnWeight: 0,
    washRisk: true,
    tideSpawn: true,
    color: 0x2a8f5c,
    accentColor: 0x6de3a0,
    radius: 0.52,
    musicalLift: 4,
  },
  hay: {
    name: "Hay",
    nutrition: 26,
    points: 11,
    zone: "dry",
    spawnWeight: 3,
    washRisk: false,
    tideSpawn: false,
    color: 0xd9b13b,
    accentColor: 0xf4dc83,
    radius: 0.55,
    musicalLift: 2,
  },
  grass: {
    name: "Grass",
    nutrition: 22,
    points: 10,
    zone: "dune",
    spawnWeight: 3,
    washRisk: false,
    tideSpawn: false,
    color: 0x6ab344,
    accentColor: 0xa6e078,
    radius: 0.48,
    musicalLift: 0,
  },
} as const satisfies Record<string, FoodDef>;

export type FoodKind = keyof typeof FOODS;
export const FOOD_KINDS: readonly FoodKind[] = idsOf(FOODS);
export const TIDE_FOOD_KINDS: readonly FoodKind[] = FOOD_KINDS.filter((k) => FOODS[k].tideSpawn);
export const LAND_FOOD_KINDS: readonly FoodKind[] = FOOD_KINDS.filter((k) => !FOODS[k].tideSpawn && FOODS[k].spawnWeight > 0);
