import { Vector3 } from "three";
import type { Brain } from "../foe.ts";

const v = new Vector3();
const side = new Vector3();

/** Walks its target down, keeps at arm's length and circles while the gun cools. */
export const stalk: Brain = (f, s) => {
  v.copy(s.target).sub(f.pos).addScaledVector(f.up, -v.dot(f.up)).normalize();
  side.crossVectors(v, f.up).normalize().multiplyScalar(f.side);
  s.face(s.aim);
  const cooling = f.burst <= 0 || s.distance < f.def.keep;
  if (s.distance > f.def.keep * 1.4) s.go(v.addScaledVector(side, 0.25).normalize().multiplyScalar(f.def.speed));
  else if (cooling) s.go(side.multiplyScalar(f.def.speed * 0.8).addScaledVector(v, s.distance < f.def.keep * 0.7 ? -f.def.speed * 0.6 : 0));
  else s.go(v.set(0, 0, 0));
  if (Math.sin(f.age * 0.37) > 0.996) f.side = f.side === 1 ? -1 : 1;
  if (s.sights) s.shoot();
};
