import type { MechanicId } from "../../content/index.ts";
import type { MechanicFactory } from "../types.ts";
import {
  createCrowdedTable,
  createDarkHall,
  createOpenDoor,
  createStormPane,
  createUnquietBed,
} from "./stages.ts";

/** Exhaustive registry of the five night-house stages. Missing a key is a compile error. */
export const MECHANIC_REGISTRY: Readonly<Record<MechanicId, MechanicFactory>> = {
  unquiet_bed: createUnquietBed,
  crowded_table: createCrowdedTable,
  dark_hall: createDarkHall,
  storm_pane: createStormPane,
  open_door: createOpenDoor,
};
