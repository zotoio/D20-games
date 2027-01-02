import type { BufferGeometry } from "three";
import type { Plan } from "../../../content/species/index.ts";
import type { Genome } from "../../../world/breeding.ts";
import { Flesh } from "../flesh.ts";
import { beast } from "./beast.ts";
import { crawler } from "./crawler.ts";
import { fish } from "./fish.ts";
import { flyer } from "./flyer.ts";
import { jelly } from "./jelly.ts";
import { serpent } from "./serpent.ts";
import { strider } from "./strider.ts";
import type { BodyPlan, Shape } from "./plan.ts";

const PLANS: Readonly<Record<Plan, BodyPlan>> = { beast, hopper: beast, strider, crawler, flyer, fish, serpent, jelly };

export interface Carcass extends Shape {
  geometry: BufferGeometry;
}

/** Builds the mesh for one variant, already scaled to its own size. `detail` above 1 is for hero GLB export. */
export function grow(g: Genome, detail = 1): Carcass {
  const f = new Flesh(detail);
  const c = PLANS[g.species.plan](f, g);
  const k = g.scale;
  return { geometry: f.build(k), neck: [c.neck[0] * k, c.neck[1] * k, c.neck[2] * k], wave: [c.wave[0] * k, c.wave[1] / k, c.wave[2], c.wave[3]], height: c.height * k, radius: c.radius * k, length: c.length * k };
}
