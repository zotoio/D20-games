import { idsOf, table, type Table } from "@demos/core";

/** One slice of a hull: distance along it (nose is positive), half width, height of the top and bottom, and how square it is. */
export type Slice = readonly [z: number, half: number, top: number, bottom: number, square: number];
export interface Pod {
  x: number;
  y: number;
  z: number;
  slices: readonly Slice[];
}
export interface Fin {
  /** Corners as [x, y, z], mirrored to the other side. */
  points: readonly (readonly [number, number, number])[];
  thick: number;
}

export interface CraftDef {
  name: string;
  line: string;
  /** Metres per second with nothing helping. */
  top: number;
  /** Metres per second squared from a standstill. */
  accel: number;
  /** How fast sideways slip dies away, per second. */
  grip: number;
  /** Radians per second at full lock. */
  turn: number;
  /** The same while drifting. */
  driftTurn: number;
  /** How fast a drift charges, 1 is normal. */
  charge: number;
  mass: number;
  /** Seconds of Overdrive from a full gauge. */
  overdrive: number;
  paint: { hull: number; trim: number; glow: number; film: readonly [number, number] };
  hull: readonly Slice[];
  canopy: { z: number; y: number; length: number; width: number; height: number };
  pods: readonly Pod[];
  fins: readonly Fin[];
  thrusters: readonly { x: number; y: number; z: number; r: number }[];
  /** A drive ring round the tail, for craft that have one. */
  ring: { z: number; r: number; tube: number } | null;
}

const ROWS = {
  halcyon: {
    name: "Halcyon",
    line: "Even-handed. Learns the road with you.",
    top: 84, accel: 34, grip: 6.4, turn: 1.12, driftTurn: 1.7, charge: 1, mass: 900, overdrive: 5,
    paint: { hull: 0xdfe6ea, trim: 0x1b2430, glow: 0x5ff2e2, film: [180, 520] },
    hull: [[2.9, 0.05, 0.02, -0.08, 2], [2.1, 0.34, 0.14, -0.16, 2.2], [1, 0.62, 0.3, -0.24, 2.4], [-0.4, 0.78, 0.42, -0.28, 2.6], [-1.6, 0.66, 0.38, -0.24, 2.8], [-2.3, 0.42, 0.26, -0.14, 3]],
    canopy: { z: 0.35, y: 0.3, length: 1.5, width: 0.4, height: 0.32 },
    pods: [{ x: 1.35, y: -0.02, z: -0.5, slices: [[1.5, 0.06, 0.05, -0.05, 2], [0.9, 0.26, 0.2, -0.2, 2.4], [-0.6, 0.32, 0.24, -0.24, 2.6], [-1.6, 0.26, 0.2, -0.2, 2.4]] }],
    fins: [
      { points: [[0.6, 0.05, 0.5], [1.3, 0, 0.1], [1.3, 0, -1.2], [0.6, 0.08, -1.3]], thick: 0.08 },
      { points: [[1.4, 0.18, -1], [1.75, 0.95, -2.1], [1.75, 0.95, -2.6], [1.4, 0.18, -2.1]], thick: 0.06 },
    ],
    thrusters: [{ x: 1.35, y: -0.02, z: -2.15, r: 0.24 }, { x: 0, y: 0.06, z: -2.35, r: 0.2 }],
    ring: null,
  },
  morpho: {
    name: "Morpho",
    line: "All wing. Lives sideways, charges fast.",
    top: 80, accel: 36, grip: 5.2, turn: 1.18, driftTurn: 1.98, charge: 1.32, mass: 720, overdrive: 4.6,
    paint: { hull: 0x2438c8, trim: 0x0c1024, glow: 0xff62c8, film: [260, 680] },
    hull: [[2.1, 0.06, 0.03, -0.05, 2], [1.4, 0.42, 0.18, -0.12, 2], [0.3, 0.7, 0.32, -0.2, 2.2], [-0.9, 0.56, 0.3, -0.18, 2.4], [-1.9, 0.24, 0.18, -0.08, 2.4]],
    canopy: { z: 0.35, y: 0.22, length: 1.2, width: 0.42, height: 0.3 },
    pods: [],
    fins: [
      { points: [[0.4, 0.05, 1.5], [1.9, 0.22, 0.9], [2.35, 0.5, -0.5], [1.7, 0.2, -1.5], [0.4, 0, -1]], thick: 0.09 },
      { points: [[0.3, 0, -0.8], [1.3, -0.05, -1.3], [1.55, 0.02, -2.4], [0.7, 0, -2.3]], thick: 0.07 },
      { points: [[2.2, 0.42, -0.1], [2.55, 1.05, -1.1], [2.5, 1, -1.5], [2.2, 0.42, -0.9]], thick: 0.05 },
    ],
    thrusters: [{ x: 0.5, y: 0.05, z: -1.95, r: 0.24 }],
    ring: null,
  },
  monolith: {
    name: "Monolith",
    line: "Twin slabs. Goes through what others go round.",
    top: 86, accel: 29, grip: 7.4, turn: 1.02, driftTurn: 1.5, charge: 0.86, mass: 1500, overdrive: 5.6,
    paint: { hull: 0x15181c, trim: 0xe8b23a, glow: 0xffa928, film: [320, 760] },
    hull: [[1.7, 0.36, 0.1, -0.12, 4], [0.9, 0.5, 0.34, -0.2, 4], [-0.6, 0.55, 0.42, -0.22, 5], [-1.8, 0.5, 0.36, -0.2, 5]],
    canopy: { z: 0.55, y: 0.3, length: 1.1, width: 0.38, height: 0.26 },
    pods: [{ x: 1.22, y: 0, z: 0, slices: [[2.7, 0.2, 0.02, -0.3, 5], [2.2, 0.36, 0.18, -0.36, 6], [0, 0.42, 0.34, -0.38, 6], [-2, 0.42, 0.42, -0.36, 6], [-2.5, 0.36, 0.34, -0.3, 6]] }],
    fins: [
      { points: [[0.45, 0.12, 0.8], [0.9, 0.08, 0.8], [0.9, 0.08, -1.5], [0.45, 0.12, -1.5]], thick: 0.2 },
      { points: [[0, 0.86, -1.6], [1.3, 0.8, -1.7], [1.3, 0.8, -2.3], [0, 0.86, -2.2]], thick: 0.07 },
      { points: [[1.22, 0.3, -1.5], [1.24, 0.84, -1.8], [1.24, 0.84, -2.3], [1.22, 0.3, -2.3]], thick: 0.08 },
    ],
    thrusters: [{ x: 1.22, y: 0.02, z: -2.55, r: 0.3 }, { x: 0.3, y: 0.05, z: -1.85, r: 0.16 }],
    ring: null,
  },
  quicksilver: {
    name: "Quicksilver",
    line: "A needle through a ring. Fastest, and least forgiving.",
    top: 91, accel: 31, grip: 6, turn: 0.98, driftTurn: 1.56, charge: 1.05, mass: 780, overdrive: 4.4,
    paint: { hull: 0xb9c0c8, trim: 0x3a0f2c, glow: 0xb08cff, film: [120, 420] },
    hull: [[3.9, 0.03, 0.02, -0.03, 2], [2.4, 0.2, 0.12, -0.12, 2], [0.6, 0.4, 0.26, -0.2, 2], [-0.9, 0.44, 0.32, -0.24, 2], [-2.2, 0.28, 0.24, -0.16, 2], [-2.7, 0.18, 0.16, -0.08, 2]],
    canopy: { z: 0.1, y: 0.22, length: 1.7, width: 0.28, height: 0.28 },
    pods: [{ x: 1.05, y: -0.05, z: 0.9, slices: [[1.1, 0.03, 0.03, -0.03, 2], [0.4, 0.14, 0.1, -0.1, 2], [-0.7, 0.16, 0.12, -0.12, 2], [-1.4, 0.06, 0.06, -0.06, 2]] }],
    fins: [
      { points: [[0.3, 0, 1.3], [1, -0.05, 0.9], [1, -0.05, 0.5], [0.3, 0, 0.3]], thick: 0.05 },
      { points: [[0.35, 0.04, -0.9], [1.35, 0.04, -1.7], [1.35, 0.04, -2.1], [0.35, 0.04, -1.9]], thick: 0.06 },
    ],
    thrusters: [{ x: 0, y: 0.05, z: -2.75, r: 0.26 }],
    ring: { z: -1.85, r: 1.4, tube: 0.13 },
  },
} satisfies Record<string, CraftDef>;

export type CraftId = keyof typeof ROWS;
export const CRAFTS: Table<CraftId, CraftDef> = table<CraftId, CraftDef>(ROWS);
export const CRAFT_IDS = idsOf(CRAFTS);
