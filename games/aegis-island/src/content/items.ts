import { idsOf, table, type Table } from "@demos/core";

export interface ItemDef {
  name: string;
  blurb: string;
  max: number;
  /** How many a new game starts with. */
  start: number;
  /** Button label in the inventory. Null when it cannot be used by hand. */
  use: string | null;
  /** Using it closes the inventory, because it happens out in the world. */
  closes?: boolean;
  /** The action that uses it directly, if any. */
  key: "med" | "emp" | null;
}

const ROWS = {
  med: { name: "Med-stim", blurb: "Restores health over two seconds.", max: 6, start: 2, use: "Inject", key: "med" },
  cell: { name: "Repair cell", blurb: "Refills your shield, or repairs the vehicle you are in.", max: 6, start: 1, use: "Charge", key: null },
  emp: { name: "EMP charge", blurb: "Stuns every machine within 14 metres for five seconds.", max: 5, start: 1, use: "Throw", closes: true, key: "emp" },
  shard: { name: "Data shard", blurb: "Stripped from AEGIS hardware. Spend them to tune your weapons.", max: 99, start: 0, use: null, key: null },
  keycard: { name: "Kestrel keycard", blurb: "Opens the relay cage in Vault Kestrel.", max: 1, start: 0, use: null, key: null },
} satisfies Record<string, ItemDef>;

export type ItemId = keyof typeof ROWS;
export const ITEMS: Table<ItemId, ItemDef> = table<ItemId, ItemDef>(ROWS);
export const ITEM_IDS = idsOf(ITEMS);
