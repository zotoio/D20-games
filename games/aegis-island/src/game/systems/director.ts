import type { Garrison } from "../../world/types.ts";
import { System } from "../system.ts";

/** Garrisons wake inside the first distance and go back to sleep outside the second. */
const NEAR = 240;
const FAR = 310;
const HUNTER_RANGE = 260;

/** Decides which machines exist: garrisons near the player do, and hunters who lose them do not. */
export class Director extends System {
  override settle(): void {
    this.game.sys.machines.sweep();
  }

  /** Machines awake anywhere in this part of the island, whoever is running them. */
  get active(): number {
    return this.game.sys.machines.list.length + (this.game.net?.mirrors.size ?? 0);
  }

  override survey(dt: number): void {
    const { sys, story, settings, won, net, stage } = this.game;
    const { machines } = sys;
    const wake: { g: Garrison; d: number }[] = [];
    for (const g of stage.world.garrisons) {
      const d = this.game.distance(g);
      if (won || d > FAR) machines.standDown(g);
      else if (d <= NEAR && !machines.isPosted(g) && !net?.owns(g.id)) wake.push({ g, d });
    }
    // Nearest first, so scarce machines turn up where the player is.
    for (const { g } of wake.sort((a, b) => a.d - b.d)) machines.post(g);
    machines.dismiss(HUNTER_RANGE);

    // Each relay already cut keeps AEGIS a little more awake.
    const floor = won ? 0 : Math.min(3, story.relays.size);
    if (sys.surroundings.heat < 0.1) story.alert = Math.max(floor, story.alert - dt * 0.012 * settings.alertDecay);
    machines.tokens.limit = settings.attackers + Math.floor(story.alert / 2);
  }
}
