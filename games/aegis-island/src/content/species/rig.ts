import type { Plan } from "./types.ts";

/** Named bones the gun-impact work can hang ragdolls and hit regions on. */
export const PLAN_BONES: Readonly<Record<Plan, readonly string[]>> = {
  beast: ["root", "spine", "chest", "neck", "head", "jaw", "tail", "thigh.FL", "shin.FL", "foot.FL", "thigh.FR", "shin.FR", "foot.FR", "thigh.BL", "shin.BL", "foot.BL", "thigh.BR", "shin.BR", "foot.BR"],
  hopper: ["root", "spine", "head", "thigh.L", "shin.L", "foot.L", "thigh.R", "shin.R", "foot.R", "arm.L", "arm.R"],
  strider: ["root", "spine", "neck", "head", "tail", "thigh.L", "shin.L", "foot.L", "thigh.R", "shin.R", "foot.R"],
  crawler: ["root", "spine", "head", "leg0.L", "foot0.L", "leg0.R", "foot0.R", "leg1.L", "foot1.L", "leg1.R", "foot1.R", "leg2.L", "foot2.L", "leg2.R", "foot2.R", "leg3.L", "foot3.L", "leg3.R", "foot3.R"],
  flyer: ["root", "spine", "head", "wing.L", "wing.R", "tail"],
  fish: ["root", "spine", "head", "tail"],
  serpent: ["root", "spine.0", "spine.1", "spine.2", "spine.3", "spine.4", "spine.5", "head"],
  jelly: ["root", "bell", "tentacle.0", "tentacle.1", "tentacle.2", "tentacle.3", "tentacle.4", "tentacle.5", "tentacle.6", "tentacle.7"],
};

export type BodyRegion = "head" | "neck" | "chest" | "belly" | "hip" | "limb" | "tail" | "wing" | "body";

/** Picks a body region from a hit in the animal's local space (Y up, head toward -Z). */
export function regionOf(plan: Plan, local: { x: number; y: number; z: number }, length: number, height: number): BodyRegion {
  const z = local.z / Math.max(0.05, length);
  const y = local.y / Math.max(0.05, height);
  if (plan === "flyer" && Math.abs(local.x) > length * 0.18) return "wing";
  if (z < -0.38 && y > 0.45) return "head";
  if (z < -0.22 && y > 0.35) return "neck";
  if (z > 0.32) return "tail";
  if (y < 0.38) return "limb";
  if (z < -0.05) return "chest";
  if (y < 0.55) return "belly";
  if (z > 0.12) return "hip";
  return "body";
}
