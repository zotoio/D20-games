import { Vector3 } from "three";
import { RULES } from "../../content/rules.ts";
import { STATIONS, type StationId } from "../../content/stations.ts";
import { frame } from "../crew.ts";
import { shipStats } from "../stats.ts";
import type { Port } from "../place.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

const RANGE = 420;
const SPEED = 70;

/** Coming alongside and casting off. */
export class Docking implements System {
  private readonly game: Game;
  /** The port in reach, if any. */
  near: Port | null = null;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.near = null;
    if (this.game.state.docked) this.hold(this.game.state.station);
  }

  private port(id: StationId): Port | undefined {
    return this.game.place.ports.find((p) => p.id === id);
  }

  /** Sits the ship at the dock. */
  private hold(id: StationId): void {
    const { ship } = this.game;
    const p = this.port(id);
    if (!p) return;
    ship.pos.copy(p.pos).addScaledVector(p.up, p.surface ? ship.def.gear : 0);
    ship.vel.set(0, 0, 0);
    ship.landed = false;
    ship.rampDown = false;
    ship.burn = 0;
    frame(p.toward, p.up, ship.quat);
  }

  update(): void {
    const { state, ship, sys } = this.game;
    this.near = null;
    if (state.docked || sys.transit.under) return;
    this.near = this.game.place.ports.find((p) => ship.pos.distanceTo(p.pos) < RANGE) ?? null;
  }

  /** Why docking is refused, or null. */
  refusal(): string | null {
    if (!this.near) return "No dock in reach.";
    if (this.game.sys.enemies.hunting > 0) return "They will not open the clamps with hostiles this close.";
    if (this.game.sys.flight.speed > SPEED) return `Too fast. Get below ${SPEED} m/s.`;
    if (this.game.state.rover.out) return "Fetch the rover first.";
    return null;
  }

  dock(id: StationId, quiet = false): void {
    const { state, bus, crew, sys } = this.game;
    state.docked = true;
    state.station = id;
    this.hold(id);
    crew.mode = "seat";
    crew.yaw = crew.pitch = 0;
    state.pilot.oxygen = RULES.suit.oxygen;
    state.pilot.health = RULES.suit.health;
    state.rover.health = RULES.rover.health;
    state.ship.shield = shipStats(state).shield;
    sys.flight.landing = false;
    sys.enemies.enter();
    sys.combat.enter();
    sys.scanner.shown = false;
    sys.trade.handIn();
    bus.emit("docked", id);
    bus.emit("fact", "docked");
    bus.emit("sound", { name: "clamp" });
    if (!quiet) this.game.say(`Docked at ${STATIONS[id].name}.`, "good");
    bus.emit("open", "station");
    bus.emit("checkpoint", null);
  }

  undock(): void {
    const { state, ship, bus, crew, sys } = this.game;
    if (!state.docked) return;
    const p = this.port(state.station)!;
    state.docked = false;
    ship.pos.copy(p.pos).addScaledVector(p.toward, -170).addScaledVector(p.up, p.surface ? 90 : 12);
    const away = new Vector3().copy(p.toward).negate();
    frame(away, p.up, ship.quat);
    ship.vel.copy(away).multiplyScalar(18);
    crew.mode = "seat";
    crew.yaw = crew.pitch = 0;
    sys.flight.enter();
    ship.vel.copy(away).multiplyScalar(18);
    bus.emit("undocked", state.station);
    bus.emit("sound", { name: "clamp" });
  }
}
