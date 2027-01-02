import type { SeededRng } from "@demos/core";
import type { World } from "../types.ts";
import { caches } from "./caches.ts";
import { camp } from "./camp.ts";
import { caves } from "./caves.ts";
import { checkpoints } from "./checkpoints.ts";
import { city } from "./city.ts";
import { placer, type Placer, type Sites } from "./placer.ts";
import { rainforest } from "./rainforest.ts";
import { scatter } from "./scatter.ts";
import { volcano } from "./volcano.ts";

/**
 * Everything built on the island, in order. All of them draw from one random stream, so changing
 * the order, or what an earlier place draws, changes every island. Give a new place `rng.fork(name)`
 * and put it just before scatter, and existing islands keep their layout.
 */
const PLACES: readonly ((place: Placer) => void)[] = [camp, city, rainforest, caves, volcano, checkpoints, caches, scatter];

export function populate(world: World, rng: SeededRng, sites: Sites): void {
  const p = placer(world, rng, sites);
  for (const build of PLACES) build(p);
}
