import { clamp01, idsOf, table, type Table } from "@demos/core";
import type { Weather } from "./weather.ts";

/** Drawn by render/ambience.ts. */
export type MotesId = "pollen" | "sparks";

export interface BiomeDef {
  name: string;
  /** Second line of the banner on arrival. `{action}` becomes the player's key for it. */
  tagline: string;
  /** What the island's weather turns into here. Change only what differs. */
  climate: (w: Weather) => Partial<Weather>;
  air: { fog: number; density: number; ambient: number };
  motes: MotesId | null;
  /** Base colour on the map, 0 to 255 per channel. */
  map: readonly [r: number, g: number, b: number];
  /** Footstep sound on dry open ground. */
  footstep: "step-soil" | "step-metal";
  sound: {
    /** Four chords as MIDI notes, over a D centre so crossfades between biomes stay in key. */
    chords: readonly (readonly number[])[];
    wind: number;
    /** Insects and night birds. */
    night: number;
    /** Daytime canopy. */
    jungle: number;
    /** Machine hum, which stops when AEGIS does. */
    city: number;
    /** How much of the sea carries this far. */
    sea: number;
  };
}

const ROWS = {
  city: {
    name: "Citadel District",
    tagline: "AEGIS holds every street",
    climate: () => ({}),
    air: { fog: 0x8d9298, density: 1.15, ambient: 1 },
    motes: "sparks",
    map: [104, 112, 116],
    footstep: "step-metal",
    sound: { chords: [[50, 56, 62, 65], [49, 56, 61, 64], [50, 56, 62, 65], [46, 53, 61, 65]], wind: 0.2, night: 0.16, jungle: 0, city: 0.28, sea: 0.04 },
  },
  volcano: {
    name: "Ashfall Slopes",
    tagline: "Watch the bright cracks",
    // Heat boils most rain off and lifts ash instead.
    climate: (w) => {
      const ash = Math.max(w.ash, w.rain * 0.7);
      return { ash, rain: w.rain * 0.3, fog: Math.max(w.fog * 0.7, ash * 0.35) };
    },
    air: { fog: 0x1e1716, density: 0.92, ambient: 0.56 },
    motes: null,
    map: [92, 68, 58],
    footstep: "step-soil",
    sound: { chords: [[38, 50, 57, 58], [39, 51, 58, 62], [38, 50, 57, 58], [36, 48, 55, 58]], wind: 0.55, night: 0.06, jungle: 0, city: 0, sea: 0.04 },
  },
  rainforest: {
    name: "The Drowned Canopy",
    tagline: "They hunt by sound here",
    climate: (w) => ({ rain: clamp01(w.rain * 1.25), fog: clamp01(w.fog + 0.1 + w.rain * 0.12), wind: w.wind * 0.7 }),
    air: { fog: 0x8fa596, density: 1.75, ambient: 1.05 },
    motes: "pollen",
    map: [58, 84, 60],
    footstep: "step-soil",
    sound: { chords: [[50, 57, 60, 65], [55, 58, 62, 65], [50, 57, 60, 65], [48, 58, 62, 67]], wind: 0.2, night: 0.6, jungle: 0.9, city: 0, sea: 0.05 },
  },
  caves: {
    name: "Kestrel Caverns",
    tagline: "Press {lights} for light",
    climate: (w) => ({ fog: clamp01(w.fog + w.cloud * 0.06) }),
    air: { fog: 0x9a978c, density: 1, ambient: 1 },
    motes: null,
    map: [112, 106, 84],
    footstep: "step-soil",
    sound: { chords: [[50, 57, 64, 69], [47, 57, 62, 66], [50, 57, 64, 69], [45, 57, 60, 64]], wind: 0.2, night: 0.16, jungle: 0, city: 0, sea: 0.03 },
  },
  coast: {
    name: "Landfall Coast",
    tagline: "Resistance ground",
    climate: (w) => ({ wind: w.wind * 1.25, fog: clamp01(w.fog * 1.1) }),
    air: { fog: 0xa9bcc2, density: 0.85, ambient: 1.05 },
    motes: null,
    map: [134, 128, 100],
    footstep: "step-soil",
    sound: { chords: [[50, 57, 62, 65], [46, 58, 62, 65], [53, 57, 60, 65], [48, 55, 60, 64]], wind: 0.4, night: 0.34, jungle: 0.12, city: 0, sea: 1 },
  },
} satisfies Record<string, BiomeDef>;

export type BiomeId = keyof typeof ROWS;
export const BIOMES: Table<BiomeId, BiomeDef> = table<BiomeId, BiomeDef>(ROWS);
/** Generated worlds store a biome as its index in this list, so new ones go at the end of the table. */
export const BIOME_IDS = idsOf(BIOMES);

/** The region inside the tunnels, and the one you are in when standing on the rock above them. */
export const UNDERGROUND: BiomeId = "caves";
export const ABOVE_TUNNELS: BiomeId = "coast";
