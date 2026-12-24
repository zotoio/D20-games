import { Vector3 } from "three";
import type { Brain } from "../foe.ts";

const v = new Vector3();
const side = new Vector3();

/** Heavy and patient: closes to gun range, then circles there with its guns on the target. */
export const broadside: Brain = (f, s) => {
  v.copy(s.target).sub(f.pos).normalize();
  side.crossVectors(v, f.up).normalize().multiplyScalar(f.side);
  const off = (s.distance - f.def.keep) / f.def.keep;
  const press = Math.max(-1, Math.min(1, off * 1.6));
  s.go(v.multiplyScalar(press).addScaledVector(side, 1 - Math.abs(press) * 0.6).normalize().multiplyScalar(f.def.speed * (s.distance > f.def.range ? 1.8 : 1)).addScaledVector(s.targetVel, s.distance > f.def.keep ? 0.7 : 0.2));
  s.face(s.aim);
  // Losing the shield makes it turn the other way.
  if (f.shield <= 0 && f.phase === 0) {
    f.phase = 1;
    f.side = f.side === 1 ? -1 : 1;
  }
  if (s.sights) s.shoot();
};
