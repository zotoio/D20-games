import type { UpgradeDef } from "@demos/campaign";
import { idsOf, table, type Table } from "@demos/core";

/**
 * What an upgrade can change: shares of top speed, grip, Overdrive, rate of fire, softness against darts and recovery of
 * the mind, metres of reach for both powers, and seconds behind a portal.
 */
export type Perk = "top" | "grip" | "overdrive" | "rate" | "plating" | "mind" | "push" | "missile" | "stay";

/** What the shop sells. One level adds `each` to `perk`. */
export interface ShopDef extends UpgradeDef {
  name: string;
  line: string;
  group: "Ship" | "Mind";
  perk: Perk;
  each: number;
}

const p = (points: number, bonus = 0) => ({ points, bonus });
const ROWS = {
  engine: { name: "Engine", line: "2% more top speed and pull", group: "Ship", perk: "top", each: 0.02, prices: [p(500), p(900), p(1500)] },
  grip: { name: "Magnets", line: "8% more grip", group: "Ship", perk: "grip", each: 0.08, prices: [p(350), p(650), p(1100)] },
  coil: { name: "Overdrive coil", line: "8% longer Overdrive, deeper into the zoom", group: "Ship", perk: "overdrive", each: 0.08, prices: [p(500), p(900), p(1500)] },
  cannon: { name: "Pulse cannon", line: "Fires 15% faster", group: "Ship", perk: "rate", each: 0.15, prices: [p(400), p(800), p(1300)] },
  plating: { name: "Plating", line: "Darts slow you a quarter less", group: "Ship", perk: "plating", each: 0.25, prices: [p(400), p(800)] },
  push: { name: "Mind push", line: "Hurls a rival off the road or into the cliffs. More reach with each level", group: "Mind", perk: "push", each: 25, prices: [p(300, 1), p(700, 1), p(1200, 2)] },
  missile: { name: "Portal missile", line: "Sends a rival through a hole in space. Follow if you dare. More reach with each level", group: "Mind", perk: "missile", each: 45, prices: [p(600, 2), p(1000, 2), p(1600, 3)] },
  focus: { name: "Focus", line: "The mind recovers 20% faster", group: "Mind", perk: "mind", each: 0.2, prices: [p(400, 1), p(800, 1), p(1300, 2)] },
  anchor: { name: "Anchor", line: "Two more seconds on the other side of a portal", group: "Mind", perk: "stay", each: 2, prices: [p(400, 1), p(800, 2)] },
} satisfies Record<string, ShopDef>;
export type UpgradeId = keyof typeof ROWS;
export const SHOP: Table<UpgradeId, ShopDef> = table<UpgradeId, ShopDef>(ROWS);
export const UPGRADE_IDS = idsOf(SHOP);
export type Loadout = Record<UpgradeId, number>;

/** A single race lends both powers of the mind, so that they can be tried before they are bought. */
export const LOAN: Loadout = { engine: 0, grip: 0, coil: 0, cannon: 0, plating: 0, push: 1, missile: 1, focus: 0, anchor: 0 };

/** What a loadout adds up to. */
export function perksOf(loadout: Loadout): Record<Perk, number> {
  const out: Record<Perk, number> = { top: 0, grip: 0, overdrive: 0, rate: 0, plating: 0, mind: 0, push: 0, missile: 0, stay: 0 };
  for (const id of UPGRADE_IDS) out[SHOP[id].perk] += SHOP[id].each * loadout[id];
  return out;
}
