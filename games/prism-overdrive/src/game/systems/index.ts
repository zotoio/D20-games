import type { Race } from "../race.ts";
import { Breaking } from "./breaking.ts";
import { Drafting } from "./drafting.ts";
import { Driving } from "./driving.ts";
import { Fates } from "./fates.ts";
import { Gunning } from "./gunning.ts";
import { Hazards } from "./hazards.ts";
import { Looping } from "./looping.ts";
import { Motion } from "./motion.ts";
import { Pilots } from "./pilots.ts";
import { Psyche } from "./psyche.ts";
import { Rifting } from "./rifting.ts";
import { Scoring } from "./scoring.ts";
import { Splitting } from "./splitting.ts";
import { Standings } from "./standings.ts";
import { Strewn } from "./strewn.ts";
import { Wrathing } from "./wrathing.ts";

/** Every system, in the order it runs. */
const REGISTRY = {
  pilots: (r: Race) => new Pilots(r),
  rifting: (r: Race) => new Rifting(r),
  driving: (r: Race) => new Driving(r),
  fates: (r: Race) => new Fates(r),
  breaking: (r: Race) => new Breaking(r),
  motion: (r: Race) => new Motion(r),
  strewn: (r: Race) => new Strewn(r),
  hazards: (r: Race) => new Hazards(r),
  drafting: (r: Race) => new Drafting(r),
  splitting: (r: Race) => new Splitting(r),
  gunning: (r: Race) => new Gunning(r),
  psyche: (r: Race) => new Psyche(r),
  wrathing: (r: Race) => new Wrathing(r),
  scoring: (r: Race) => new Scoring(r),
  looping: (r: Race) => new Looping(r),
  standings: (r: Race) => new Standings(r),
};

export type Systems = { readonly [K in keyof typeof REGISTRY]: ReturnType<(typeof REGISTRY)[K]> };

export const createSystems = (r: Race): Systems => Object.fromEntries(Object.entries(REGISTRY).map(([name, make]) => [name, make(r)])) as unknown as Systems;
