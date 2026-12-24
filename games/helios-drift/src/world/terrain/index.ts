import type { BiomeId } from "../../content/biomes/index.ts";
import { crystal } from "./crystal.ts";
import { jungle } from "./jungle.ts";
import { ocean } from "./ocean.ts";
import { shards } from "./shards.ts";
import { storm } from "./storm.ts";
import { twilight } from "./twilight.ts";
import type { TerrainFn } from "./types.ts";
import { volcanic } from "./volcanic.ts";
import { wasteland } from "./wasteland.ts";

export type * from "./types.ts";

export const TERRAIN: Readonly<Record<BiomeId, TerrainFn>> = { volcanic, crystal, jungle, shards, ocean, storm, twilight, wasteland };
