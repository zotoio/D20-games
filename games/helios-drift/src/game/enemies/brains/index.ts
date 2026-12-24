import type { BrainId } from "../../../content/enemies.ts";
import type { Brain } from "../foe.ts";
import { broadside } from "./broadside.ts";
import { flank } from "./flank.ts";
import { patrol } from "./patrol.ts";
import { stalk } from "./stalk.ts";
import { turret } from "./turret.ts";

export const BRAINS: Readonly<Record<BrainId, Brain>> = { flank, broadside, patrol, turret, stalk };
