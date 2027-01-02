import { clamp } from "@demos/core";
import { oceanPresence } from "../audio/ocean-mix.ts";
import { BIOMES, type BiomeId } from "../content/biomes.ts";
import { biomeAt } from "../world/sample.ts";
import { sampleShore, shoreGroundHeight, shoreOcclusion } from "../world/shore.ts";
import { SEA_LEVEL, type World } from "../world/types.ts";

export interface OceanScene {
  sea: number;
  seaPan: number;
  seaOcclusion: number;
  distance: number;
}

/** Shore-driven ocean presence, pan and city occlusion for a listener. */
export function oceanScene(world: World, x: number, y: number, z: number, yaw: number, biome?: BiomeId): OceanScene {
  const shore = sampleShore(world, x, z);
  const ground = shoreGroundHeight(world, x, z);
  const occlusion = shoreOcclusion(world, x, y, z, shore);
  const here = biome ?? biomeAt(world, x, z);
  const sea = oceanPresence(shore.distance, ground - SEA_LEVEL, BIOMES[here].sound.sea, occlusion);
  const reach = Math.max(4, shore.distance);
  const right = shore.dirX * Math.cos(yaw) - shore.dirZ * Math.sin(yaw);
  const seaPan = shore.distance < 1.5 ? 0 : clamp((right / reach) * Math.min(reach, 28) * 0.85, -1, 1);
  return { sea, seaPan, seaOcclusion: occlusion, distance: shore.distance };
}
