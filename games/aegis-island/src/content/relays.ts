import { idsOf, table, type Table } from "@demos/core";
import type { ItemId } from "./items.ts";
import type { Vec3 } from "./units.ts";

export interface RelayDef {
  name: string;
  /** "outer" relays can be cut in any order. The "final" one waits for all of them, then has to be held. */
  role: "outer" | "final";
  /** Something the player must carry to reach the panel. */
  needs?: {
    item: ItemId;
    locked: string;
    /** Objective shown until they have it, and the person who can help. */
    goal: { title: string; detail: string; person: string; label: string };
  };
  scale: Vec3;
  /** Radius of the solid core. */
  core: number;
}

const ROWS = {
  city: { name: "Citadel Relay", role: "outer", scale: [1, 1, 1], core: 1.6 },
  rainforest: { name: "Canopy Relay", role: "outer", scale: [1, 1, 1], core: 1.6 },
  caves: {
    name: "Vault Relay",
    role: "outer",
    needs: { item: "keycard", locked: "Cage locked. Needs the Kestrel keycard", goal: { title: "Get into Vault Kestrel", detail: "The relay cage takes a keycard. Wick has one.", person: "wick", label: "Wick" } },
    scale: [0.82, 0.72, 0.82],
    core: 1.6,
  },
  nexus: { name: "Geothermal Nexus", role: "final", scale: [1.5, 1.5, 1.5], core: 2.5 },
} satisfies Record<string, RelayDef>;

export type RelayId = keyof typeof ROWS;
export const RELAYS: Table<RelayId, RelayDef> = table<RelayId, RelayDef>(ROWS);
export const RELAY_IDS = idsOf(RELAYS);
export const OUTER_RELAYS: readonly RelayId[] = RELAY_IDS.filter((r) => RELAYS[r].role === "outer");
export const FINAL_RELAY: RelayId = RELAY_IDS.find((r) => RELAYS[r].role === "final")!;
