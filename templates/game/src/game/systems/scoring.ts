import { BEACONS } from "../../content/beacons.ts";
import { RULES } from "../../content/rules.ts";
import type { Game } from "../game.ts";
import { System } from "../system.ts";

export class Scoring extends System {
  score = 0;
  left: number = RULES.seconds;
  private found = 0;

  constructor(game: Game) {
    super(game);
    game.bus.on("collected", ({ kind }) => {
      this.score += BEACONS[kind].points;
      this.found++;
    });
  }

  override tick(dt: number): void {
    this.left = Math.max(0, this.left - dt);
    if (this.left === 0 || this.found === this.game.arena.beacons.length) this.game.finish(this.score);
  }
}
