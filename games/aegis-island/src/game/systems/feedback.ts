import type { Target } from "../combat.ts";
import type { Game } from "../game.ts";
import { System } from "../system.ts";

/** Tells the player that a shot counted. */
export class Feedback extends System {
  constructor(game: Game) {
    super(game);
    game.bus.on("landed", ({ target: t, damage, head, by }) => {
      if (!game.isMine(by) || t === game.player || t.kind === "canister" || damage <= 0 || !t.alive) return;
      this.show(head ? "crit" : "hit", 0.7);
    });
    game.bus.on("machineDown", ({ by }) => this.kill(by, 0.8));
    game.bus.on("botDown", ({ by }) => this.kill(by, 0.8));
    game.bus.on("creatureDown", ({ by }) => this.kill(by, 0.5));
  }

  private kill(by: Target | null, gain: number): void {
    if (!this.game.isMine(by)) return;
    this.game.hitStop = Math.max(this.game.hitStop, 0.032);
    this.show("kill", gain);
    if (this.game.settings.touchHaptics) {
      try {
        navigator.vibrate?.(28);
      } catch {
        /* optional */
      }
    }
  }

  private show(kind: "hit" | "crit" | "kill", gain: number): void {
    this.game.ui.hitmarker(kind);
    if (this.game.settings.hitSounds) this.game.sound(kind, null, gain);
    if (kind !== "kill" && this.game.settings.touchHaptics) {
      try {
        navigator.vibrate?.(kind === "crit" ? 16 : 10);
      } catch {
        /* optional */
      }
    }
  }
}
