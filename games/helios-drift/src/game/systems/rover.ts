import { clamp, damp } from "@demos/core";
import { Vector3 } from "three";
import { RULES } from "../../content/rules.ts";
import { rampCoords } from "../../world/interior.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

const R = RULES.rover;
const right = new Vector3();
const tmp = new Vector3();
const up = new Vector3();

/** The Horizon's rover: out of the garage, across the ground and back. */
export class Rover implements System {
  private readonly game: Game;
  readonly pos = new Vector3();
  readonly facing = new Vector3(0, 0, -1);
  /** The ground's own up under the wheels, eased. */
  readonly lean = new Vector3(0, 1, 0);
  speed = 0;
  steer = 0;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    const r = this.game.state.rover;
    this.pos.copy(r.pos);
    this.facing.copy(r.facing);
    this.speed = 0;
    if (r.out) this.lean.copy(this.pos).normalize();
  }

  get out(): boolean {
    return this.game.state.rover.out;
  }

  /** Rolls it down the ramp and parks it clear of the end. */
  deploy(): string | null {
    const { ship, state, bus } = this.game;
    if (!ship.landed) return "The rover needs ground under it.";
    if (state.rover.out) return "The rover is already out.";
    ship.rampDown = true;
    const r = ship.hull.ramp;
    ship.toWorld({ x: r.x + r.dx * (r.length + 5), y: 0, z: r.z + r.dz * (r.length + 5) }, this.pos);
    this.facing.set(r.dx, 0, r.dz).applyQuaternion(ship.quat);
    state.rover = { out: true, health: R.health, pos: { ...this.pos }, facing: { ...this.facing }, cargo: {} };
    this.speed = 0;
    this.stand(1);
    bus.emit("sound", { name: "rover" });
    this.game.say("Rover is down the ramp. Press E beside it to climb in.", "good");
    return null;
  }

  /** Close enough to the ramp to drive aboard. */
  get home(): boolean {
    const { ship } = this.game;
    if (!this.out || !ship.landed || !ship.def.rover) return false;
    const r = ship.hull.ramp;
    const l = ship.toLocal(this.pos, tmp);
    const { along, side } = rampCoords(r, l.x, l.z);
    return along > -2 && along < r.length + 13 && Math.abs(side) < 9;
  }

  stow(): void {
    const { state, crew, sys, bus } = this.game;
    if (crew.mode === "rover") sys.walking.toRamp();
    sys.hold.unload(state.rover.cargo, "Rover");
    state.rover.out = false;
    bus.emit("sound", { name: "rover" });
    this.game.say("Rover stowed.", "good");
  }

  abandon(): void {
    this.game.state.rover.out = false;
    this.game.state.rover.cargo = {};
    this.game.say("Rover left behind. The next dock will replace it.");
  }

  mount(): void {
    const { crew, bus } = this.game;
    crew.mode = "rover";
    crew.yaw = 0;
    crew.pitch = 0;
    crew.vel.set(0, 0, 0);
    bus.emit("sound", { name: "rover" });
  }

  dismount(): void {
    const { crew } = this.game;
    crew.mode = "foot";
    right.crossVectors(this.facing, this.lean).normalize();
    crew.pos.copy(this.pos).addScaledVector(right, -2);
    crew.facing.copy(this.facing);
    crew.vel.set(0, 0, 0);
    this.speed = 0;
  }

  update(dt: number): void {
    const { crew, controls, state, sys, place } = this.game;
    if (!state.rover.out) return;
    if (!place.planet) return void (state.rover.out = false);
    const driving = crew.mode === "rover";
    if (driving) {
      const l = controls.look();
      crew.yaw = clamp(crew.yaw - l.x * 1.4, -2.2, 2.2);
      crew.pitch = clamp(crew.pitch - l.y * 1.4, -1, 0.9);
      if (controls.take("seat")) {
        this.dismount();
        return;
      }
    }
    const go = driving ? controls.axis("back", "forward") : 0;
    const top = R.speed * (driving && controls.held("boost") ? 1.35 : 1);
    this.speed = go === 0 ? damp(this.speed, 0, 1.6, dt) : clamp(this.speed + go * R.accel * dt, -top * 0.4, top);
    this.steer = damp(this.steer, driving ? controls.axis("right", "left") : 0, 6, dt);
    up.copy(this.pos).normalize();
    const bite = clamp(Math.abs(this.speed) / 5, 0, 1) * Math.sign(this.speed || 1);
    this.facing.applyAxisAngle(up, this.steer * R.turn * bite * dt);
    const was = tmp.copy(this.pos);
    const before = { x: was.x, y: was.y, z: was.z };
    this.pos.addScaledVector(this.facing, this.speed * dt);
    for (const s of place.grove!.solids({ x: up.x, y: up.y, z: up.z }, 5)) {
      tmp.set(s.dir.x, s.dir.y, s.dir.z).multiplyScalar(this.pos.length());
      const gap = this.pos.distanceTo(tmp);
      if (gap < s.r + 1.5) {
        this.pos.addScaledVector(tmp.sub(this.pos).negate().normalize(), s.r + 1.5 - gap);
        this.speed *= 0.9;
      }
    }
    const d = tmp.copy(this.pos).normalize();
    const v = { x: d.x, y: d.y, z: d.z };
    if (place.planet.isLiquid(v) || place.planet.slope(v, 4) > 0.36) {
      this.pos.copy(before);
      this.speed *= -0.25;
    }
    this.stand(1 - Math.exp(-dt * 9));
    if (driving) crew.pos.copy(this.pos);
    if (driving) crew.facing.copy(this.facing);
    if (driving) sys.walking.jetting = false;
    state.rover.pos = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
    state.rover.facing = { x: this.facing.x, y: this.facing.y, z: this.facing.z };
    if (state.rover.health <= 0) {
      if (driving) this.dismount();
      this.game.bus.emit("burst", { kind: "explosion", pos: this.pos.clone(), size: 4 });
      state.rover.out = false;
      this.game.say("The rover is gone, and what it carried with it.", "alarm");
    }
  }

  /** Puts the wheels on the ground and leans to match it. */
  private stand(k: number): void {
    const p = this.game.place.planet!;
    const d = tmp.copy(this.pos).normalize();
    const v = { x: d.x, y: d.y, z: d.z };
    const n = p.normal(v, 1.8);
    this.pos.copy(d).multiplyScalar(p.radius + p.height(v));
    this.lean.lerp(up.set(n.x, n.y, n.z), k).normalize();
    this.facing.addScaledVector(d, -this.facing.dot(d)).normalize();
  }
}
