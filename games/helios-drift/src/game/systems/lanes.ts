import { Vector3 } from "three";
import { BODIES } from "../../content/bodies.ts";
import { ENEMIES } from "../../content/enemies.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

const QUIET = 45;

/** Who else is flying around the world you are at. A bounty in hand brings its target out. */
export class Lanes implements System {
  private readonly game: Game;
  private wait = QUIET;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.wait = QUIET * 0.6;
    const { place, sys } = this.game;
    // Hulks in the belt still have their old guards.
    if (place.kind === "belt") for (const h of place.hulks) sys.enemies.spawn("drone", h.pos.clone().add(new Vector3(40, 60, 40)));
  }

  update(dt: number): void {
    const { state, sys, place, ship, crew } = this.game;
    if (state.docked || sys.transit.under || crew.outside || ship.landed) return;
    this.wait -= dt;
    if (this.wait > 0 || sys.enemies.hunting > 0 || !place.body) return;
    this.wait = QUIET;
    if (place.planet && sys.flight.altitude < 1500) return;
    if (place.ports.some((p) => p.pos.distanceTo(ship.pos) < 2600)) return;
    const hunted = state.contracts.filter((c) => c.kind === "bounty" && c.enemy && ENEMIES[c.enemy].realm === "space" && c.done < c.count);
    const chance = hunted.length ? 0.75 : BODIES[place.body].risk * 0.45;
    if (this.game.rng.next() > chance) return;
    const kind = hunted.length ? hunted[0]!.enemy! : this.game.rng.next() < 0.8 ? "raider" : "drone";
    const n = kind === "corvette" ? 1 : 1 + Math.floor(this.game.rng.next() * (state.log.kills > 6 ? 3 : 2));
    const side = new Vector3().crossVectors(ship.forward, this.game.up).normalize();
    for (let i = 0; i < n; i++) {
      const pos = ship.pos.clone().addScaledVector(ship.forward, 2100 + i * 160).addScaledVector(side, (this.game.rng.next() - 0.5) * 1800).addScaledVector(this.game.up, 260 + i * 60);
      sys.enemies.spawn(kind, pos, null, true);
    }
    this.game.say(n > 1 ? `${n} contacts, closing. ${ENEMIES[kind].name}s.` : `Contact, closing. ${ENEMIES[kind].name}.`, "alarm");
    this.game.bus.emit("sound", { name: "alarm" });
  }
}
