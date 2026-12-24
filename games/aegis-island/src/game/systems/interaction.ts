import type { Offer, Prompt } from "../interaction.ts";
import { type Frame, System } from "../system.ts";

/** Picks the one thing the interact key would do right now. */
export class Interaction extends System {
  prompt: Prompt | null = null;

  override frame({ control }: Frame): void {
    this.prompt = this.game.player.alive && control ? this.find() : null;
  }

  private find(): Prompt | null {
    const { player: p, sys } = this.game;
    const v = sys.garage.riding;
    if (v) return v.speed < 9 ? { key: this.game.key("interact"), text: `Leave ${v.def.name}`, use: () => sys.garage.leave() } : null;
    const look = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
    let best: Prompt | null = null;
    let score = 1e9;
    // Closer is better, and so is being looked at.
    const offer: Offer = (x, y, z, reach, make) => {
      const dx = x - p.x;
      const dz = z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || Math.abs(y - p.y) > 2.6) return;
      const facing = d < 0.8 ? 1 : (dx * look.x + dz * look.z) / d;
      if (facing < 0.35) return;
      const s = d * (1.6 - facing);
      const q = s < score ? make() : null;
      if (!q) return;
      score = s;
      best = q;
    };
    this.game.run("offers", offer);
    return best;
  }
}
