import type { ChassisId } from "../../../content/enemies.ts";
import type { Enemy } from "../enemy.ts";
import { Biped } from "./biped.ts";
import { Hover } from "./hover.ts";
import { Quadruped } from "./quadruped.ts";
import type { Chassis } from "./types.ts";

export type { Chassis } from "./types.ts";

const CHASSIS: Readonly<Record<ChassisId, new (e: Enemy) => Chassis>> = { hover: Hover, biped: Biped, quadruped: Quadruped };

export const createChassis = (e: Enemy): Chassis => new CHASSIS[e.def.chassis](e);
