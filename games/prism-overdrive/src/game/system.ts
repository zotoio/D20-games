import type { Race } from "./race.ts";

/** One part of the rules. Systems run in the order they are listed in systems/index.ts. */
export abstract class System {
  protected readonly race: Race;

  /** May subscribe to `race.bus`, but not touch `race.sys`: later systems do not exist yet. */
  constructor(race: Race) {
    this.race = race;
  }

  /** Fixed step, 60 times a second. */
  abstract tick(dt: number): void;

  /** A new stage has begun without a stop. Everything measured in metres driven is `by` less from now on. */
  shift(_by: number): void {}
}
