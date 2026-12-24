import type { EnemyKind } from "../../../content/enemies.ts";
import type { Rig, Workshop } from "../workshop.ts";
import { drone } from "./drone.ts";
import { mech } from "./mech.ts";
import { stalker } from "./stalker.ts";

/** Joint names must match what the kind's chassis animates. See game/enemies/chassis/. */
export const ENEMY_RIGS: Readonly<Record<EnemyKind, (w: Workshop) => Rig>> = { drone, mech, stalker };
