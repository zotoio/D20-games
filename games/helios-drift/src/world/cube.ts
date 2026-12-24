import type { V3 } from "./vec.ts";

/** A sphere cut into six square faces, so it can be split into a grid. `u` and `v` run from -1 to 1. */
export function faceDir(face: number, u: number, v: number, out: V3): V3 {
  // Bends the grid so squares near a corner are not much smaller than ones in the middle.
  const a = Math.tan((u * Math.PI) / 4);
  const b = Math.tan((v * Math.PI) / 4);
  const k = 1 / Math.sqrt(1 + a * a + b * b);
  switch (face) {
    case 0: out.x = k; out.y = b * k; out.z = -a * k; break;
    case 1: out.x = -k; out.y = b * k; out.z = a * k; break;
    case 2: out.x = a * k; out.y = k; out.z = -b * k; break;
    case 3: out.x = a * k; out.y = -k; out.z = b * k; break;
    case 4: out.x = a * k; out.y = b * k; out.z = k; break;
    default: out.x = -a * k; out.y = b * k; out.z = -k;
  }
  return out;
}

export function faceOf(d: V3): { face: number; u: number; v: number } {
  const ax = Math.abs(d.x);
  const ay = Math.abs(d.y);
  const az = Math.abs(d.z);
  const at = (t: number) => (Math.atan(t) * 4) / Math.PI;
  if (ax >= ay && ax >= az) return d.x > 0 ? { face: 0, u: at(-d.z / ax), v: at(d.y / ax) } : { face: 1, u: at(d.z / ax), v: at(d.y / ax) };
  if (ay >= az) return d.y > 0 ? { face: 2, u: at(d.x / ay), v: at(-d.z / ay) } : { face: 3, u: at(d.x / ay), v: at(d.z / ay) };
  return d.z > 0 ? { face: 4, u: at(d.x / az), v: at(d.y / az) } : { face: 5, u: at(-d.x / az), v: at(d.y / az) };
}
