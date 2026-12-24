import { DAY, RULES } from "../../content/rules.ts";
import { settle } from "../../world/market.ts";
import { faulty, shipStats } from "../stats.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

/** Moves time on, and everything that only depends on time: supplies, markets, contract deadlines. */
export class Clock implements System {
  private readonly game: Game;
  /** Ship seconds that pass in one real second. */
  rate = 1;
  private settled = 0;
  private warned = false;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.settled = this.game.state.time;
  }

  update(dt: number): void {
    const { state } = this.game;
    this.pass(dt * this.rate);
    if (state.time - this.settled > DAY * 0.25) {
      settle(state.shelves, (state.time - this.settled) / DAY);
      this.settled = state.time;
    }
  }

  /** Lets `seconds` of ship time go by. Waiting at a station uses its air, not the ship's. */
  pass(seconds: number, ashore = this.game.state.docked): void {
    const { state } = this.game;
    state.time += seconds;
    if (!ashore) {
      const asleep = this.game.sys.transit.asleep;
      const share = shipStats(state).draw / this.game.ship.def.draw;
      const leak = faulty(state, "life") ? 3 : 1;
      state.ship.supplies = Math.max(0, state.ship.supplies - (seconds / DAY) * (asleep ? RULES.travel.supplyAsleep : RULES.travel.supplyPerDay) * share * leak);
    }
    const low = state.ship.supplies < 3;
    if (low && !this.warned) this.game.say("Life support is down to its last days. Sleep, or find a port.", "warn");
    this.warned = low;
    const late = state.contracts.filter((c) => c.deadline < state.time);
    if (late.length) {
      state.contracts = state.contracts.filter((c) => c.deadline >= state.time);
      for (const c of late) this.game.say(`Contract lapsed: ${c.kind} for ${c.count}.`, "warn");
    }
  }
}
