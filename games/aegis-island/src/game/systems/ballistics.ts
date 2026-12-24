import type { Target } from "../combat.ts";
import { System } from "../system.ts";

/** Collects what can be hit this tick, and flies the projectiles. */
export class Ballistics extends System {
  override tick(): void {
    const all: Target[] = [];
    this.game.run("targets", all);
    this.game.combat.targets = all;
  }

  override settle(dt: number): void {
    this.game.combat.update(dt);
  }
}
