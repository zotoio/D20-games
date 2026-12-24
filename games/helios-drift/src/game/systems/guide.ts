import { GUIDE, type GuideFact } from "../../content/guide.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

/** Remembers what the player has done, and suggests the first thing they have not. */
export class Guide implements System {
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
    game.bus.on("fact", (f: GuideFact) => {
      if (!game.state.facts.includes(f)) game.state.facts.push(f);
    });
  }

  get line(): string | null {
    const under = this.game.state.voyage !== null;
    return GUIDE.find((g) => !this.game.state.facts.includes(g.fact) && !!g.lane === under)?.text ?? null;
  }
}
