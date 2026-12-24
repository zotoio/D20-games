import type { BiomeId } from "../biomes.ts";
import { CAVES } from "./caves.ts";
import { CITY } from "./city.ts";
import { COAST } from "./coast.ts";
import { RAINFOREST } from "./rainforest.ts";
import { VOLCANO } from "./volcano.ts";
import type { Species, SpeciesDef } from "./types.ts";

export * from "./types.ts";

/** Wildlife by biome. A biome without a list is a compile error. */
const BY_BIOME: Readonly<Record<BiomeId, readonly SpeciesDef[]>> = { coast: COAST, city: CITY, rainforest: RAINFOREST, caves: CAVES, volcano: VOLCANO };

export const SPECIES: readonly Species[] = (Object.keys(BY_BIOME) as BiomeId[]).flatMap((biome) => BY_BIOME[biome].map((s) => ({ ...s, biome })));
export const SPECIES_BY_ID: ReadonlyMap<string, Species> = new Map(SPECIES.map((s) => [s.id, s]));
export const speciesOf = (biome: BiomeId): readonly Species[] => SPECIES.filter((s) => s.biome === biome);
