import type { Game } from "./game.ts";

/** One part of the rules. Override only the phases it needs. Systems run in the order they are listed in systems/index.ts. */
export abstract class System {
  protected readonly game: Game;

  /** May subscribe to `game.bus`, but not touch `game.sys`: later systems do not exist yet. */
  constructor(game: Game) {
    this.game = game;
  }

  /** Fixed step, 60 times a second. */
  tick(_dt: number): void {}
  /** Models, once per drawn frame. `alpha` is how far it falls between the last two ticks. */
  animate(_dt: number, _alpha: number): void {}
}
