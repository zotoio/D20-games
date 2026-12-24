import { idsOf, table, type Table } from "@demos/core";
import type { Span, Vec3 } from "./units.ts";

export interface VehicleDef {
  name: string;
  /** Wheels grip the road and slow in water. Hover craft float over it and slide. */
  drive: "wheels" | "hover";
  hp: number;
  accel: number;
  top: number;
  boostTop: number;
  reverse: number;
  grip: number;
  slideGrip: number;
  turn: number;
  /** Half the wheelbase, and the hull's collision radius and height. */
  half: number;
  radius: number;
  height: number;
  /** Clearance above ground or water. */
  ride: number;
  /** How quickly it rolls to a stop, and how strongly slopes pull at it. */
  coast: number;
  slope: number;
  /** Driver's seat, driver's eyes, and the gun's muzzle from its mount. */
  seat: Vec3;
  eyes: Vec3;
  muzzle: number;
  /** Where dust leaves it, behind and below the middle. */
  dust: { back: number; below: number };
  /** Outside camera: distance behind and height above. */
  chase: { back: number; up: number };
  horn: "horn" | "horn-high";
  engine: {
    /** Gears it climbs through. 0 is one long sweep. */
    gears: number;
    /** Pitch in hertz at rest, and how far it climbs. */
    note: Span;
    whine: Span;
    whineBoost: number;
    whineLevel: number;
    whineLevelBoost: number;
    volume: number;
  };
}

const ROWS = {
  rover: {
    name: "Mule Rover", drive: "wheels",
    hp: 420, accel: 11, top: 23, boostTop: 34, reverse: 9, grip: 7.5, slideGrip: 1.5, turn: 1.9, half: 1.32, radius: 1.12, height: 2.3, ride: 0, coast: 0.55, slope: 0.72,
    seat: [-0.34, 1.5, 0.16], eyes: [-0.34, 1.62, -0.05], muzzle: -1.3, dust: { back: 1.3, below: 0 }, chase: { back: 7.6, up: 2.7 }, horn: "horn",
    engine: { gears: 4, note: [34, 74], whine: [420, 700], whineBoost: 0, whineLevel: 0.03, whineLevelBoost: 0.09, volume: 1 },
  },
  skiff: {
    name: "Heron Skiff", drive: "hover",
    hp: 260, accel: 15, top: 32, boostTop: 47, reverse: 11, grip: 1.7, slideGrip: 0.55, turn: 2.1, half: 1.2, radius: 1.15, height: 1.3, ride: 0.95, coast: 0.4, slope: 0.5,
    seat: [0, 1.12, 0.35], eyes: [0, 1.2, 0.25], muzzle: -0.6, dust: { back: 0.6, below: 0.9 }, chase: { back: 6.6, up: 2.2 }, horn: "horn-high",
    engine: { gears: 0, note: [62, 120], whine: [380, 1500], whineBoost: 240, whineLevel: 0.2, whineLevelBoost: 0, volume: 0.75 },
  },
} satisfies Record<string, VehicleDef>;

export type VehicleKind = keyof typeof ROWS;
export const VEHICLES: Table<VehicleKind, VehicleDef> = table<VehicleKind, VehicleDef>(ROWS);
export const VEHICLE_KINDS = idsOf(VEHICLES);
