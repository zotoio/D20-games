import { idsOf, table, type Table } from "@demos/core";
import { palette, type Palette } from "./palette.ts";

export interface CircuitDef {
  name: string;
  line: string;
  seed: number;
  bpm: number;
  /** Root note of the bass as a MIDI number, and the scale it walks. */
  root: number;
  scale: readonly number[];
  /** Chord roots, in scale steps, one bar each. */
  chords: readonly number[];
  /** The arpeggio: which note of the chord each sixteenth plays, or -1 for a rest. */
  arp: readonly number[];
  /** Drums when nothing special is happening. */
  groove: "four" | "broken";
  shape: {
    /** `loop` bends a circle, `knot` weaves over and under itself. */
    kind: "loop" | "knot";
    points: number;
    radius: number;
    /** How far the outline strays from its base shape, 0 to 1. */
    wander: number;
    /** Lowest and highest point of the road, in metres above zero. */
    low: number;
    high: number;
    hills: number;
    halfWidth: number;
    /** Full rolls of the road per lap. */
    corkscrews: number;
    /** Bank angle for a bend of 100 m, in radians. */
    bank: number;
  };
  ground: "canyon" | "atoll" | "void";
  /** Water surface, or null. */
  water: number | null;
  /** Trackside buildings stand on the ground, or hang from the ribbon and roll with it. */
  anchor: "ground" | "ribbon";
  /** Relative weight of each kind of trackside building. */
  architecture: { density: number; arch: number; equalizer: number; monolith: number; crystal: number; float: number };
  scatter: { trees: number; reeds: number; spires: number; rocks: number };
  features: { ramps: number; pads: number; crystals: number };
  moons: number;
  aurora: { curtains: number; tunnels: number };
  haze: number;
  lapTurn: number;
  zones: readonly Palette[];
}

const ROWS = {
  canyon: {
    name: "Chromatic Canyon",
    line: "Banked ribbons between banded mesas",
    seed: 1968,
    bpm: 132,
    root: 33,
    scale: [0, 2, 3, 5, 7, 8, 10],
    chords: [0, 5, 3, 4],
    arp: [0, -1, 1, 2, -1, 3, 2, -1],
    groove: "four",
    shape: { kind: "loop", points: 15, radius: 430, wander: 0.34, low: 14, high: 58, hills: 3, halfWidth: 11.5, corkscrews: 0, bank: 0.62 },
    ground: "canyon",
    water: null,
    anchor: "ground",
    architecture: { density: 0.34, arch: 1.2, equalizer: 1, monolith: 1.6, crystal: 1.6, float: 0.35 },
    scatter: { trees: 130, reeds: 1, spires: 0, rocks: 0 },
    features: { ramps: 4, pads: 9, crystals: 42 },
    moons: 1,
    aurora: { curtains: 3, tunnels: 1 },
    haze: 0.0016,
    lapTurn: 8,
    zones: [
      palette({ zenith: "7.5PB 2/9", horizon: "5YR 7/11", sun: "10YR 9/6", ground: "10R 3/7", strata: "5YR 5/11", contour: "5BG 8/7", rail: "2.5BG 8/8", accent: "5RP 5/14", flora: "2.5G 7/10", water: "5B 4/6" }),
      palette({ zenith: "2.5P 2/8", horizon: "2.5RP 6/12", sun: "5YR 8/8", ground: "5P 2.5/7", strata: "5RP 4/12", contour: "5Y 8.5/10", rail: "5Y 8.5/11", accent: "5B 6/9", flora: "10BG 7/8", water: "5PB 4/8" }),
      palette({ zenith: "5BG 2/6", horizon: "7.5G 7/8", sun: "2.5GY 9/7", ground: "10BG 2.5/5", strata: "2.5BG 5/8", contour: "5RP 7/12", rail: "5RP 6/14", accent: "10YR 7/12", flora: "7.5RP 6/13", water: "5BG 4/6" }),
      palette({ zenith: "5PB 1.8/9", horizon: "10R 6/12", sun: "7.5YR 8/9", ground: "2.5YR 3/8", strata: "10RP 5/12", contour: "10B 8/6", rail: "10B 7.5/8", accent: "2.5Y 8/12", flora: "5GY 7.5/10", water: "5B 4/6" }),
    ],
  },
  mirage: {
    name: "Liquid Mirage",
    line: "Causeways skimming a mercury sea",
    seed: 1973,
    bpm: 124,
    root: 36,
    scale: [0, 2, 4, 5, 7, 9, 11],
    chords: [0, 3, 5, 4],
    arp: [3, 2, 1, 0, 2, 1, 0, -1],
    groove: "four",
    shape: { kind: "loop", points: 13, radius: 455, wander: 0.4, low: 5, high: 27, hills: 4, halfWidth: 12.5, corkscrews: 0, bank: 0.5 },
    ground: "atoll",
    water: 0,
    anchor: "ground",
    architecture: { density: 0.24, arch: 1.4, equalizer: 0.7, monolith: 0.6, crystal: 1, float: 1.6 },
    scatter: { trees: 80, reeds: 0.8, spires: 46, rocks: 0 },
    features: { ramps: 5, pads: 10, crystals: 40 },
    moons: 2,
    aurora: { curtains: 4, tunnels: 0 },
    haze: 0.0013,
    lapTurn: -7,
    zones: [
      palette({ zenith: "5PB 4/10", horizon: "5YR 8.5/6", sun: "5Y 9/5", ground: "5RP 5/6", strata: "10YR 7.5/7", contour: "10BG 8/7", rail: "7.5BG 8/8", accent: "10R 6/13", flora: "5BG 7/8", water: "7.5B 5/7" }),
      palette({ zenith: "10P 3/9", horizon: "10RP 7.5/9", sun: "10YR 9/7", ground: "2.5P 4/7", strata: "5RP 7/9", contour: "5Y 8.5/9", rail: "7.5Y 8.5/9", accent: "10B 6/9", flora: "5RP 6/12", water: "5P 5/7" }),
      palette({ zenith: "10B 3/8", horizon: "2.5BG 8/6", sun: "2.5GY 9/5", ground: "10G 4/5", strata: "2.5Y 7.5/7", contour: "5RP 7/11", rail: "2.5RP 6.5/12", accent: "2.5Y 8/12", flora: "10GY 7.5/9", water: "2.5BG 5/7" }),
      palette({ zenith: "2.5PB 2.5/9", horizon: "2.5YR 7.5/10", sun: "7.5YR 8.5/9", ground: "10PB 3.5/8", strata: "2.5YR 6.5/10", contour: "7.5B 8/6", rail: "5B 7.5/8", accent: "7.5RP 6/13", flora: "2.5G 7/9", water: "10PB 4.5/8" }),
    ],
  },
  astral: {
    name: "Astral Mobius",
    line: "A rolling ribbon with no horizon",
    seed: 2001,
    bpm: 140,
    root: 31,
    scale: [0, 1, 3, 5, 7, 8, 10],
    chords: [0, 1, 5, 3],
    arp: [0, 2, 3, 1, 3, 2],
    groove: "broken",
    shape: { kind: "knot", points: 21, radius: 370, wander: 0.12, low: 0, high: 150, hills: 3, halfWidth: 11, corkscrews: 2, bank: 0.7 },
    ground: "void",
    water: null,
    anchor: "ribbon",
    architecture: { density: 0.24, arch: 0.45, equalizer: 2.2, monolith: 0.6, crystal: 0.6, float: 1.5 },
    scatter: { trees: 34, reeds: 0.35, spires: 0, rocks: 150 },
    features: { ramps: 3, pads: 11, crystals: 44 },
    moons: 4,
    aurora: { curtains: 5, tunnels: 3 },
    haze: 0.0009,
    lapTurn: 11,
    zones: [
      palette({ zenith: "7.5PB 1/7", horizon: "10PB 3/11", sun: "5B 9/3", ground: "5PB 2.5/6", strata: "10P 4/9", contour: "7.5BG 8/7", rail: "10BG 8/8", accent: "5RP 6/13", flora: "2.5BG 7/8", water: "5B 4/6" }),
      palette({ zenith: "10P 1/6", horizon: "5RP 3.5/11", sun: "10R 8.5/6", ground: "10P 2.5/6", strata: "5RP 4/10", contour: "5Y 8.5/9", rail: "2.5Y 8.5/11", accent: "10B 7/8", flora: "10YR 7.5/11", water: "5P 4/6" }),
      palette({ zenith: "5BG 1/4", horizon: "10G 3.5/8", sun: "5GY 9/6", ground: "10BG 2.5/5", strata: "5G 4/7", contour: "10RP 7/11", rail: "7.5GY 8.5/10", accent: "10P 6/12", flora: "5RP 6.5/12", water: "5BG 4/6" }),
      palette({ zenith: "10B 1/6", horizon: "2.5PB 3.5/11", sun: "2.5Y 9/6", ground: "2.5PB 2.5/7", strata: "7.5PB 4/11", contour: "10R 7/10", rail: "5RP 6.5/13", accent: "7.5Y 8.5/10", flora: "7.5B 7/8", water: "5B 4/6" }),
    ],
  },
} satisfies Record<string, CircuitDef>;

export type CircuitId = keyof typeof ROWS;
export const CIRCUITS: Table<CircuitId, CircuitDef> = table<CircuitId, CircuitDef>(ROWS);
export const CIRCUIT_IDS = idsOf(CIRCUITS);
