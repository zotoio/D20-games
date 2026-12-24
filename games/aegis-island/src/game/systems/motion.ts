import { lerp } from "@demos/core";
import type * as THREE from "three";
import type { P3 } from "../combat.ts";
import { System } from "../system.ts";

/** Remembers where things were a tick ago, so frames that fall between ticks look smooth. */
export class Motion extends System {
  private readonly before = new Map<object, P3>();

  override tick(): void {
    for (const o of [this.game.player, ...this.game.sys.garage.vehicles]) {
      const q = this.before.get(o);
      if (q) Object.assign(q, { x: o.x, y: o.y, z: o.z });
      else this.before.set(o, { x: o.x, y: o.y, z: o.z });
    }
  }

  /** Writes where something should be drawn. Teleports are not smoothed. */
  ease(o: P3, out: THREE.Vector3, alpha: number): THREE.Vector3 {
    const q = this.before.get(o);
    if (q && Math.hypot(o.x - q.x, o.z - q.z) < 3) return out.set(lerp(q.x, o.x, alpha), lerp(q.y, o.y, alpha), lerp(q.z, o.z, alpha));
    return out.set(o.x, o.y, o.z);
  }
}
