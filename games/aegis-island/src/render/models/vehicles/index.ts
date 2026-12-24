import type { VehicleKind } from "../../../content/vehicles.ts";
import type { Rig, Workshop } from "../workshop.ts";
import { rover } from "./rover.ts";
import { skiff } from "./skiff.ts";

export const VEHICLE_RIGS: Readonly<Record<VehicleKind, (w: Workshop) => Rig>> = { rover, skiff };
