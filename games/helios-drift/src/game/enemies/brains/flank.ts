import { Vector3 } from "three";
import type { Brain } from "../foe.ts";

const v = new Vector3();
const side = new Vector3();

/** Runs in shooting, breaks away close up, swings wide and comes again. */
export const flank: Brain = (f, s) => {
  f.phase += s.dt;
  const breaking = f.phase < 0;
  if (!breaking && s.distance < f.def.keep) {
    f.phase = -2.4 - Math.random();
    f.side = Math.random() < 0.5 ? 1 : -1;
  }
  v.copy(s.target).sub(f.pos).normalize();
  side.crossVectors(v, f.up).normalize().multiplyScalar(f.side);
  if (breaking) {
    // Past the target and off to one side, so it is never a straight tail chase.
    v.multiplyScalar(-0.35).addScaledVector(side, 1).addScaledVector(f.up, Math.sin(f.age * 0.7) * 0.6).normalize();
    s.face(v);
    s.go(v.multiplyScalar(f.def.speed * 1.25));
    return;
  }
  s.face(s.aim);
  const wide = Math.min(1, s.distance / 1500);
  s.go(v.addScaledVector(side, 0.5 * wide + 0.12).normalize().multiplyScalar(f.def.speed * (s.distance > 1400 ? 1.7 : 1)).addScaledVector(s.targetVel, 0.6));
  if (s.sights) s.shoot();
};
