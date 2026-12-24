import { clamp01 } from "@demos/core";
import { Vector3 } from "three";
import { RULES } from "../../content/rules.ts";
import { tangents } from "../../world/vec.ts";
import { boost } from "../stats.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

const tmp = new Vector3();
const up = new Vector3();

interface Vent {
  pos: Vector3;
  up: Vector3;
  /** Seconds until it blows. */
  fuse: number;
}

/** Air, heat, cold, fallout, lightning and geysers. Everything that is trying to kill you without meaning to. */
export class Life implements System {
  private readonly game: Game;
  /** What the suit is feeling, 0 to 1, for the readout and the picture. */
  readonly feel = { heat: 0, cold: 0, radiation: 0 };
  /** Share of a hazard pocket the player is standing in. */
  zone = 0;
  readonly vents: Vent[] = [];
  private bolt = 8;
  private vent = 12;
  private gasp = 0;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.vents.length = 0;
    this.feel.heat = this.feel.cold = this.feel.radiation = this.zone = 0;
  }

  update(dt: number): void {
    const { state, crew, sys, place, bus } = this.game;
    const { pilot } = state;
    if (crew.outside) pilot.oxygen = Math.max(0, pilot.oxygen - dt * (sys.walking.jetting ? 1.6 : 1));
    else pilot.oxygen = Math.min(RULES.suit.oxygen, pilot.oxygen + dt * 60);
    const stale = crew.aboard && state.ship.supplies <= 0 && !state.docked;
    this.gasp -= dt;
    if (pilot.oxygen <= 0 || stale) {
      sys.damage.pilot((stale ? 1.4 : 6) * dt, "lack of air");
      if (this.gasp <= 0) {
        this.gasp = 6;
        this.game.say(stale ? "The air aboard is spent. Dock, or use a cache." : "Suit oxygen is gone. Get aboard.", "alarm");
        bus.emit("sound", { name: "alarm" });
      }
    } else if (crew.aboard) pilot.health = Math.min(RULES.suit.health, pilot.health + dt * 0.8);
    if (place.planet && !state.docked) this.weather(dt);
  }

  private weather(dt: number): void {
    const { state, crew, place, ship, sys } = this.game;
    const planet = place.planet!;
    const at = crew.outside ? crew.pos : ship.pos;
    const high = sys.flight.altitude;
    if (crew.aboard && high > 3000) {
      this.feel.heat = this.feel.cold = this.feel.radiation = this.zone = 0;
      return;
    }
    up.copy(at).normalize();
    const h = planet.hazardsAt({ x: up.x, y: up.y, z: up.z }, place.sun(state.time));
    this.zone = h.zone;
    const guard = boost(state, "suit");
    const out = crew.outside ? 1 : 0;
    this.feel.heat = clamp01((h.heat * out) / 3);
    this.feel.cold = clamp01((h.cold * out) / 3);
    this.feel.radiation = clamp01((h.radiation * out) / 3);
    const harm = ((h.heat + h.cold + h.radiation) * out) / guard;
    if (harm > 0.05) sys.damage.pilot(harm * dt, h.heat > h.cold && h.heat > h.radiation ? "the heat" : h.cold > h.radiation ? "the cold" : "radiation", true);
    if (ship.landed && h.heat > 0) sys.damage.scorch(((h.heat * 0.28) / boost(state, "plating")) * dt);
    if (h.lightning > 0 && high < 1800) this.storm(dt, h.lightning, at);
    if (h.geysers > 0 && crew.outside) this.blowholes(dt, h.geysers);
  }

  private storm(dt: number, perMinute: number, at: Vector3): void {
    const { bus, sys, crew, ship, place, settings } = this.game;
    this.bolt -= dt;
    if (this.bolt > 0) return;
    this.bolt = (60 / perMinute) * (0.4 + this.game.rng.next() * 1.2);
    const t = tangents({ x: up.x, y: up.y, z: up.z });
    // Mostly a show. One in five looks for the player.
    const far = this.game.rng.next() < 0.2 ? this.game.rng.next() * 14 : 60 + this.game.rng.next() * 520;
    const a = this.game.rng.next() * Math.PI * 2;
    tmp.copy(at).addScaledVector(new Vector3(t.east.x, t.east.y, t.east.z), Math.cos(a) * far).addScaledVector(new Vector3(t.north.x, t.north.y, t.north.z), Math.sin(a) * far).normalize();
    const d = { x: tmp.x, y: tmp.y, z: tmp.z };
    const pos = tmp.clone().multiplyScalar(place.planet!.radius + place.planet!.height(d));
    bus.emit("burst", { kind: "lightning", pos, up: tmp.clone(), size: 420 });
    bus.emit("flash", (settings.flashes ? 1 : 0.15) * clamp01(1.1 - far / 700));
    bus.emit("sound", { name: "thunder", pos, gain: clamp01(1.2 - far / 700) });
    if (crew.outside) {
      const sheltered = ship.landed && crew.pos.distanceTo(ship.pos) < ship.def.radius;
      if (far < 12 && !sheltered) sys.damage.pilot(38 * (1 - far / 16), "lightning");
    } else if (far < 14 && !ship.landed) {
      sys.damage.ship(ship.def.hull * 0.05, "lightning");
      bus.emit("shake", 0.5);
    }
  }

  private blowholes(dt: number, perMinute: number): void {
    const { crew, bus, place, sys } = this.game;
    this.vent -= dt;
    if (this.vent <= 0) {
      this.vent = (60 / perMinute) * (0.5 + this.game.rng.next());
      const t = tangents({ x: up.x, y: up.y, z: up.z });
      const a = this.game.rng.next() * Math.PI * 2;
      const far = 3 + this.game.rng.next() * 26;
      tmp.copy(crew.pos).addScaledVector(new Vector3(t.east.x, t.east.y, t.east.z), Math.cos(a) * far).addScaledVector(new Vector3(t.north.x, t.north.y, t.north.z), Math.sin(a) * far).normalize();
      const d = { x: tmp.x, y: tmp.y, z: tmp.z };
      const pos = tmp.clone().multiplyScalar(place.planet!.radius + place.planet!.height(d));
      this.vents.push({ pos, up: tmp.clone(), fuse: 2 });
      bus.emit("sound", { name: "rumble", pos });
    }
    for (let i = this.vents.length - 1; i >= 0; i--) {
      const v = this.vents[i]!;
      const was = v.fuse;
      v.fuse -= dt;
      if (v.fuse > 0) {
        if (Math.floor(was * 6) !== Math.floor(v.fuse * 6)) bus.emit("burst", { kind: "steam", pos: v.pos, up: v.up, size: 1.2 });
        continue;
      }
      if (was > 0) {
        bus.emit("sound", { name: "geyser", pos: v.pos });
        const gap = crew.pos.distanceTo(v.pos);
        if (gap < 6 && crew.mode === "foot") {
          crew.vel.addScaledVector(v.up, 13);
          crew.grounded = false;
          sys.damage.pilot(22, place.biome!.sea?.kind === "lava" ? "an eruption" : "a geyser");
        }
        bus.emit("shake", clamp01(0.6 - gap / 40));
      }
      if (Math.floor(was * 14) !== Math.floor(v.fuse * 14)) bus.emit("burst", { kind: "steam", pos: v.pos, up: v.up, size: 7 });
      if (v.fuse < -1.3) this.vents.splice(i, 1);
    }
  }
}
