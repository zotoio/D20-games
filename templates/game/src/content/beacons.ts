import { idsOf, table, type Table } from "@demos/core";

export interface BeaconDef {
  name: string;
  points: number;
  color: number;
  size: number;
  /** How often it turns up compared with the others. */
  common: number;
}

const ROWS = {
  ember: { name: "Ember", points: 1, color: 0xff7f33, size: 0.45, common: 6 },
  tide: { name: "Tide", points: 3, color: 0x3fd0c0, size: 0.35, common: 3 },
  star: { name: "Star", points: 10, color: 0xf0c35a, size: 0.25, common: 1 },
} satisfies Record<string, BeaconDef>;

export type BeaconKind = keyof typeof ROWS;
export const BEACONS: Table<BeaconKind, BeaconDef> = table<BeaconKind, BeaconDef>(ROWS);
export const BEACON_KINDS = idsOf(BEACONS);
