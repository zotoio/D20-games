import type { Purse } from "@demos/campaign";
import { PAYS } from "../../content/tuning.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";

/** Counts what the player has earned in points and bonus stars. What it is worth outside the race is for others to say. */
export class Scoring extends System {
  readonly purse: Purse = { points: 0, bonus: 0 };

  constructor(race: Race) {
    super(race);
    const { bus, player } = race;
    const mine = (id: Exclude<keyof typeof PAYS, "place">) => this.pay(PAYS[id]);
    bus.on("shatter", ({ craft, kind }) => craft === player && mine(kind));
    bus.on("gate", () => mine("gate"));
    bus.on("overtake", ({ up }) => up && mine("overtake"));
    bus.on("drop", () => mine("drop"));
    bus.on("crash", ({ craft }) => craft !== player && mine("hurled"));
    bus.on("portal", () => mine("swallowed"));
    bus.on("follow", () => mine("follow"));
    bus.on("parry", () => mine("dart"));
    bus.on("calm", () => mine("calm"));
    bus.on("finish", ({ craft, place }) => craft === player && this.pay(PAYS.place[Math.min(PAYS.place.length, place) - 1]!));
  }

  /** Hands over what has been earned since the last time. */
  take(): Purse {
    const got = { ...this.purse };
    this.purse.points = this.purse.bonus = 0;
    return got;
  }

  private pay(p: Purse): void {
    this.purse.points += p.points;
    this.purse.bonus += p.bonus;
  }

  tick(): void {}
}
