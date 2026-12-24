import type { VehicleDef } from "../../../content/vehicles.ts";
import { hover } from "./hover.ts";
import type { Drive } from "./types.ts";
import { wheels } from "./wheels.ts";

export { GRAVITY, type Drive } from "./types.ts";

export const DRIVES: Readonly<Record<VehicleDef["drive"], Drive>> = { wheels, hover };
