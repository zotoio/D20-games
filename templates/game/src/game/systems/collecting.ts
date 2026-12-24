import { BEACONS } from "../../content/beacons.ts";
import { RULES } from "../../content/rules.ts";
import { System } from "../system.ts";

export class Collecting extends System {
  readonly taken = new Set<number>();

  override tick(): void {
    const { player, arena, bus } = this.game;
    arena.beacons.forEach((b, index) => {
      if (this.taken.has(index) || Math.hypot(b.x - player.x, b.z - player.z) > BEACONS[b.kind].size + RULES.playerSize) return;
      this.taken.add(index);
      bus.emit("collected", { kind: b.kind, index });
    });
  }

  override animate(dt: number): void {
    this.game.stage?.beacons.forEach((m, i) => {
      m.visible = !this.taken.has(i);
      m.rotation.y += dt * 1.6;
    });
  }
}
