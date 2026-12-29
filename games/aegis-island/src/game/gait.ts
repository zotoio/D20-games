/** Authored locomotion cycles. Playback rate is ground speed divided by these. */
/** Must match the planted-foot speeds locked into the retargeted clips. */
export const WALK_CYCLE_MPS = 1.15;
export const RUN_CYCLE_MPS = 5.6;
export const SPRINT_CYCLE_MPS = 7.2;
export const WALK_CYCLE_SEC = 32 / 24;
export const RUN_CYCLE_SEC = 22 / 24;
export const SPRINT_CYCLE_SEC = 16 / 24;
export const WALK_CYCLE_M = WALK_CYCLE_MPS * WALK_CYCLE_SEC;
export const RUN_CYCLE_M = RUN_CYCLE_MPS * RUN_CYCLE_SEC;
export const SPRINT_CYCLE_M = SPRINT_CYCLE_MPS * SPRINT_CYCLE_SEC;

/** Player footstep spacing, kept close to half a run cycle so bob matches footfalls. */
export const WALK_STEP_M = 1.72;
export const SPRINT_STEP_M = 2.15;
export const CROUCH_STEP_M = 1.45;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
