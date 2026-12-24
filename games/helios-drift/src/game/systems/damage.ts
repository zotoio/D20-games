import { clamp01 } from "@demos/core";
import { SUBSYSTEMS, SUBSYSTEM_IDS, type SubsystemId } from "../../content/faults.ts";
import { RULES } from "../../content/rules.ts";
import { STATIONS } from "../../content/stations.ts";
import { shipStats, units } from "../stats.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

/** What hits do, and what happens when there are too many of them. */
export class Damage implements System {
  private readonly game: Game;
  /** Seconds since the shield was last touched. */
  quiet = 10;
  /** Seconds since the pilot was last hurt. */
  sore = 10;
  /** 0 to 1, fading. For the picture. */
  sting = 0;
  /** What killed the ship or the pilot, until the player has read about it. */
  lost: { cause: string; fee: number; units: number; ship: boolean } | null = null;
  private groan = 0;

  constructor(game: Game) {
    this.game = game;
  }

  update(dt: number): void {
    const { state } = this.game;
    this.quiet += dt;
    this.sore += dt;
    this.groan = Math.max(0, this.groan - dt);
    this.sting = Math.max(0, this.sting - dt * 1.6);
    const st = shipStats(state);
    if (this.quiet > 4 || state.ship.power.shields > 4) state.ship.shield = Math.min(st.shield, state.ship.shield + st.regen * dt);
  }

  ship(amount: number, cause: string, energy = false): void {
    const { state, bus, ship } = this.game;
    if (this.lost || state.docked) return;
    let left = amount;
    if (energy && state.ship.shield > 0) {
      const took = Math.min(state.ship.shield, left);
      state.ship.shield -= took;
      left -= took;
      bus.emit("sound", { name: "shield-hit", gain: 0.7 });
    }
    this.quiet = 0;
    bus.emit("shake", clamp01(amount / 40));
    if (left <= 0) return;
    state.ship.hull -= left;
    bus.emit("hurt", clamp01(left / 60));
    bus.emit("sound", { name: "hull-hit" });
    if (this.game.rng.next() < (left / ship.def.hull) * 3.2) this.breakSomething();
    if (state.ship.hull <= 0) {
      bus.emit("burst", { kind: "explosion", pos: ship.pos.clone(), size: ship.def.radius * 1.6 });
      bus.emit("sound", { name: "explosion" });
      this.rescue(cause, true);
    }
  }

  /** Slow harm to a parked hull. Stops short of losing it. */
  scorch(amount: number): void {
    const { state, ship } = this.game;
    if (state.ship.hull > ship.def.hull * 0.12) state.ship.hull -= amount;
  }

  fault(id: SubsystemId): void {
    const { state, bus } = this.game;
    if (state.ship.faults.includes(id)) return;
    state.ship.faults.push(id);
    bus.emit("fault", id);
    bus.emit("sound", { name: "alarm" });
    this.game.say(`${SUBSYSTEMS[id].name}: ${SUBSYSTEMS[id].fault}`, "alarm");
  }

  breakSomething(): void {
    const whole = SUBSYSTEM_IDS.filter((s) => !this.game.state.ship.faults.includes(s));
    const pool = whole.flatMap((s) => Array.from({ length: SUBSYSTEMS[s].weight }, () => s));
    if (pool.length && this.game.state.ship.faults.length < 4) this.fault(pool[Math.floor(this.game.rng.next() * pool.length)]!);
  }

  mend(id: SubsystemId): void {
    const { state, bus } = this.game;
    state.ship.faults = state.ship.faults.filter((f) => f !== id);
    bus.emit("repaired", id);
    bus.emit("sound", { name: "repair" });
    this.game.say(`${SUBSYSTEMS[id].name} back on line.`, "good");
  }

  /** `slow` harm wears the suit down without the jolt of a blow. */
  pilot(amount: number, cause: string, slow = false): void {
    const { state, bus, crew } = this.game;
    if (this.lost) return;
    if (crew.mode === "rover") {
      state.rover.health -= amount * (slow ? 0.15 : 1);
      if (slow) amount *= 0.35;
      else return;
    }
    state.pilot.health -= amount;
    this.sore = 0;
    if (!slow) {
      this.sting = clamp01(this.sting + amount / 40);
      bus.emit("hurt", clamp01(amount / 40));
      bus.emit("sound", { name: "hurt" });
      bus.emit("shake", clamp01(amount / 60));
    } else if (this.groan === 0 && state.pilot.health < 40) {
      this.groan = 5;
      this.game.say(`Suit failing from ${cause}.`, "alarm");
      bus.emit("sound", { name: "alarm" });
    }
    if (state.pilot.health <= 0) this.rescue(cause, false);
  }

  /** Brings everyone home. The hold is lost with the ship, the suit's pockets with the pilot. */
  private rescue(cause: string, ship: boolean): void {
    const { state, bus, sys } = this.game;
    const fee = Math.max(RULES.rescue.minimum, Math.round(Math.max(0, state.credits) * RULES.rescue.fee));
    const lost = ship ? units(state.ship.cargo) + units(state.pilot.carried) : units(state.pilot.carried);
    this.lost = { cause, fee, units: lost, ship };
    if (ship) state.ship.cargo = {};
    state.pilot.carried = {};
    state.credits -= fee;
    state.log.rescues++;
    state.rover.out = false;
    state.voyage = null;
    state.ahead = [];
    sys.encounters.clear();
    bus.emit("open", "wreck");
    bus.emit("rescued", { cause, fee, lost });
  }

  /** Wakes up at the last station with a hull that will fly. */
  recover(): void {
    const { state, sys } = this.game;
    if (!this.lost) return;
    const st = shipStats(state);
    this.lost = null;
    state.pilot.health = RULES.suit.health;
    state.pilot.oxygen = RULES.suit.oxygen;
    state.ship.hull = Math.max(state.ship.hull, st.hull * 0.6);
    state.ship.shield = st.shield;
    state.ship.faults = [];
    state.ship.fuel = Math.max(state.ship.fuel, st.tank * 0.35);
    state.ship.supplies = Math.max(state.ship.supplies, st.def.supplies * 0.35);
    state.body = STATIONS[state.station].body;
    this.game.enter(state.body);
    sys.docking.dock(state.station, true);
  }
}
