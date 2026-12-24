import { clamp, damp } from "@demos/core";
import { Quaternion, Vector3 } from "three";
import { RULES } from "../../content/rules.ts";
import { floorAt, rampCoords, rampFloor, walk } from "../../world/interior.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

const W = RULES.walk;
const wish = new Vector3();
const right = new Vector3();
const local = new Vector3();
const tmp = new Vector3();
const spin = new Quaternion();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const LOOK = 1.45;
/** Metres from the middle of a crashed hull at which its side stops a walker. */
const WRECK = 3.6;

/** Legs and jets: on the decks, on the ground, and adrift. The ramp is where one becomes another. */
export class Walking implements System {
  private readonly game: Game;
  private air = 0;
  private lastStep = 0;
  jetting = false;

  constructor(game: Game) {
    this.game = game;
  }

  update(dt: number): void {
    const { crew, ship, sys } = this.game;
    this.jetting = false;
    ship.ramp = clamp(ship.ramp + (ship.rampDown ? dt : -dt) / 2.4, 0, 1);
    if (sys.transit.sleeping) return;
    if (crew.mode === "seat") this.sit();
    else if (crew.mode === "walk") this.deck(dt);
    else if (crew.mode === "foot") this.ground(dt);
    else if (crew.mode === "eva") this.drift(dt);
  }

  private turn(): void {
    const { crew, controls } = this.game;
    const l = controls.look();
    crew.yaw -= l.x * LOOK;
    crew.pitch = clamp(crew.pitch - l.y * LOOK, -1.5, 1.5);
  }

  /** In the seat the mouse steers, unless the free look button is down or there is nothing to steer. */
  private sit(): void {
    const { crew, controls, sys, state } = this.game;
    if (controls.alt || sys.transit.moving || state.docked) {
      const l = controls.look();
      crew.yaw = clamp(crew.yaw - l.x * LOOK, -2.4, 2.4);
      crew.pitch = clamp(crew.pitch - l.y * LOOK, -1.2, 1.2);
    } else {
      crew.yaw *= 0.86;
      crew.pitch *= 0.86;
    }
  }

  /** Metres a second asked for, in the frame the feet are in. x is right and z is back. */
  private legs(out: Vector3): Vector3 {
    const { controls, crew } = this.game;
    out.set(controls.axis("left", "right"), 0, controls.axis("forward", "back"));
    if (out.lengthSq() > 1) out.normalize();
    return out.multiplyScalar(controls.held("boost") && out.z < 0 ? W.sprint : W.speed * (1 - crew.crouch * 0.5));
  }

  private paces(m: number, surface: string): void {
    const { crew, bus } = this.game;
    crew.stride += m;
    if (crew.stride - this.lastStep > 1.7) {
      this.lastStep = crew.stride;
      bus.emit("sound", { name: `step-${surface}`, gain: 0.5 });
    }
  }

  private deck(dt: number): void {
    const { crew, ship, controls, place } = this.game;
    const { hull } = ship;
    this.turn();
    crew.crouch = damp(crew.crouch, controls.held("down") ? 1 : 0, 10, dt);
    this.legs(wish).applyAxisAngle(Y, crew.yaw);
    const k = 1 - Math.exp(-W.accel * dt);
    crew.vel.x += (wish.x - crew.vel.x) * k;
    crew.vel.z += (wish.z - crew.vel.z) * k;
    const open = ship.ramp > 0.85;
    const was = { x: crew.pos.x, z: crew.pos.z };
    walk(hull, crew.pos, crew.vel.x * dt, crew.vel.z * dt, open);
    const moved = Math.hypot(crew.pos.x - was.x, crew.pos.z - was.z);
    const floor = floorAt(hull, crew.pos, open);
    if (crew.grounded && controls.take("up")) {
      crew.vel.y = 3.4;
      crew.grounded = false;
    }
    if (!crew.grounded || floor === null || floor < crew.pos.y - 0.5) {
      crew.grounded = false;
      crew.vel.y -= 9.8 * dt;
      crew.pos.y += crew.vel.y * dt;
      if (floor !== null && crew.pos.y <= floor) {
        crew.pos.y = floor;
        crew.vel.y = 0;
        crew.grounded = true;
      }
    } else {
      crew.vel.y = 0;
      crew.pos.y = damp(crew.pos.y, floor, 22, dt);
      this.paces(moved, "deck");
    }
    const { along } = rampCoords(hull.ramp, crew.pos.x, crew.pos.z);
    if (along > hull.ramp.length && open) this.stepOff(place.weightless);
    // Nobody falls out of the world because of a gap between two boxes.
    else if (crew.pos.y < -ship.def.gear - 6) this.toRamp();
  }

  /** Puts the pilot on their feet just inside the ramp. */
  toRamp(): void {
    const { crew, ship } = this.game;
    const r = ship.hull.ramp;
    crew.mode = "walk";
    crew.pos.set(r.x - r.dx * 0.9, r.y, r.z - r.dz * 0.9);
    crew.vel.set(0, 0, 0);
    crew.yaw = Math.atan2(r.dx, r.dz);
    crew.pitch = 0;
    crew.grounded = true;
  }

  /** Off the seat, facing aft down the ship. */
  standUp(): void {
    const { crew, ship } = this.game;
    const helm = ship.hull.spots.find((s) => s.def.use === "helm")!;
    crew.mode = "walk";
    crew.pos.set(helm.reach.x, helm.y, helm.reach.z + 0.45);
    crew.vel.set(0, 0, 0);
    crew.yaw = Math.PI;
    crew.pitch = 0;
    crew.grounded = true;
  }

  sitDown(): void {
    const { crew } = this.game;
    crew.mode = "seat";
    crew.yaw = crew.pitch = 0;
    crew.vel.set(0, 0, 0);
    crew.crouch = 0;
  }

  private stepOff(weightless: boolean): void {
    const { crew, ship, bus, place, up } = this.game;
    const dir = tmp.set(-Math.sin(crew.yaw), 0, -Math.cos(crew.yaw)).applyQuaternion(ship.quat);
    ship.toWorld(crew.pos, crew.pos);
    bus.emit("fact", "outside");
    if (weightless) {
      crew.mode = "eva";
      crew.pos.addScaledVector(ship.up, 1);
      crew.quat.copy(ship.quat).multiply(spin.setFromAxisAngle(Y, crew.yaw)).multiply(spin.setFromAxisAngle(X, crew.pitch));
      crew.vel.copy(dir).multiplyScalar(1.6);
      this.game.say("Free of the hull. W A S D, Space and C to move, X to stop.");
      return;
    }
    crew.mode = "foot";
    up.copy(crew.pos).normalize();
    crew.facing.copy(dir).addScaledVector(up, -dir.dot(up)).normalize();
    crew.vel.copy(crew.facing).multiplyScalar(2);
    crew.grounded = true;
    crew.jet = RULES.suit.jet;
    if (place.biome) this.game.say(place.biome.warning, "warn");
  }

  /** True when someone outside is on the ramp and heading in. Fills in where that is in ship space. */
  private onRamp(p: Vector3, out: Vector3, lift: number): boolean {
    const { ship, crew } = this.game;
    if (ship.ramp < 0.85) return false;
    const r = ship.hull.ramp;
    if (out.set(r.dx, 0, r.dz).applyQuaternion(ship.quat).dot(crew.vel) > -0.1) return false;
    ship.toLocal(p, out);
    const { along, side } = rampCoords(r, out.x, out.z);
    if (along < -0.5 || along > r.length - 0.35 || Math.abs(side) > r.w / 2 + 0.1) return false;
    const y = rampFloor(r, along);
    return out.y > y - 1.3 && out.y < y + 1.6 + lift;
  }

  private board(at: Vector3, dir: Vector3): void {
    const { crew, ship, sys } = this.game;
    const ahead = dir.clone().applyQuaternion(spin.copy(ship.quat).invert());
    const { along } = rampCoords(ship.hull.ramp, at.x, at.z);
    crew.mode = "walk";
    crew.pos.set(at.x, Math.max(at.y, rampFloor(ship.hull.ramp, along)), at.z);
    crew.yaw = Math.atan2(-ahead.x, -ahead.z);
    crew.pitch = clamp(crew.pitch, -1.2, 1.2);
    crew.vel.set(0, 0, 0);
    crew.grounded = true;
    sys.hold.stow();
  }

  private ground(dt: number): void {
    const { crew, controls, place, up, ship, bus } = this.game;
    const planet = place.planet!;
    const l = controls.look();
    crew.pitch = clamp(crew.pitch - l.y * LOOK, -1.5, 1.5);
    crew.facing.addScaledVector(up, -crew.facing.dot(up)).normalize().applyAxisAngle(up, -l.x * LOOK);
    crew.crouch = damp(crew.crouch, controls.held("down") ? 1 : 0, 10, dt);
    this.legs(wish);
    right.crossVectors(crew.facing, up);
    tmp.copy(right).multiplyScalar(wish.x).addScaledVector(crew.facing, -wish.z);

    const gravity = place.biome!.gravity;
    let rise = crew.vel.dot(up);
    crew.vel.addScaledVector(up, -rise);
    // Boots grip less in the air, and less again where there is little weight.
    const grip = (crew.grounded ? W.accel : 2.2) * Math.min(1, 0.45 + gravity / 12);
    crew.vel.lerp(tmp, 1 - Math.exp(-grip * dt));
    if (crew.grounded && controls.take("up")) {
      rise = W.jump;
      crew.grounded = false;
      this.air = 0;
      bus.emit("sound", { name: "step-grit", gain: 0.5 });
    }
    this.air += dt;
    if (!crew.grounded && this.air > 0.22 && controls.held("up") && crew.jet > 0) {
      this.jetting = true;
      rise += (RULES.suit.jetForce + gravity * 0.4) * dt;
      rise = Math.min(rise, 7.5);
      crew.jet = Math.max(0, crew.jet - dt);
    } else crew.jet = Math.min(RULES.suit.jet, crew.jet + (crew.grounded ? RULES.suit.jetRefill * 2 : RULES.suit.jetRefill * 0.3) * dt);
    rise -= gravity * dt;

    const from = tmp.copy(crew.pos).length();
    crew.pos.addScaledVector(crew.vel, dt).normalize().multiplyScalar(from);
    this.pushOut();
    const d = local.copy(crew.pos).normalize();
    const floor = planet.radius + planet.height({ x: d.x, y: d.y, z: d.z });
    let r = from + rise * dt;
    const climb = floor - r;
    if (climb >= 0 || (crew.grounded && climb > -0.45)) {
      if (!crew.grounded) {
        const hit = -rise;
        if (hit > 11) this.game.sys.damage.pilot((hit - 11) * 7, "the fall");
        bus.emit("sound", { name: "step-grit", gain: Math.min(1, 0.4 + hit / 12) });
      }
      r = floor;
      rise = 0;
      crew.grounded = true;
      this.paces(crew.vel.length() * dt, place.biome!.ground.detail === "ice" ? "ice" : place.biome!.ground.detail === "grit" ? "grit" : "rock");
    } else {
      if (crew.grounded) this.air = 0;
      crew.grounded = false;
    }
    crew.pos.copy(d).multiplyScalar(r);
    crew.vel.addScaledVector(up, rise);
    if (planet.isLiquid({ x: d.x, y: d.y, z: d.z }) && crew.grounded) {
      if (place.biome!.sea!.kind === "lava") this.game.sys.damage.pilot(45 * dt, "the lava");
      else crew.vel.multiplyScalar(Math.exp(-dt * 3));
    }
    if (ship.landed && this.onRamp(crew.pos, local, 0)) this.board(local, crew.facing);
  }

  /** Trees, rocks, the ship, stations and the rover all take up room. */
  private pushOut(): void {
    const { crew, place, ship } = this.game;
    const d = local.copy(crew.pos).normalize();
    const R = crew.pos.length();
    for (const s of place.grove?.solids({ x: d.x, y: d.y, z: d.z }, 3) ?? []) {
      tmp.set(s.dir.x, s.dir.y, s.dir.z).multiplyScalar(R);
      const gap = crew.pos.distanceTo(tmp);
      const least = s.r + W.radius;
      if (gap < least && gap > 0.001) crew.pos.addScaledVector(tmp.sub(crew.pos).negate().normalize(), least - gap);
    }
    for (const f of place.fallen) {
      tmp.copy(crew.pos).sub(f.pos);
      if (tmp.lengthSq() > 900) continue;
      const along = Math.max(-f.length / 2, Math.min(f.length / 2, tmp.dot(f.axis)));
      tmp.addScaledVector(f.axis, -along);
      tmp.addScaledVector(f.up, -tmp.dot(f.up));
      const gap = tmp.length();
      if (gap < WRECK && gap > 0.001) crew.pos.addScaledVector(tmp.normalize(), WRECK - gap);
    }
    if (ship.landed && crew.pos.distanceToSquared(ship.pos) < 3600) ship.collide(crew.pos, W.radius, W.height);
    for (const p of place.ports) {
      if (!p.surface) continue;
      const gap = crew.pos.distanceTo(p.core);
      if (gap < p.r) crew.pos.addScaledVector(tmp.copy(crew.pos).sub(p.core).normalize(), p.r - gap);
    }
    crew.pos.normalize().multiplyScalar(R);
  }

  private drift(dt: number): void {
    const { crew, controls, ship, place } = this.game;
    const l = controls.look();
    crew.quat.multiply(spin.setFromAxisAngle(Y, -l.x * LOOK)).multiply(spin.setFromAxisAngle(X, -l.y * LOOK)).multiply(spin.setFromAxisAngle(Z, -controls.axis("rollLeft", "rollRight") * dt * 1.4)).normalize();
    wish.set(controls.axis("left", "right"), controls.axis("down", "up"), controls.axis("forward", "back"));
    const top = RULES.eva.speed * (controls.held("boost") ? 2.6 : 1);
    if (wish.lengthSq() > 0) {
      this.jetting = true;
      wish.normalize().applyQuaternion(crew.quat).multiplyScalar(RULES.eva.accel * (controls.held("boost") ? 2 : 1) * dt);
      crew.vel.add(wish);
      const v = crew.vel.length();
      if (v > top) crew.vel.multiplyScalar(damp(v, top, 2, dt) / v);
    } else crew.vel.multiplyScalar(Math.exp(-dt * (controls.held("stop") ? 3 : 0.35)));
    crew.pos.addScaledVector(crew.vel, dt);
    const solid = (at: Vector3, r: number) => {
      const gap = tmp.copy(crew.pos).sub(at).length();
      if (gap >= r) return;
      tmp.normalize();
      crew.pos.addScaledVector(tmp, r - gap);
      const into = crew.vel.dot(tmp);
      if (into < 0) crew.vel.addScaledVector(tmp, -into * 1.2);
    };
    for (const k of place.rocks) if (Math.abs(k.pos.x - crew.pos.x) < k.r + 5) solid(local.set(k.pos.x, k.pos.y, k.pos.z), k.r * 0.93 + 0.5);
    for (const p of place.ports) solid(p.core, p.r);
    if (this.onRamp(crew.pos, local, 1)) {
      tmp.set(0, 0, -1).applyQuaternion(crew.quat);
      crew.pitch = 0;
      this.board(local.addScaledVector(Y, -0.8), tmp);
      return;
    }
    if (ship.collide(crew.pos, 0.5)) crew.vel.multiplyScalar(0.6);
  }
}
