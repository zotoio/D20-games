import type { Vehicle } from "../vehicle.ts";

/** Vehicle gravity: ~9.81 m/s² scaled ~1.45× for snappy game feel (airborne downforce and a short gravity ramp while falling). */
export const GRAVITY = 9.81 * 1.45;

/** What is different between a craft on wheels and one on air. Holds no state: one object serves every vehicle. */
export interface Drive {
  /** Pushes and steers with nothing underneath it, and stirs up dust while idling. */
  readonly floats: boolean;
  /** Stops simulating once it has come to rest. */
  readonly parks: boolean;
  /** How far below its middle it tests for walls, and how far above for ground. */
  readonly sag: number;
  readonly reach: number;
  /** Height at which something holds it up here. */
  support(v: Vehicle, x: number, z: number, y: number): number;
  /** Share of its grip the weather leaves. */
  grip(v: Vehicle): number;
  /** How strongly steering turns it at this speed. */
  bite(forward: number, top: number): number;
  /** Applies vertical speed using 4-corner wheel/cushion heights and decides whether grounded. */
  settle(v: Vehicle, wheelGroundY: readonly [number, number, number, number], dt: number): void;
  /** What deep water does. */
  wade(v: Vehicle, dt: number): void;
  pose(v: Vehicle, dt: number): void;
}
