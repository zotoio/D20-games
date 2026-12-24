import { Vector3 } from "three";
import type { Brain } from "../foe.ts";

const v = new Vector3();
const side = new Vector3();

/** Keeps to its post. Holds at range and strafes while it shoots, and goes home when the target leaves. */
export const patrol: Brain = (f, s) => {
  if (s.distance > f.def.sight * 1.3) {
    v.copy(f.home).sub(f.pos);
    const far = v.length();
    if (far > 5) s.face(v.clone().normalize());
    s.go(v.setLength(Math.min(far * 0.4, f.def.speed)));
    return;
  }
  v.copy(s.target).sub(f.pos).normalize();
  side.crossVectors(v, f.up).normalize();
  const press = Math.max(-1, Math.min(1, (s.distance - f.def.keep) / 160));
  s.face(s.aim);
  s.go(v.multiplyScalar(press * f.def.speed).addScaledVector(side, Math.sin(f.age * 0.8 + f.side) * f.def.speed * 0.6).addScaledVector(f.up, Math.cos(f.age * 0.55) * f.def.speed * 0.35));
  if (s.sights) s.shoot();
};
