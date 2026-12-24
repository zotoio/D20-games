import type { BodyId } from "./bodies.ts";

/** What the windows look out on behind the title page. Angles are in degrees. */
export const VISTA: {
  body: BodyId;
  /** Height in radii of the world. */
  height: number;
  /** How far round from noon the ship is, so part of the world is in shadow. */
  phase: number;
  /** Which way the light comes across the glass: 0 from the right, 90 from above. */
  light: number;
  /** Where the middle of the world sits, right of and above straight ahead. */
  across: number;
  lift: number;
  /** How far the head turns to face the world on an upright screen, where the menu stands below it instead of beside it. */
  tall: { across: number; lift: number };
  /** Degrees a second round the world. */
  drift: number;
} = { body: "cinder", height: 1.75, phase: 108, light: 146, across: 21, lift: 7, tall: { across: 19, lift: -12 }, drift: 0.22 };
