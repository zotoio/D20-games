import { idsOf, table, type Table } from "@demos/core";

/** A place the road goes through in a rift. The first half says how it looks, the second what the road does there. */
export interface DimensionDef {
  name: string;
  /** Mirrors in its fractal, and where on the zone's own colours it sits, 0 to 1. */
  fold: number;
  hue: number;
  /** Metres one stretch may swing across and climb, and the chance that it rolls right over. */
  sway: number;
  climb: number;
  twist: number;
  /** Relative weight of each kind of row laid across the road. */
  rows: { gates: number; pads: number; crystals: number; pillars: number; comb: number };
}

const DIMENSION_ROWS = {
  fern: { name: "Fern Cathedral", fold: 5, hue: 0.12, sway: 34, climb: 8, twist: 0.1, rows: { gates: 3, pads: 1, crystals: 3, pillars: 1, comb: 0 } },
  lattice: { name: "Glass Lattice", fold: 8, hue: 0.55, sway: 22, climb: 5, twist: 0.35, rows: { gates: 2, pads: 2, crystals: 2, pillars: 3, comb: 2 } },
  coral: { name: "Coral Infinity", fold: 3, hue: 0.8, sway: 46, climb: 12, twist: 0.05, rows: { gates: 1, pads: 2, crystals: 4, pillars: 2, comb: 0 } },
  helix: { name: "Helix Deep", fold: 6, hue: 0.32, sway: 26, climb: 14, twist: 0.7, rows: { gates: 3, pads: 2, crystals: 1, pillars: 1, comb: 1 } },
  ember: { name: "Ember Mandala", fold: 12, hue: 0.95, sway: 40, climb: 6, twist: 0.2, rows: { gates: 1, pads: 1, crystals: 2, pillars: 3, comb: 3 } },
  tide: { name: "Tidal Mind", fold: 4, hue: 0.68, sway: 50, climb: 10, twist: 0.15, rows: { gates: 2, pads: 3, crystals: 2, pillars: 1, comb: 1 } },
} satisfies Record<string, DimensionDef>;
export type DimensionId = keyof typeof DIMENSION_ROWS;
export const DIMENSIONS: Table<DimensionId, DimensionDef> = table<DimensionId, DimensionDef>(DIMENSION_ROWS);
export const DIMENSION_IDS = idsOf(DIMENSIONS);

type Range = readonly [low: number, high: number];

/** What is different about driving somewhere. Each number is drawn between two bounds, so no two visits are quite alike. */
export interface LawDef {
  name: string;
  /** One line for the driver, said on the way in. */
  line: string;
  /** 1 rolls the road up into a tube with no edges, `radius` metres across the half of it. */
  curl: 0 | 1;
  radius: Range;
  /** 1 takes the floor away: brake climbs and drift dives. */
  fly: 0 | 1;
  /** Pull towards the dark line that wanders over the road, m/s². */
  pull: Range;
  /** Shares of the usual gravity, grip and top speed. */
  gravity: Range;
  grip: Range;
  top: Range;
}

const LAW_ROWS = {
  plain: { name: "Open road", line: "The road bends as you go", curl: 0, radius: [9, 9], fly: 0, pull: [0, 0], gravity: [1, 1], grip: [1, 1], top: [1, 1] },
  tube: { name: "Inside the tube", line: "No edges. Drive up the walls and over the top", curl: 1, radius: [8.6, 11], fly: 0, pull: [0, 0], gravity: [0.9, 1.2], grip: [0.95, 1.2], top: [1.04, 1.14] },
  flight: { name: "Free flight", line: "No floor. Brake to climb, drift to dive", curl: 0, radius: [9, 9], fly: 1, pull: [0, 0], gravity: [1, 1], grip: [0.7, 0.95], top: [1.06, 1.16] },
  well: { name: "Gravity well", line: "The dark line pulls. Skim it for speed, never touch it", curl: 0, radius: [9, 9], fly: 0, pull: [13, 21], gravity: [1.3, 1.9], grip: [0.9, 1.1], top: [1.02, 1.1] },
  mirror: { name: "Mirror ice", line: "Hardly any grip, and you weigh nothing. Steer early", curl: 0, radius: [9, 9], fly: 0, pull: [0, 0], gravity: [0.35, 0.6], grip: [0.2, 0.34], top: [1.1, 1.2] },
} satisfies Record<string, LawDef>;
export type LawId = keyof typeof LAW_ROWS;
export const LAWS: Table<LawId, LawDef> = table<LawId, LawDef>(LAW_ROWS);
export const LAW_IDS = idsOf(LAWS);
/** The law of a rift that a boost opens. */
export const HOME: LawId = "plain";

/** Where a psychic missile sends someone, and which laws may hold on the other side. */
export interface PortalDef {
  name: string;
  /** 0 a throat of light, 1 a disc with nothing in the middle, 2 a pane of another place. */
  look: 0 | 1 | 2;
  laws: readonly LawId[];
}
const PORTAL_ROWS = {
  wormhole: { name: "Wormhole", look: 0, laws: ["tube", "flight"] },
  blackHole: { name: "Black hole", look: 1, laws: ["well", "tube"] },
  otherSide: { name: "Other dimension", look: 2, laws: ["flight", "mirror", "well"] },
} satisfies Record<string, PortalDef>;
export type PortalId = keyof typeof PORTAL_ROWS;
export const PORTALS: Table<PortalId, PortalDef> = table<PortalId, PortalDef>(PORTAL_ROWS);
export const PORTAL_IDS = idsOf(PORTALS);
