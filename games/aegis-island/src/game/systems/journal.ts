import type { Settings } from "../../content/settings/index.ts";
import type { Game } from "../game.ts";
import { System } from "../system.ts";

/** Decides when to autosave. Rooms are never saved. */
export class Journal extends System {
  private due: number;

  constructor(game: Game) {
    super(game);
    this.due = game.settings.autosave;
    game.bus.on("relayCut", () => this.soon());
    game.bus.on("silenced", () => this.soon());
  }

  /** Something worth keeping just happened. */
  soon(): void {
    this.due = Math.min(this.due, 1);
  }

  override configure(s: Settings): void {
    this.due = Math.min(this.due, s.autosave);
  }

  override late(dt: number): void {
    this.due -= dt;
    if (this.due > 0 || !this.game.player.alive || this.game.net) return;
    this.due = this.game.settings.autosave;
    this.game.ui.save();
  }
}
