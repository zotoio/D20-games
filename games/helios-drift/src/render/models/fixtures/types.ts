import type { RoomDef } from "../../../content/ships/index.ts";
import type { Kit, P3 } from "../../kit.ts";

/** Live displays. The view decides what each one says. */
export type ScreenKind = "nav" | "flight" | "tactical" | "systems" | "scan" | "power" | "cargo" | "refine" | "cryo";

export interface FixtureContext {
  /** The room it stands in, and where it stands, so a dash can reach the windows. */
  room: RoomDef;
  at: { x: number; y: number; z: number };
  /** Adds a display: width and height in metres, its middle and its tilt. */
  screen(kind: ScreenKind, w: number, h: number, pos: P3, rot?: P3): void;
}

/**
 * Builds one fixture around the middle of its footprint, on the floor, with its front towards +z.
 * `size` is its width, depth and height from the content table.
 */
export type FixtureModel = (k: Kit, size: readonly [number, number, number], c: FixtureContext) => void;
