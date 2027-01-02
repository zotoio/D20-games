import type { ItemId } from "./items.ts";
import type { Span } from "./units.ts";
import type { WeaponId } from "./weapons.ts";

export type CrateTier = 1 | 2 | 3;

export interface CrateDef {
  prompt: string;
  /** One of these is always inside. */
  weapons: readonly WeaponId[];
  shards: number;
  /** One more item from this list. */
  bonus: readonly ItemId[];
}

export const CRATES: Readonly<Record<CrateTier, CrateDef>> = {
  1: { prompt: "Open supply crate", weapons: [], shards: 0, bonus: [] },
  2: { prompt: "Open armoured crate", weapons: [], shards: 1, bonus: ["cell", "emp", "med"] },
  3: { prompt: "Open vault cache", weapons: ["rail", "arc"], shards: 2, bonus: ["cell", "emp", "med"] },
};

/** Particular crates that also hold a weapon, whatever their tier. */
export const PLACED_WEAPONS: Readonly<Record<string, WeaponId>> = {};

/** Every crate holds rounds for the starting weapons. Repeats in these lists make an entry more likely. */
export const CRATE_AMMO: readonly WeaponId[] = ["pistol", "rifle", "rifle", "hmg", "scatter", "arc", "rail", "flame"];
export const CRATE_ITEMS: readonly ItemId[] = ["med", "med", "cell", "emp"];
export const CRATE_ROUNDS: Readonly<Record<WeaponId, Span>> = { pistol: [12, 24], rifle: [30, 60], hmg: [40, 80], scatter: [6, 12], rail: [2, 5], flame: [20, 40], arc: [2, 5] };
