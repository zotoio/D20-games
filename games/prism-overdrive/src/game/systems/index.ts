import type { Race } from "../race.ts";
import { Breaking } from "./breaking.ts";
import { Drafting } from "./drafting.ts";
import { Driving } from "./driving.ts";
import { Hazards } from "./hazards.ts";
import { Looping } from "./looping.ts";
import { Motion } from "./motion.ts";
import { Pilots } from "./pilots.ts";
import { Standings } from "./standings.ts";

/** Every system, in the order it runs. */
const REGISTRY = {
  pilots: (r: Race) => new Pilots(r),
  driving: (r: Race) => new Driving(r),
  breaking: (r: Race) => new Breaking(r),
  motion: (r: Race) => new Motion(r),
  hazards: (r: Race) => new Hazards(r),
  drafting: (r: Race) => new Drafting(r),
  looping: (r: Race) => new Looping(r),
  standings: (r: Race) => new Standings(r),
};

export type Systems = { readonly [K in keyof typeof REGISTRY]: ReturnType<(typeof REGISTRY)[K]> };

export const createSystems = (r: Race): Systems => Object.fromEntries(Object.entries(REGISTRY).map(([name, make]) => [name, make(r)])) as unknown as Systems;
