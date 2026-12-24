import { COMMODITIES, type CommodityId } from "../../content/commodities.ts";
import { RULES } from "../../content/rules.ts";
import { crates, entries, put, room, suitCarry, units } from "../stats.ts";
import type { Hold } from "../state.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

/** Where things are kept: on the belt, in the rover and in the ship's crates. */
export class HoldSystem implements System {
  private readonly game: Game;
  private grumble = 0;

  constructor(game: Game) {
    this.game = game;
  }

  update(dt: number): void {
    this.grumble = Math.max(0, this.grumble - dt);
  }

  get crates(): number {
    return crates(this.game.state.ship.cargo);
  }
  get limit(): number {
    return this.game.ship.def.crates;
  }
  /** Units the suit, or the rover when driving, can still take. */
  get spare(): number {
    const { state, crew } = this.game;
    return crew.mode === "rover" ? RULES.rover.capacity - units(state.rover.cargo) : suitCarry(state) - units(state.pilot.carried);
  }

  /** Puts units aboard and returns how many fitted. */
  load(c: CommodityId, n: number): number {
    const { state } = this.game;
    const fits = Math.min(n, room(state.ship.cargo, c, this.limit));
    if (fits > 0) put(state.ship.cargo, c, fits);
    if (fits < n) this.full("The hold is full.");
    return fits;
  }

  /** Puts units on the pilot, or in the rover while driving. */
  carry(c: CommodityId, n: number): number {
    const { state, crew } = this.game;
    const fits = Math.min(n, Math.max(0, this.spare));
    if (fits > 0) put(crew.mode === "rover" ? state.rover.cargo : state.pilot.carried, c, fits);
    if (fits < n) this.full(crew.mode === "rover" ? "The rover is full. Drive it home." : "You cannot carry any more. Walk aboard to stow it.");
    return fits;
  }

  private full(text: string): void {
    if (this.grumble > 0) return;
    this.grumble = 6;
    this.game.say(text, "warn");
    this.game.bus.emit("sound", { name: "deny" });
  }

  stow(): void {
    this.unload(this.game.state.pilot.carried, "");
  }

  unload(from: Hold, whose: string): void {
    const list = entries(from);
    if (!list.length) return;
    const done: string[] = [];
    for (const [c, n] of list) {
      const took = this.load(c, n);
      put(from, c, -took);
      if (took) done.push(`${took} ${COMMODITIES[c].name.toLowerCase()}`);
    }
    if (!done.length) return;
    this.game.say(`${whose ? `${whose}: stowed` : "Stowed"} ${done.join(", ")}.`, "good");
    this.game.bus.emit("sound", { name: "stow" });
  }

  jettison(c: CommodityId, n: number): void {
    put(this.game.state.ship.cargo, c, -Math.min(n, this.game.state.ship.cargo[c] ?? 0));
    this.game.bus.emit("sound", { name: "airlock" });
  }
}
