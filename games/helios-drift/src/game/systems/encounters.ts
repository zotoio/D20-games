import { SeededRng } from "@demos/core";
import { BODIES } from "../../content/bodies.ts";
import { ENCOUNTERS, ENCOUNTER_IDS, type EncounterId } from "../../content/travel.ts";
import type { Journey } from "../../world/orbits.ts";
import { ENCOUNTER_KINDS } from "../encounters/index.ts";
import type { Encounter } from "../encounters/types.ts";
import type { State } from "../state.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

/** What meets the ship between worlds, and when. */
export class Encounters implements System {
  private readonly game: Game;
  current: { id: EncounterId; run: Encounter } | null = null;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.current = null;
  }

  /** Decides at departure, from the seed and the date, so a reload cannot reroll it. */
  schedule(j: Journey): State["ahead"] {
    const { state } = this.game;
    const rng = new SeededRng(state.seed).fork(`lane-${j.from}-${j.to}-${Math.round(j.start)}`);
    const risk = Math.max(BODIES[j.from].risk, BODIES[j.to].risk);
    const long = Math.min(1, j.distance / 3e11);
    const chance = 0.3 + risk * 0.5 + long * 0.25;
    const n = (rng.chance(chance) || state.log.crossings === 0 ? 1 : 0) + (rng.chance(chance * 0.45 * long) ? 1 : 0);
    const pool = ENCOUNTER_IDS.filter((e) => ENCOUNTERS[e].risk <= risk).flatMap((e) => Array.from({ length: ENCOUNTERS[e].weight }, () => e));
    return Array.from({ length: n }, (_, i) => ({ id: rng.pick(pool), along: 0.2 + (i + rng.range(0.15, 0.85)) * (0.6 / n) }));
  }

  begin(id: EncounterId): void {
    const { bus, sys } = this.game;
    const def = ENCOUNTERS[id];
    this.current = { id, run: ENCOUNTER_KINDS[id](this.game) };
    sys.flight.enter();
    this.game.say(def.alert, def.severity);
    bus.emit("encounter", id);
    bus.emit("sound", { name: def.severity === "alarm" ? "alarm" : "contact" });
  }

  refusal(): string | null {
    return this.current?.run.hold() ?? null;
  }

  clear(): void {
    this.current = null;
    this.game.sys.enemies.enter();
    this.game.sys.combat.enter();
    this.game.sys.mining.enter();
  }

  update(dt: number): void {
    this.current?.run.update?.(dt);
  }
}
