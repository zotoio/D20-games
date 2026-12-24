import type { Genome } from "../../../world/breeding.ts";
import type { Flesh, V3 } from "../flesh.ts";

/** The measurements the shader, hit tests and portraits need from a finished body. */
export interface Shape {
  /** Neck joint, in scaled metres. */
  neck: V3;
  /** Side-to-side wave: metres at full weight, waves per metre, share driven by movement, idle speed. */
  wave: [number, number, number, number];
  /** Height of the back, and half width, for hit tests and portraits. */
  height: number;
  radius: number;
  length: number;
}

/** Builds one kind of body into `f` and returns its measurements. */
export type BodyPlan = (f: Flesh, g: Genome) => Shape;
