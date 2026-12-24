import { idsOf, table, type Table } from "@demos/core";
import { crystal } from "./crystal.ts";
import { jungle } from "./jungle.ts";
import { ocean } from "./ocean.ts";
import { shards } from "./shards.ts";
import { storm } from "./storm.ts";
import { twilight } from "./twilight.ts";
import type { BiomeDef, BiomeId } from "./types.ts";
import { volcanic } from "./volcanic.ts";
import { wasteland } from "./wasteland.ts";

export type * from "./types.ts";

export const BIOMES: Table<BiomeId, BiomeDef> = table<BiomeId, BiomeDef>({ volcanic, crystal, jungle, shards, ocean, storm, twilight, wasteland });
export const BIOME_IDS = idsOf(BIOMES);
