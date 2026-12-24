import { idsOf, table, type Table } from "@demos/core";

export type UpgradeId = "sensors" | "engine" | "tank" | "shield" | "guns" | "plating" | "laser" | "cutter" | "suit" | "reactor";

export interface UpgradeDef {
  name: string;
  note: string;
  /** Multiplier at each level, starting with none fitted. */
  steps: readonly [1, number, number, number];
  cost: readonly [number, number, number];
  /** Fitted to the ship and sold with it, or worn by the pilot and kept. */
  on: "ship" | "pilot";
}

const ROWS: Record<UpgradeId, UpgradeDef> = {
  sensors: { name: "Sensor suite", note: "Scan from higher up, resolve more, finish sooner.", steps: [1, 1.35, 1.8, 2.4], cost: [900, 2600, 6800], on: "ship" },
  engine: { name: "Drive tuning", note: "More thrust in flight and on the torch.", steps: [1, 1.15, 1.32, 1.5], cost: [1200, 3400, 8200], on: "ship" },
  tank: { name: "Auxiliary tanks", note: "More drive fuel.", steps: [1, 1.2, 1.45, 1.75], cost: [800, 2200, 5600], on: "ship" },
  shield: { name: "Shield coils", note: "Stronger shields that return faster.", steps: [1, 1.3, 1.7, 2.2], cost: [1100, 3000, 7600], on: "ship" },
  guns: { name: "Gun harmonics", note: "More damage from ship weapons.", steps: [1, 1.25, 1.55, 1.95], cost: [1100, 3100, 7800], on: "ship" },
  plating: { name: "Hull plating", note: "More hull, and slower cooking on hot ground.", steps: [1, 1.25, 1.55, 2], cost: [900, 2500, 6200], on: "ship" },
  laser: { name: "Mining emitters", note: "Ship lasers cut faster.", steps: [1, 1.4, 1.9, 2.6], cost: [700, 2000, 5200], on: "ship" },
  reactor: { name: "Reactor trim", note: "Weapon capacitor refills faster and life support draws less.", steps: [1, 1.2, 1.45, 1.8], cost: [1000, 2800, 7000], on: "ship" },
  cutter: { name: "Plasma cutter", note: "Hand tool cuts and burns harder.", steps: [1, 1.4, 1.9, 2.6], cost: [500, 1500, 4000], on: "pilot" },
  suit: { name: "Field suit", note: "Better against heat, cold and radiation. Carries more.", steps: [1, 1.4, 1.9, 2.6], cost: [600, 1800, 4600], on: "pilot" },
};

export const UPGRADES: Table<UpgradeId, UpgradeDef> = table<UpgradeId, UpgradeDef>(ROWS);
export const UPGRADE_IDS = idsOf(UPGRADES);
export const MAX_LEVEL = 3;
