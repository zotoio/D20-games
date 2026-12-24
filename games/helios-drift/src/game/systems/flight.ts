import { clamp, clamp01, damp, lerp } from "@demos/core";
import { Quaternion, Vector3 } from "three";
import { RULES } from "../../content/rules.ts";
import { frame } from "../crew.ts";
import { shipStats } from "../stats.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

const F = RULES.flight;
const want = new Vector3();
const up = new Vector3();
const fwd = new Vector3();
const n = new Vector3();
const spin = new Quaternion();
const goal = new Quaternion();
const axis = new Vector3();

/** Hand flying, landing and lifting off. */
export class Flight implements System {
  private readonly game: Game;
  /** Where the mouse has pushed the stick. */
  readonly stick = { x: 0, y: 0 };
  /** Fastest the computer will let her go here. */
  limit = 0;
  altitude = Infinity;
  /** 0 level, 1 cliff, under the ship while landing. */
  slope = 0;
  landing = false;
  boosting = false;
  /** Pushed about by the wind, m/s. */
  readonly wind = new Vector3();
  /** Seconds until the ice gives way. */
  cracking = 0;
  private roverWarned = 0;
  private refused = 0;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.landing = false;
    this.cracking = 0;
    this.game.ship.vel.set(0, 0, 0);
    this.game.ship.throttle = 0;
    this.measure();
  }

  get speed(): number {
    return this.game.ship.vel.length();
  }

  private measure(): void {
    const { ship, place } = this.game;
    this.altitude = place.altitude(ship.pos) - ship.def.gear;
  }

  update(dt: number): void {
    const { ship, state, crew, sys, controls } = this.game;
    this.roverWarned = Math.max(0, this.roverWarned - dt);
    this.refused = Math.max(0, this.refused - dt);
    ship.gear = clamp01(ship.gear + (ship.landed || (this.landing && this.altitude < 400) ? dt : -dt) / 1.6);
    if (state.docked || sys.transit.moving) return;
    this.measure();
    const seated = crew.mode === "seat";
    if (ship.landed) {
      this.rest(dt, seated);
      return;
    }
    const st = shipStats(state);
    this.steer(dt, seated, st.turn);
    if (seated && controls.take("land")) this.toggleLanding();
    if (seated) {
      ship.throttle = clamp01(ship.throttle + controls.axis("back", "forward") * dt * 0.75);
      if (controls.held("stop")) ship.throttle = 0;
    } else ship.throttle = 0;
    this.boosting = seated && controls.held("boost") && ship.throttle > 0.05 && !this.landing && state.ship.fuel > 0;
    if (this.landing) this.descend(dt, seated);
    else this.cruise(dt, seated, st.top, st.thrust);
    this.blow(dt);
    ship.pos.addScaledVector(ship.vel, dt);
    this.touch(dt);
  }

  private steer(dt: number, seated: boolean, turn: number): void {
    const { ship, controls, place, settings } = this.game;
    const free = controls.alt;
    if (seated && !free) {
      const l = controls.look();
      this.stick.x = clamp(this.stick.x + l.x * 0.62, -1, 1);
      this.stick.y = clamp(this.stick.y + l.y * 0.62 * (settings.invert ? -1 : 1), -1, 1);
    }
    const ease = Math.exp(-dt * 1.5);
    this.stick.x *= ease;
    this.stick.y *= ease;
    const dead = (x: number) => (Math.abs(x) < 0.03 ? 0 : x);
    let yaw = -dead(this.stick.x);
    let pitch = -dead(this.stick.y);
    let roll = 0;
    if (seated) {
      yaw = clamp(yaw - controls.axis("yawLeft", "yawRight"), -1, 1);
      pitch = clamp(pitch + controls.axis("pitchDown", "pitchUp"), -1, 1);
      roll = -controls.axis("rollLeft", "rollRight");
    }
    if (this.landing) {
      pitch = 0;
      roll = 0;
      up.copy(this.game.place.up(ship.pos, up));
      fwd.copy(ship.forward).addScaledVector(up, -ship.forward.dot(up));
      if (fwd.lengthSq() < 0.01) fwd.copy(ship.up);
      frame(fwd.normalize(), up, goal);
      ship.quat.slerp(goal, 1 - Math.exp(-dt * 1.8));
    } else if (roll === 0 && place.planet && this.altitude < 20_000) {
      // Keeps the horizon level when nobody is asking for anything else, except when pointing near straight up or down.
      up.copy(place.up(ship.pos, up));
      const steep = Math.abs(ship.forward.dot(up));
      roll = clamp(-ship.right.dot(up) * 1.4, -0.6, 0.6) * clamp01((0.92 - steep) * 4);
    }
    const k = 1 - Math.exp(-dt * 5);
    ship.rate.x += (pitch * turn - ship.rate.x) * k;
    ship.rate.y += (yaw * turn - ship.rate.y) * k;
    ship.rate.z += (roll * turn * 1.3 - ship.rate.z) * k;
    const a = ship.rate.length() * dt;
    if (a > 1e-7) ship.quat.multiply(spin.setFromAxisAngle(axis.copy(ship.rate).normalize(), a)).normalize();
  }

  private speedLimit(top: number): number {
    const { ship, place } = this.game;
    let l = place.planet ? Math.min(top, F.lowSpeed + this.altitude * F.perMetre) : Math.min(top, 420);
    for (const p of place.ports) l = Math.min(l, 36 + Math.max(0, ship.pos.distanceTo(p.pos) - 120) * 0.24);
    return l;
  }

  private cruise(dt: number, seated: boolean, top: number, thrust: number): void {
    const { ship, state, controls, place } = this.game;
    this.limit = this.speedLimit(top);
    const dry = state.ship.fuel <= 0;
    const push = this.boosting ? F.boost : 1;
    want.copy(ship.forward).multiplyScalar(ship.throttle * this.limit * push * (dry ? 0.25 : 1));
    if (seated) {
      const s = Math.min(this.limit * 0.35, 70);
      want.addScaledVector(ship.right, controls.axis("left", "right") * s).addScaledVector(ship.up, controls.axis("down", "up") * s);
    }
    if (place.planet && !this.boosting) {
      // The computer will not fly itself into the ground.
      up.copy(place.up(ship.pos, up));
      const floor = -(6 + Math.max(0, this.altitude) * 0.42);
      const down = want.dot(up);
      if (down < floor) want.addScaledVector(up, floor - down);
    }
    n.copy(want).sub(ship.vel);
    const gap = n.length();
    const accel = thrust * push * (1 + ship.vel.length() / 260);
    if (gap > 0.001) ship.vel.addScaledVector(n, Math.min(1, (accel * dt) / gap));
    ship.burn = damp(ship.burn, clamp01(ship.throttle * 0.85 + (this.boosting ? 0.35 : 0) + Math.min(0.2, gap / 60)), 5, dt);
    state.ship.fuel = Math.max(0, state.ship.fuel - ship.def.tank * F.fuelPerSecond * 0.22 * (ship.throttle + (this.boosting ? 1.4 : 0)) * dt);
  }

  toggleLanding(): void {
    const { place, ship } = this.game;
    if (this.landing) {
      this.landing = false;
      this.game.say("Landing cancelled.");
      return;
    }
    if (!place.planet) {
      this.game.say("There is no ground here.", "warn");
      return;
    }
    if (this.altitude > 2500) {
      this.game.say(`Too high to land. Come down to 2,500 m.`, "warn");
      return;
    }
    this.landing = true;
    ship.throttle = 0;
    this.game.bus.emit("sound", { name: "gear" });
  }

  private descend(dt: number, seated: boolean): void {
    const { ship, place, controls } = this.game;
    const planet = place.planet!;
    up.copy(place.up(ship.pos, up));
    const d = { x: up.x, y: up.y, z: up.z };
    this.slope = planet.slope(d, 9);
    const reach = Math.min(70, 16 + this.altitude * 0.12);
    want.set(0, 0, 0);
    if (seated) {
      fwd.copy(ship.forward).addScaledVector(up, -ship.forward.dot(up)).normalize();
      want.addScaledVector(fwd, controls.axis("back", "forward") * reach).addScaledVector(n.crossVectors(fwd, up), controls.axis("left", "right") * reach);
    }
    const bad = planet.isLiquid(d) ? `Nothing to stand on but ${planet.biome.sea!.kind}.` : this.slope > F.maxSlope * 0.5 ? "Too steep to set down here." : null;
    let sink = clamp(this.altitude * 0.36, 2.4, 95);
    if (bad && this.altitude < 45) {
      sink = Math.max(0, (this.altitude - 30) * 0.4);
      if (this.refused === 0) {
        this.refused = 6;
        this.game.say(`${bad} Slide over with W A S D.`, "warn");
      }
    }
    if (controls.held("up") && seated) sink = -20;
    want.addScaledVector(up, -sink);
    ship.vel.lerp(want, 1 - Math.exp(-dt * 1.9));
    this.limit = reach;
    ship.burn = damp(ship.burn, 0.35, 3, dt);
  }

  /** Weather has opinions about where the ship goes. */
  private blow(dt: number): void {
    const { ship, place, state } = this.game;
    const force = place.biome && place.planet ? place.biome.hazards.wind : 0;
    if (force === 0 || this.altitude > 1800) return void this.wind.set(0, 0, 0);
    const t = state.time;
    const gust = 0.55 + 0.45 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1.3) + 0.35 * Math.sin(t * 1.9);
    up.copy(place.up(ship.pos, up));
    fwd.set(-up.z, 0, up.x).normalize();
    this.wind.copy(fwd).multiplyScalar(force * gust * clamp01(1.2 - this.altitude / 1800));
    ship.pos.addScaledVector(this.wind, dt * (this.landing ? 0.42 : 0.6));
  }

  private touch(dt: number): void {
    const { ship, place, sys, bus } = this.game;
    const r = ship.def.radius;
    for (const p of place.ports) {
      n.copy(ship.pos).sub(p.core);
      const gap = n.length() - p.r - r * 0.5;
      if (gap < 0) this.bump(n.normalize(), -gap);
    }
    for (const k of place.rocks) {
      n.set(ship.pos.x - k.pos.x, ship.pos.y - k.pos.y, ship.pos.z - k.pos.z);
      const gap = n.length() - k.r * 0.95 - r * 0.55;
      if (gap < 0) this.bump(n.normalize(), -gap);
    }
    if (!place.planet) return;
    this.measure();
    if (this.altitude > 0) return;
    up.copy(place.up(ship.pos, up));
    const d = { x: up.x, y: up.y, z: up.z };
    const slope = place.planet.slope(d, 9);
    const fall = -ship.vel.dot(up);
    const upright = ship.up.dot(up);
    const slide = Math.sqrt(Math.max(0, ship.vel.lengthSq() - fall * fall));
    ship.pos.addScaledVector(up, -this.altitude);
    this.altitude = 0;
    if (!place.planet.isLiquid(d) && fall < F.hardTouch && slide < 26 && upright > 0.8 && slope < F.maxSlope) {
      if (fall > F.softTouch) sys.damage.ship(((fall - F.softTouch) / (F.hardTouch - F.softTouch)) * ship.def.hull * 0.5, "a hard landing");
      if (this.game.state.ship.hull <= 0) return;
      this.settleDown(d, slope);
      return;
    }
    const n3 = place.planet.normal(d, 9);
    n.set(n3.x, n3.y, n3.z);
    this.bump(n, 0.2);
    if (place.planet.isLiquid(d) && place.biome!.sea!.kind === "lava") sys.damage.ship(30 * dt, "lava");
    bus.emit("burst", { kind: "dust", pos: ship.pos, up, size: 4 });
  }

  private bump(normal: Vector3, out: number): void {
    const { ship, sys, bus } = this.game;
    ship.pos.addScaledVector(normal, out);
    const into = -ship.vel.dot(normal);
    if (into <= 0) return;
    ship.vel.addScaledVector(normal, into * 1.35);
    ship.vel.multiplyScalar(0.8);
    ship.throttle *= 0.5;
    if (into > F.softTouch) sys.damage.ship(((into - F.softTouch) / 60) * ship.def.hull * 0.55, "a collision");
    bus.emit("sound", { name: "clang", gain: clamp01(into / 30) });
    bus.emit("shake", clamp01(into / 40));
  }

  private settleDown(d: { x: number; y: number; z: number }, slope: number): void {
    const { ship, place, bus, state } = this.game;
    ship.landed = true;
    this.landing = false;
    ship.vel.set(0, 0, 0);
    ship.rate.set(0, 0, 0);
    ship.throttle = 0;
    this.stick.x = this.stick.y = 0;
    const g = place.planet!.normal(d, 9);
    up.set(g.x, g.y, g.z);
    fwd.copy(ship.forward).addScaledVector(up, -ship.forward.dot(up)).normalize();
    frame(fwd, up, ship.quat);
    bus.emit("landed", { slope });
    bus.emit("fact", "landed");
    bus.emit("sound", { name: "touchdown" });
    bus.emit("shake", 0.3);
    bus.emit("burst", { kind: "dust", pos: ship.pos.clone().addScaledVector(up, -ship.def.gear), up, size: ship.def.radius });
    const mass = shipStats(state).mass;
    if (mass > place.planet!.bearing(d)) {
      this.cracking = 9;
      this.game.say(`The ice will not hold ${Math.round(mass)} tonnes. Lift off.`, "alarm");
      bus.emit("sound", { name: "ice" });
    } else bus.emit("checkpoint", null);
  }

  private rest(dt: number, seated: boolean): void {
    const { ship, controls, bus, sys } = this.game;
    ship.burn = damp(ship.burn, 0, 3, dt);
    this.stick.x = this.stick.y = 0;
    if (this.cracking > 0) {
      const was = this.cracking;
      this.cracking -= dt;
      if (Math.floor(was) !== Math.floor(this.cracking)) {
        bus.emit("sound", { name: "ice" });
        bus.emit("burst", { kind: "crack", pos: ship.pos.clone().addScaledVector(ship.up, -ship.def.gear), up: ship.up, size: ship.def.radius });
        bus.emit("shake", lerp(0.6, 0.2, this.cracking / 9));
      }
      if (this.cracking <= 0) {
        // She goes through, and the drives fire on their own to climb out.
        sys.damage.ship(ship.def.hull * 0.35, "the ice giving way");
        if (this.game.state.ship.hull > 0 && ship.landed) {
          this.game.say("The ice broke. The drives have pulled her clear.", "alarm");
          if (this.game.crew.aboard) this.liftOff(24);
          else this.cracking = 6;
        }
      }
    }
    if (!seated || !(controls.held("up") || controls.held("forward") || controls.take("land"))) return;
    if (this.game.state.rover.out && this.roverWarned === 0) {
      this.roverWarned = 5;
      this.game.say("The rover is still outside. Lift again to leave it.", "warn");
      controls.release();
      return;
    }
    if (this.game.state.rover.out && this.roverWarned > 4) return;
    if (this.game.state.rover.out) sys.rover.abandon();
    this.liftOff(9);
  }

  liftOff(speed: number): void {
    const { ship, bus } = this.game;
    ship.landed = false;
    ship.rampDown = false;
    this.cracking = 0;
    ship.pos.addScaledVector(ship.up, 0.6);
    ship.vel.copy(ship.up).multiplyScalar(speed);
    ship.burn = 0.7;
    bus.emit("liftoff", null);
    bus.emit("sound", { name: "liftoff" });
    bus.emit("burst", { kind: "dust", pos: ship.pos.clone().addScaledVector(ship.up, -ship.def.gear), up: ship.up, size: ship.def.radius });
  }
}
