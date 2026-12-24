import { Quaternion, Vector3 } from "three";
import { SHIPS, type ShipDef, type ShipId } from "../content/ships/index.ts";
import { compile, type Hull } from "../world/interior.ts";
import type { V3 } from "../world/vec.ts";

const v = new Vector3();
const q = new Quaternion();
const hulls = new Map<ShipId, Hull>();
export const hullOf = (id: ShipId): Hull => {
  let h = hulls.get(id);
  if (!h) hulls.set(id, (h = compile(SHIPS[id])));
  return h;
};

/** The player's ship as a body in space. What it owns and what is broken live in the state. */
export class Ship {
  readonly def: ShipDef;
  readonly hull: Hull;
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  readonly quat = new Quaternion();
  /** Pitch, yaw and roll rates, rad/s. */
  readonly rate = new Vector3();
  throttle = 0;
  /** How hard the drives are pushing, 0 to 1, for the flames and the noise. */
  burn = 0;
  landed = false;
  /** 0 up, 1 down. */
  ramp = 0;
  rampDown = false;
  gear = 0;
  mode: "guns" | "mining" = "guns";
  lamp = false;

  constructor(id: ShipId) {
    this.def = SHIPS[id];
    this.hull = hullOf(id);
  }

  get forward(): Vector3 {
    return new Vector3(0, 0, -1).applyQuaternion(this.quat);
  }
  get up(): Vector3 {
    return new Vector3(0, 1, 0).applyQuaternion(this.quat);
  }
  get right(): Vector3 {
    return new Vector3(1, 0, 0).applyQuaternion(this.quat);
  }

  /** From ship space to the space of the place. */
  toWorld(p: V3, out = new Vector3()): Vector3 {
    return out.set(p.x, p.y, p.z).applyQuaternion(this.quat).add(this.pos);
  }

  toLocal(p: V3, out = new Vector3()): Vector3 {
    return out.set(p.x, p.y, p.z).sub(this.pos).applyQuaternion(q.copy(this.quat).invert());
  }

  /** Pushes a body of radius `r` out of the hull. Returns true when it touched. */
  collide(p: Vector3, r: number, height = 0): boolean {
    const l = this.toLocal(p, v);
    let hit = false;
    for (const [cx, cy, cz, hx, hy, hz] of this.def.hullBoxes) {
      const dx = l.x - cx;
      const dy = l.y - cy;
      const dz = l.z - cz;
      const ox = hx + r - Math.abs(dx);
      const oy = hy + r - (dy > 0 ? dy : Math.max(0, -dy - height));
      const oz = hz + r - Math.abs(dz);
      if (ox <= 0 || oy <= 0 || oz <= 0) continue;
      hit = true;
      if (ox < oz && (ox < oy || height > 0)) l.x += Math.sign(dx) * ox;
      else if (oz < oy || height > 0) l.z += Math.sign(dz) * oz;
      else l.y += Math.sign(dy) * oy;
    }
    if (hit) p.copy(this.toWorld(l));
    return hit;
  }
}
