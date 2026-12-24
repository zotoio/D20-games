import type { Brain } from "../foe.ts";

/** Does not move. Tracks, waits until it is sure, and fires in bursts. */
export const turret: Brain = (f, s) => {
  s.face(s.aim);
  f.phase = s.sights ? f.phase + s.dt : 0;
  if (f.phase > 0.5) s.shoot();
};
