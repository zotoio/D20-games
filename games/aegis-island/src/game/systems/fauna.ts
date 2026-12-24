import type { Settings } from "../../content/settings/index.ts";
import type { Target } from "../combat.ts";
import type { Game } from "../game.ts";
import { System } from "../system.ts";
import { Wildlife } from "../wildlife/wildlife.ts";

/** Connects the island's animals to the rest of the game. */
export class Fauna extends System {
  readonly wildlife: Wildlife;

  constructor(game: Game) {
    super(game);
    this.wildlife = new Wildlife(game.stage, game.player, game.combat, game.settings, {
      sound: game.sound,
      killed: (creature, by) => game.bus.emit("creatureDown", { creature, by }),
    });
  }

  override targets(out: Target[]): void {
    for (const c of this.wildlife.list) if (c.alive) out.push(c);
  }

  override tick(dt: number): void {
    this.wildlife.riding = !!this.game.sys.garage.riding;
    this.wildlife.step(dt);
  }

  override animate(dt: number): void {
    this.wildlife.draw(dt);
  }

  override configure(s: Settings): void {
    this.wildlife.settings = s;
  }

  override dispose(): void {
    this.wildlife.clear();
  }
}
