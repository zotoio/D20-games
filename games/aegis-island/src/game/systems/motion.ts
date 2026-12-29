import { lerp, wrapAngle } from "@demos/core";
import type * as THREE from "three";
import type { P3 } from "../combat.ts";
import { System } from "../system.ts";

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * t;
}

interface PoseSnap extends P3 {
  yaw: number;
  pitch: number;
  roll: number;
}

/** Remembers where things were a 120 Hz tick ago, so frames at 30/60/144 Hz interpolate smoothly. */
export class Motion extends System {
  private readonly before = new Map<object, PoseSnap>();

  override tick(): void {
    const p = this.game.player;
    this.store(p, p.x, p.y, p.z, p.yaw, p.pitch, 0);
    for (const v of this.game.sys.garage.vehicles) {
      this.store(v, v.x, v.y, v.z, v.yaw, v.pitch, v.roll);
    }
  }

  private store(o: object, x: number, y: number, z: number, yaw: number, pitch: number, roll: number): void {
    const q = this.before.get(o);
    if (q) {
      q.x = x;
      q.y = y;
      q.z = z;
      q.yaw = yaw;
      q.pitch = pitch;
      q.roll = roll;
    } else {
      this.before.set(o, { x, y, z, yaw, pitch, roll });
    }
  }

  /** Writes where something should be drawn. Teleports are not smoothed. */
  ease(o: P3, out: THREE.Vector3, alpha: number): THREE.Vector3 {
    const q = this.before.get(o);
    if (q && Math.hypot(o.x - q.x, o.z - q.z) < 3 && Math.abs(o.y - q.y) < 3) {
      return out.set(lerp(q.x, o.x, alpha), lerp(q.y, o.y, alpha), lerp(q.z, o.z, alpha));
    }
    return out.set(o.x, o.y, o.z);
  }

  /** Interpolates euler angles smoothly between fixed ticks without smearing teleports. */
  easeAngles(o: { yaw: number; pitch: number; roll?: number }, alpha: number): { yaw: number; pitch: number; roll: number } {
    const roll = o.roll ?? 0;
    const q = this.before.get(o);
    if (!q || Math.abs(wrapAngle(o.yaw - q.yaw)) > 1.2 || Math.abs(o.pitch - q.pitch) > 1.2 || Math.abs(wrapAngle(roll - q.roll)) > 1.2) {
      return { yaw: o.yaw, pitch: o.pitch, roll };
    }
    return {
      yaw: lerpAngle(q.yaw, o.yaw, alpha),
      pitch: lerpAngle(q.pitch, o.pitch, alpha),
      roll: lerpAngle(q.roll, roll, alpha),
    };
  }
}
