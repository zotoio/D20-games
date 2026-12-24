import type { FixtureKind } from "../fixtures.ts";
import type { WeaponId } from "../weapons.ts";

export type ShipId = "dart" | "mule" | "vanguard" | "horizon";

/** Ship space: x to starboard, y up, z aft. The main deck floor is y = 0 and the nose points along -z. */
export type Side = "fore" | "aft" | "port" | "starboard" | "roof";
export type RoomLook = "cockpit" | "living" | "industrial" | "medical" | "lab" | "hold" | "combat";

export interface WindowDef {
  side: Side;
  /** Along the wall. For the roof, along z. */
  from: number;
  to: number;
  /** Above the room's floor. Ignored for the roof. */
  sill: number;
  head: number;
}

export interface RoomDef {
  name: string;
  x: readonly [number, number];
  z: readonly [number, number];
  /** Floor and headroom. */
  y: number;
  h: number;
  look: RoomLook;
  /** Colour of the light fittings. */
  light: number;
  windows?: readonly WindowDef[];
}

export interface DoorDef {
  /** Two rooms with a shared wall. The opening is in `a`'s wall on `side`, centred `at` along it. */
  a: string;
  b: string;
  side: Exclude<Side, "roof">;
  at: number;
  w: number;
  h: number;
  /** Floor level, when it differs from room `a`'s. */
  y?: number;
}

/** Extra floor inside a room: a catwalk, a landing or a flight of stairs that climbs along one axis. */
export interface DeckDef {
  x: readonly [number, number];
  z: readonly [number, number];
  /** Height at the low and the high end of `along`. Equal for a flat deck. */
  y: readonly [number, number];
  along?: "x" | "z";
  look: "grate" | "stairs";
}

/** A thin barrier. Runs from one point to another at a height. */
export interface RailDef {
  from: readonly [number, number];
  to: readonly [number, number];
  y: number;
}

export interface FixtureSpot {
  kind: FixtureKind;
  x: number;
  z: number;
  /** Above y = 0. Defaults to the room's floor. */
  y?: number;
  /** Quarter turns anticlockwise seen from above. At 0 the front faces aft (+z). */
  turn?: 0 | 1 | 2 | 3;
  /** For `crates`: how the stack is laid out. */
  stack?: readonly [across: number, along: number, high: number];
  room: string;
}

export interface RampDef {
  room: string;
  side: Exclude<Side, "roof">;
  at: number;
  w: number;
  h: number;
}

export interface Interior {
  rooms: Readonly<Record<string, RoomDef>>;
  doors: readonly DoorDef[];
  decks: readonly DeckDef[];
  rails: readonly RailDef[];
  fixtures: readonly FixtureSpot[];
  ramp: RampDef;
}

export interface ShipDef {
  name: string;
  role: string;
  blurb: string;
  price: number;
  /** Tonnes, empty. */
  mass: number;
  /** Tonnes of drive fuel. */
  tank: number;
  /** Torch acceleration in m/s², unloaded. */
  torch: number;
  /** Hand flying: top speed, acceleration in m/s², and turn rate in rad/s. */
  top: number;
  thrust: number;
  turn: number;
  hull: number;
  shield: number;
  /** Shield regained per second at one power pip. */
  regen: number;
  crates: number;
  /** Edge of one crate in metres. */
  crateSize: number;
  /** Days of air and food for one, awake. */
  supplies: number;
  /** Life-support draw in kW, awake. */
  draw: number;
  weapon: WeaponId;
  muzzles: readonly (readonly [number, number, number])[];
  mining: { power: number; range: number; emitters: readonly (readonly [number, number, number])[] };
  /** Metres above the surface it can scan from, and share of the sites it resolves. */
  scanner: { range: number; detail: number; seconds: number };
  /** Main drive nozzles: position and radius. */
  nozzles: readonly (readonly [x: number, y: number, z: number, r: number])[];
  /** Boxes that stop bodies outside: centre and half size. */
  hullBoxes: readonly (readonly [number, number, number, number, number, number])[];
  /** Deck height above the ground when landed. */
  gear: number;
  /** Radius for hits and docking. */
  radius: number;
  /** Refines cargo in flight. */
  refinery: boolean;
  rover: boolean;
  interior: Interior;
}
