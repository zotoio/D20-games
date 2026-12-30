import { Emitter, SeededRng } from "@demos/core";
import { Quaternion, Vector3 } from "three";
import type { BodyId } from "../content/bodies.ts";
import { DEFAULTS, QUALITY, type Settings } from "../content/settings.ts";
import { Orbits } from "../world/orbits.ts";
import { norm, scale } from "../world/vec.ts";
import { Controls } from "./controls.ts";
import { Crew, frame } from "./crew.ts";
import type { GameEvents, Tone } from "./events.ts";
import { Place } from "./place.ts";
import { Ship } from "./ship.ts";
import type { State } from "./state.ts";
import { makeSystems, ORDER, type Systems } from "./systems/index.ts";

/** One playthrough. Knows nothing about drawing, sound or the page, so tests can play it. */
export class Game {
  readonly bus = new Emitter<GameEvents>();
  readonly controls = new Controls();
  /** Chance in play: scatter, lightning, breakages. The same save and the same inputs give the same luck. */
  readonly rng: SeededRng;
  readonly state: State;
  readonly orbits: Orbits;
  readonly crew = new Crew();
  readonly sys: Systems;
  ship: Ship;
  place: Place;
  settings: Settings = DEFAULTS;
  /** Resolved Auto/manual preset used for scatter and world detail. */
  detail: keyof typeof QUALITY = "ultra";
  /** Up at the player's position. */
  readonly up = new Vector3(0, 1, 0);

  constructor(state: State, settings: Settings = DEFAULTS) {
    this.state = state;
    this.settings = settings;
    this.rng = new SeededRng(state.seed).fork(`play-${Math.round(state.played * 60)}`);
    this.orbits = new Orbits(state.seed);
    this.ship = new Ship(state.ship.id);
    this.place = this.makePlace(state.voyage ? null : state.body);
    this.sys = makeSystems(this);
    this.restore();
  }

  makePlace(body: BodyId | null): Place {
    const { voyage, time } = this.state;
    const from = voyage ? norm(scale(voyage.p0, -1)) : norm(scale(this.orbits.at(this.state.body, time), -1));
    return new Place(body, this.state.seed, QUALITY[this.detail].scatter, from);
  }

  /** Moves everything to another place and lets the systems forget the old one. */
  enter(body: BodyId | null): void {
    this.place = this.makePlace(body);
    for (const id of ORDER) this.sys[id].enter?.();
  }

  /** A new career opens above and behind the first station, with it and the world in the same view. */
  private open(): void {
    const port = this.place.ports.find((p) => p.id === this.state.station)!;
    this.ship.pos.copy(port.pos).addScaledVector(port.toward, -1500).addScaledVector(port.up, 1100);
    frame(port.core.clone().sub(this.ship.pos).normalize(), port.up, this.ship.quat);
  }

  private restore(): void {
    const s = this.state;
    this.ship.pos.copy(s.ship.pos);
    this.ship.quat.set(...s.ship.quat).normalize();
    if (s.played === 0) this.open();
    this.ship.landed = s.ship.landed;
    this.crew.mode = s.crew.mode;
    this.crew.pos.copy(s.crew.pos);
    this.crew.yaw = s.crew.yaw;
    this.crew.pitch = s.crew.pitch;
    this.crew.facing.copy(s.crew.facing);
    if (this.crew.outside) {
      this.ship.ramp = 1;
      this.ship.rampDown = true;
    }
    if (this.ship.landed) this.ship.gear = 1;
    for (const id of ORDER) this.sys[id].enter?.();
  }

  /** Copies what moves into the state, ready to be written out. */
  snapshot(): State {
    const s = this.state;
    const p = (v: Vector3) => ({ x: v.x, y: v.y, z: v.z });
    s.ship.pos = p(this.ship.pos);
    s.ship.quat = [this.ship.quat.x, this.ship.quat.y, this.ship.quat.z, this.ship.quat.w];
    s.ship.landed = this.ship.landed;
    s.crew = { mode: this.crew.mode, pos: p(this.crew.pos), yaw: this.crew.yaw, pitch: this.crew.pitch, facing: p(this.crew.facing) };
    return s;
  }

  update(dt: number): void {
    this.state.played += dt;
    this.place.up(this.crew.outside ? this.crew.pos : this.ship.pos, this.up);
    for (const id of ORDER) this.sys[id].update?.(dt);
    this.controls.settle();
  }

  say(text: string, tone: Tone = "info"): void {
    this.bus.emit("notice", { text, tone });
  }

  /** The pilot's eyes, in the space of the place. */
  eye(pos = new Vector3(), quat = new Quaternion()): { pos: Vector3; quat: Quaternion; dir: Vector3 } {
    this.crew.eye(this.ship, this.up, pos, quat);
    return { pos, quat, dir: new Vector3(0, 0, -1).applyQuaternion(quat) };
  }
}
