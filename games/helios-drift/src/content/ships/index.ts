import { idsOf, table, type Table } from "@demos/core";
import { dart } from "./dart.ts";
import { horizon } from "./horizon.ts";
import { mule } from "./mule.ts";
import type { ShipDef, ShipId } from "./types.ts";
import { vanguard } from "./vanguard.ts";

export type * from "./types.ts";

export const SHIPS: Table<ShipId, ShipDef> = table<ShipId, ShipDef>({ dart, mule, vanguard, horizon });
export const SHIP_IDS = idsOf(SHIPS);
