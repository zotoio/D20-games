import { clamp01, smoothstep } from "@demos/core";
import { Quaternion, Vector3 } from "three";
import { BODIES, type BodyId } from "../../content/bodies.ts";
import { DAY, RULES } from "../../content/rules.ts";
import type { ProfileId } from "../../content/travel.ts";
import { flipAt, plan, progress, type Journey, type Progress } from "../../world/orbits.ts";
import { frame } from "../crew.ts";
import { driveOf } from "../stats.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

const Y = new Vector3(0, 1, 0);
const heading = new Vector3();
const spin = new Quaternion();
/** Height a torch may be lit at. Below it, somebody's roof is in the way. */
const CLEAR = 2500;

/** Crossings between worlds: the burn, the long fall, the flip, and sleeping through it. */
export class Transit implements System {
  private readonly game: Game;
  now: Progress | null = null;
  /** Stopped in the lane because of something out there. */
  halted = false;
  private phase: "awake" | "down" | "asleep" | "up" = "awake";
  private t = 0;
  private burnt = 0;
  private leg = "";

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    const { voyage, time } = this.game.state;
    this.halted = false;
    this.phase = "awake";
    this.now = voyage ? progress(voyage, time) : null;
    this.burnt = this.now?.burnt ?? 0;
    this.leg = this.now?.leg ?? "";
  }

  get under(): boolean {
    return this.game.state.voyage !== null;
  }
  /** Falling between worlds with the clock running fast. */
  get moving(): boolean {
    return this.game.state.voyage !== null && !this.halted;
  }
  get asleep(): boolean {
    return this.phase === "asleep";
  }
  get sleeping(): boolean {
    return this.phase !== "awake";
  }
  /** 0 awake, 1 under. For the picture. */
  get drowsy(): number {
    const k = clamp01(this.t / RULES.time.cryoCycle);
    return this.phase === "awake" ? 0 : this.phase === "down" ? k : this.phase === "asleep" ? 1 : 1 - k;
  }

  plan(to: BodyId, profile: ProfileId, wait = 0): Journey {
    const { state, orbits } = this.game;
    return plan(orbits, state.body, to, state.time + wait * DAY, profile, driveOf(state));
  }

  /** Days of supplies a crossing takes, awake and asleep. */
  supplies(j: Journey): { awake: number; asleep: number } {
    return { awake: j.duration / DAY, asleep: (j.duration / DAY) * RULES.travel.supplyAsleep + 0.3 };
  }

  /** Why a crossing cannot start, or null. */
  refusal(j: Journey): string | null {
    const { state, ship, sys, place } = this.game;
    if (state.voyage) return "Already under way.";
    if (j.to === state.body) return "You are there.";
    if (j.fuel > state.ship.fuel) return `Needs ${j.fuel.toFixed(1)} t of fuel. You have ${state.ship.fuel.toFixed(1)} t.`;
    if (state.docked) return "Undock first.";
    if (ship.landed || (place.planet && sys.flight.altitude < CLEAR)) return `Climb above ${(CLEAR / 1000).toFixed(1)} km before lighting the torch.`;
    if (this.supplies(j).asleep > state.ship.supplies) return "Not enough air to get there, even asleep.";
    if (sys.enemies.hunting > 0) return "Not while somebody is shooting.";
    return null;
  }

  launch(to: BodyId, profile: ProfileId): string | null {
    const { state, bus, sys } = this.game;
    const j = this.plan(to, profile);
    const no = this.refusal(j);
    if (no) return no;
    state.voyage = { ...j, p0: { ...j.p0 }, p1: { ...j.p1 }, bend: { ...j.bend } };
    state.ahead = sys.encounters.schedule(j);
    state.rover.out = false;
    state.target = null;
    this.game.enter(null);
    this.game.ship.pos.set(0, 0, 0);
    this.attitude();
    bus.emit("departed", j.from);
    bus.emit("fact", "plotted");
    bus.emit("sound", { name: "torch" });
    bus.emit("shake", 0.5);
    this.game.say(`Torch lit for ${BODIES[to].name}. Press F to unstrap.`, "good");
    bus.emit("checkpoint", null);
    return null;
  }

  update(dt: number): void {
    const { state, sys, controls, bus, ship } = this.game;
    this.doze(dt);
    const { voyage } = state;
    sys.clock.rate = this.moving ? (this.asleep ? RULES.time.cryo : RULES.time.autopilot) : 1;
    if (!voyage) return;
    if (this.halted) {
      if (controls.take("resume")) this.resume();
      return;
    }
    const p = progress(voyage, state.time);
    this.now = p;
    state.ship.fuel = Math.max(0, state.ship.fuel - Math.max(0, p.burnt - this.burnt) * voyage.fuel);
    this.burnt = Math.max(this.burnt, p.burnt);
    ship.burn = p.leg === "burn" || p.leg === "brake" ? 1 : 0.04;
    this.attitude();
    if (p.leg !== this.leg) {
      this.leg = p.leg;
      if (p.leg === "coast") this.game.say("Burn complete. Coasting.");
      if (p.leg === "flip") this.game.say("Turning her round for the braking burn.");
      if (p.leg === "brake") bus.emit("sound", { name: "torch" });
    }
    const next = state.ahead[0];
    if (next && p.along >= next.along) {
      state.ahead.shift();
      this.halted = true;
      sys.clock.rate = 1;
      this.wake();
      sys.encounters.begin(next.id);
      return;
    }
    if (p.leg === "arrived") this.arrive(voyage.to);
  }

  /** Points the ship along her track, or back along it once she has turned. */
  private attitude(): void {
    const { state, ship, place } = this.game;
    const p = this.now ?? progress(state.voyage!, state.time);
    place.drift(p.pos);
    heading.copy(p.heading);
    frame(heading, Y, ship.quat);
    ship.quat.multiply(spin.setFromAxisAngle(Y, smoothstep(0, 1, flipAt(state.voyage!, state.time)) * Math.PI));
  }

  resume(): void {
    const { sys, ship, bus, crew } = this.game;
    const no = sys.encounters.refusal();
    if (no) {
      this.game.say(no, "warn");
      return;
    }
    if (crew.outside) {
      this.game.say("Get back aboard first.", "warn");
      return;
    }
    sys.encounters.clear();
    this.halted = false;
    ship.rampDown = false;
    ship.pos.set(0, 0, 0);
    ship.vel.set(0, 0, 0);
    this.game.place.hulks.length = 0;
    sys.veins.enter();
    bus.emit("sound", { name: "torch" });
    this.game.say("Back on track.", "good");
    bus.emit("checkpoint", null);
  }

  private arrive(to: BodyId): void {
    const { state, ship, bus } = this.game;
    state.log.crossings++;
    state.log.metres += state.voyage!.distance;
    if (!state.log.visited.includes(to)) state.log.visited.push(to);
    state.voyage = null;
    state.body = to;
    this.game.sys.clock.rate = 1;
    if (this.sleeping) this.wake();
    const { phase, t } = this;
    this.game.enter(to);
    this.phase = phase;
    this.t = t;
    ship.burn = 0;
    this.park();
    bus.emit("arrived", to);
    bus.emit("fact", "arrived");
    bus.emit("sound", { name: "chime" });
    this.game.say(`${BODIES[to].name}. ${BODIES[to].blurb}`, "good");
    bus.emit("checkpoint", null);
  }

  /** Drops the ship into a high spot near the station, looking at it with the world below. */
  park(): void {
    const { place, ship } = this.game;
    const port = place.ports[0];
    if (!place.planet) {
      ship.pos.set(1500, 420, 3600);
      frame(heading.copy(port?.core ?? ship.pos).sub(ship.pos).normalize(), Y, ship.quat);
      return;
    }
    const high = place.planet.radius * RULES.travel.arrival;
    const up = port ? port.up : new Vector3(1, 0, 0);
    ship.pos.copy(up).multiplyScalar(place.planet.radius + (port && !port.surface ? port.pos.length() - place.planet.radius + 1400 : high * 0.5));
    ship.pos.addScaledVector(port?.toward ?? Y, -5200);
    heading.copy(port ? port.pos : new Vector3()).sub(ship.pos).normalize();
    frame(heading, up, ship.quat);
    this.game.sys.flight.enter();
  }

  sleep(): string | null {
    if (!this.under) return "Nothing to sleep through. Plot a crossing first.";
    if (this.halted) return "Not with something out there.";
    if (this.phase !== "awake") return null;
    this.phase = "down";
    this.t = 0;
    this.game.bus.emit("fact", "slept");
    this.game.bus.emit("sound", { name: "cryo" });
    return null;
  }

  wake(): void {
    if (this.phase === "awake" || this.phase === "up") return;
    this.phase = "up";
    this.t = 0;
    this.game.bus.emit("sound", { name: "cryo" });
  }

  private doze(dt: number): void {
    if (this.phase === "awake") return;
    this.t += dt;
    if (this.phase === "asleep" && this.game.controls.take("cryo")) this.wake();
    if (this.t < RULES.time.cryoCycle) return;
    if (this.phase === "down") {
      this.phase = "asleep";
      this.t = 0;
    } else if (this.phase === "up") this.phase = "awake";
  }

  /** Speed change left in the tank, in m/s. */
  get reserve(): number {
    const d = driveOf(this.game.state);
    return RULES.travel.exhaust * Math.log((d.dry + d.fuel) / d.dry);
  }
}
