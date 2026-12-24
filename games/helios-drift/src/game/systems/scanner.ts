import { clamp01 } from "@demos/core";
import type { Vector3 } from "three";
import type { BodyId } from "../../content/bodies.ts";
import { surveyValue, resolve } from "../../world/scan.ts";
import type { Site } from "../../world/sites.ts";
import { faulty, shipStats } from "../stats.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

/** What a ping on foot turned up: a direction and a distance, fading. */
export interface Echo {
  pos: Vector3;
  item: string;
}
const PING_REACH = 420;

/** Looks at worlds from above, and at the ground from the ground. */
export class Scanner implements System {
  private readonly game: Game;
  /** 0 to 1 while a sweep runs, else null. */
  sweep: number | null = null;
  /** Sites the ship knows on this world. */
  known: Site[] = [];
  /** Raised when `known` changes. */
  version = 0;
  /** 0 to 1. How strongly the scan is painted on the world. */
  overlay = 0;
  shown = false;
  /** Seconds since the last ping on foot. */
  ping = Infinity;
  readonly echoes: Echo[] = [];
  private seconds = 6;
  private detail = 0;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    const { place, state } = this.game;
    this.sweep = null;
    this.shown = false;
    this.overlay = 0;
    this.echoes.length = 0;
    const ids = new Set(place.body ? state.scans[place.body] : []);
    this.known = place.planet?.sites.filter((s) => ids.has(s.id)) ?? [];
    this.version++;
  }

  /** Why the scanner will not run, or null. The lab sees further than the bridge. */
  refusal(lab = false): string | null {
    const { place, state, sys } = this.game;
    if (state.docked) return "Undock before scanning.";
    if (sys.transit.moving) return "Nothing in range at this speed.";
    if (faulty(state, "sensors")) return "The sensor array is dark. Repair it first.";
    if (!place.planet) return place.kind === "belt" ? "Rock glitter blinds the ground scanner. Your mining sight marks ore here." : "No world in range.";
    const range = shipStats(state).scan.range * (lab ? 1.35 : 1);
    if (sys.flight.altitude > range) return `Too high. This sensor reaches ${Math.round(range / 1000)} km.`;
    return null;
  }

  start(lab = false): void {
    const no = this.refusal(lab);
    if (no) {
      this.game.say(no, "warn");
      this.game.bus.emit("sound", { name: "deny" });
      return;
    }
    if (this.sweep !== null) return;
    const { scan } = shipStats(this.game.state);
    this.sweep = 0;
    this.seconds = scan.seconds;
    this.detail = Math.min(1, scan.detail * (lab ? 1.15 : 1));
    this.shown = true;
    this.game.bus.emit("sound", { name: "sweep" });
  }

  update(dt: number): void {
    const { crew, controls } = this.game;
    this.ping += dt;
    if (controls.take("scan")) {
      if (crew.mode === "seat") {
        if (this.shown && this.sweep === null) this.shown = false;
        else if (this.known.length && this.sweep === null && !this.fresh()) this.shown = true;
        else this.start();
      } else if (crew.outside) this.listen();
    }
    this.overlay = clamp01(this.overlay + (this.shown ? dt : -dt) * 1.4);
    if (this.sweep === null) return;
    this.sweep += dt / this.seconds;
    if (this.sweep >= 1) this.finish();
  }

  /** True when a better sensor would find more than is known. */
  fresh(): boolean {
    const p = this.game.place.planet;
    if (!p) return true;
    return resolve(p, shipStats(this.game.state).scan.detail).some((s) => !this.known.includes(s));
  }

  private finish(): void {
    const { place, state, bus, sys } = this.game;
    this.sweep = null;
    const p = place.planet;
    if (!p) return;
    const found = resolve(p, this.detail).filter((s) => !this.known.includes(s));
    this.known.push(...found);
    this.version++;
    state.scans[p.id] = this.known.map((s) => s.id);
    const value = Math.round(surveyValue(found));
    state.data += value;
    sys.trade.surveyed(p.id as BodyId);
    bus.emit("scanned", { body: p.id, fresh: found.length });
    bus.emit("fact", "scanned");
    bus.emit("sound", { name: "chime" });
    this.game.say(found.length ? `${found.length} new contacts. Survey data worth ${value} credits.` : "Nothing new down there.", found.length ? "good" : "info");
    if (!state.target) this.aimAtBest();
    if (found.length) bus.emit("open", "scan");
  }

  /** Sets the marker on the closest deposit nobody is guarding. */
  aimAtBest(): void {
    const { ship, place, state } = this.game;
    const near = (s: Site) => Math.hypot(s.dir.x * place.planet!.radius - ship.pos.x, s.dir.y * place.planet!.radius - ship.pos.y, s.dir.z * place.planet!.radius - ship.pos.z);
    const pick = this.known.filter((s) => s.kind === "deposit" && !s.guards.length).sort((a, b) => near(a) - near(b))[0];
    if (pick) state.target = `${place.body}/${pick.id}`;
  }

  /** Radar left where the player stands, 0 to 1. Fallout pockets eat it. */
  clarity(): number {
    const { place, crew, ship, state } = this.game;
    if (faulty(state, "sensors") && crew.aboard) return 0.25;
    if (!place.planet) return 1;
    const p = crew.outside ? crew.pos : ship.pos;
    const l = p.length();
    if (l - place.planet.radius > 2500) return 1;
    return 1 - place.planet.hazardsAt({ x: p.x / l, y: p.y / l, z: p.z / l }, place.sun(state.time)).scramble;
  }

  private listen(): void {
    if (this.ping < 2.5) return;
    this.ping = 0;
    this.echoes.length = 0;
    const { crew, sys, bus } = this.game;
    bus.emit("sound", { name: "ping" });
    const reach = PING_REACH * this.clarity();
    const near = sys.veins.list.filter((v) => v.left > 0 && v.pos.distanceTo(crew.pos) < reach).sort((a, b) => a.pos.distanceTo(crew.pos) - b.pos.distanceTo(crew.pos));
    for (const v of near.slice(0, 14)) this.echoes.push({ pos: v.pos, item: v.item });
    if (!near.length) this.game.say(reach < PING_REACH * 0.5 ? "Fallout is swallowing the ping." : "No ore within 400 metres.");
  }
}
