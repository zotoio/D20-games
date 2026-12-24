import type * as THREE from "three";
import type { Stage } from "../../render/stage.ts";
import type { Loot } from "../loot.ts";

/** Dropped loot. Bobs, glows, and flies to you when you get close. */
export class Pickup {
  readonly loot: Loot;
  x: number;
  y: number;
  z: number;
  age = 0;
  private readonly model: THREE.Group;
  private vy = 4;

  constructor(loot: Loot, x: number, y: number, z: number, stage: Stage) {
    this.loot = loot;
    this.x = x;
    this.y = y;
    this.z = z;
    this.model = stage.models.pickup(loot.kind === "item" ? loot.id : loot.kind);
    stage.scene.add(this.model);
  }

  /** Returns true once collected. */
  update(dt: number, stage: Stage, me: { x: number; y: number; z: number; alive: boolean }): boolean {
    this.age += dt;
    const dx = me.x - this.x;
    const dy = me.y + 0.9 - this.y;
    const dz = me.z - this.z;
    const d = Math.hypot(dx, dy, dz);
    if (me.alive && this.age > 0.5 && d < 4.5) {
      const k = Math.min(1, dt * (3 + 14 * (1 - d / 4.5)));
      this.x += dx * k;
      this.y += dy * k;
      this.z += dz * k;
      if (d < 0.9) return true;
    } else {
      this.vy -= 14 * dt;
      this.y += this.vy * dt;
      const g = stage.collision.groundAt(this.x, this.z, this.y + 0.3) + 0.35;
      if (this.y < g) {
        this.y = g;
        this.vy = 0;
      }
    }
    this.model.position.set(this.x, this.y + Math.sin(this.age * 2.4) * 0.07, this.z);
    this.model.rotation.y = this.age * 1.4;
    return false;
  }

  dispose(): void {
    this.model.removeFromParent();
  }
}
