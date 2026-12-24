import { RULES } from "../../content/rules.ts";
import { System } from "../system.ts";

export class Movement extends System {
  private vx = 0;
  private vz = 0;
  private lastX = 0;
  private lastZ = 0;

  override tick(dt: number): void {
    const { player, input } = this.game;
    this.lastX = player.x;
    this.lastZ = player.z;
    const long = Math.max(1, Math.hypot(input.x, input.z));
    const blend = 1 - Math.exp(-RULES.grip * dt);
    this.vx += ((input.x / long) * RULES.speed - this.vx) * blend;
    this.vz += ((input.z / long) * RULES.speed - this.vz) * blend;
    const edge = RULES.arena - RULES.playerSize;
    player.x = Math.min(edge, Math.max(-edge, player.x + this.vx * dt));
    player.z = Math.min(edge, Math.max(-edge, player.z + this.vz * dt));
  }

  override animate(_dt: number, alpha: number): void {
    const { player, stage } = this.game;
    stage?.player.position.set(this.lastX + (player.x - this.lastX) * alpha, RULES.playerSize, this.lastZ + (player.z - this.lastZ) * alpha);
  }
}
