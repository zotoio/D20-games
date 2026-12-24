import { clamp01, damp } from "@demos/core";
import { Vector3 } from "three";
import type { Audio, Ears, Levels } from "../audio/index.ts";
import { RULES } from "../content/rules.ts";
import type { Game } from "../game/game.ts";
import type { Rig } from "./rig.ts";
import type { Stage } from "./stage.ts";

/** Listens to one playthrough: what the drives, the air and the suit are doing, and who is shooting. */
export class Hearing {
  private readonly game: Game;
  private readonly stage: Stage;
  private readonly rig: Rig;
  private readonly audio: Audio;
  private readonly off: () => void;
  private readonly right = new Vector3();
  private drive = 0;
  private threat = 0;

  constructor(game: Game, stage: Stage, rig: Rig, audio: Audio) {
    this.game = game;
    this.stage = stage;
    this.rig = rig;
    this.audio = audio;
    this.off = game.bus.on("sound", ({ name, pos, gain }) => audio.play(name, pos ?? null, gain));
  }

  /** `quiet` is for menus over a paused game. */
  update(dt: number, quiet: boolean): void {
    const { crew, ship, sys, state, place } = this.game;
    const cam = this.stage.camera;
    const thin = clamp01(place.air(cam.position) * 1.6);
    const aboard = crew.aboard && !this.rig.outsideView;
    const suit = crew.mode === "foot" || crew.mode === "eva";
    const ears: Ears = { pos: cam.position, right: this.right.set(1, 0, 0).applyQuaternion(cam.quaternion), air: aboard ? 0.5 : thin, sealed: aboard || suit };

    const seat = crew.mode === "seat";
    const under = sys.transit.moving;
    this.drive = damp(this.drive, ship.landed || state.docked ? 0 : clamp01(Math.abs(ship.throttle) * 0.75 + (sys.flight.boosting ? 0.35 : 0)), 5, dt);
    const near = crew.aboard ? 1 : clamp01(1 - crew.pos.distanceTo(ship.pos) / 60) * thin;
    const awake = 1 - sys.transit.drowsy * 0.75;
    const torch = under ? ship.burn : 0;
    const rush = aboard || seat ? clamp01((ship.vel.length() / 260) * place.air(ship.pos)) : 0;
    const tool = crew.outside && sys.mining.beams.length > 0;
    const wind = clamp01(thin * (0.35 + sys.flight.wind.length() / 26));
    const bed = place.biome?.sound.bed;
    const outside = crew.outside ? 1 : ship.ramp > 0.3 && ship.landed ? 0.5 : seat && ship.landed ? 0.16 : seat && place.planet && sys.flight.altitude < 400 ? 0.12 : 0;

    const levels: Levels = {
      drive: [this.drive * near * (seat ? 0.8 : 0.5) * awake, 0.72 + this.drive * 0.5],
      torch: [torch * (seat ? 0.8 : 0.62) * awake, 0.86 + torch * 0.16],
      hum: [crew.aboard ? (state.docked ? 0.5 : 0.8) * awake : 0, 0.92 + state.ship.power.engines * 0.03],
      rush: [rush, 0.8 + rush * 0.7],
      laser: [sys.mining.beams.length ? (tool ? 0.8 : 0.9) : 0, tool ? 1.35 : 0.9],
      jet: [sys.walking.jetting ? 0.9 : 0, 1],
      motor: [crew.mode === "rover" ? 0.35 + clamp01(Math.abs(sys.rover.speed) / 18) * 0.65 : 0, 0.7 + clamp01(Math.abs(sys.rover.speed) / 18) * 0.9],
      breath: [suit ? 0.5 + (state.pilot.oxygen < 120 ? 0.4 : 0) : 0, 0.95 + (state.pilot.oxygen < 120 ? 0.3 : 0) + (state.pilot.health < 40 ? 0.2 : 0)],
      wind: [outside * wind, 0.85 + wind * 0.4],
      dock: [state.docked ? 1 : 0],
    };
    if (bed && bed !== "wind") levels[bed] = [outside * Math.max(0.35, thin)];
    if (sys.scanner.clarity() < 0.9) levels.static = [(1 - sys.scanner.clarity()) * 0.9];
    if (quiet) for (const l of Object.values(levels) as [number, number?][]) l[0] *= 0.25;

    const hostile = clamp01(sys.enemies.hunting * 0.4 + (sys.damage.quiet < 6 ? 0.4 : 0));
    const failing = state.ship.hull < ship.def.hull * 0.3 || state.pilot.oxygen < RULES.suit.oxygen * 0.1 ? 0.3 : 0;
    this.threat = damp(this.threat, quiet ? 0 : Math.max(hostile, failing), 1, dt);
    this.audio.update(dt, ears, levels, { threat: this.threat, root: place.biome?.sound.root ?? -1, dark: place.biome?.sound.dark ?? 0.35, hushed: quiet || sys.transit.sleeping });
  }

  dispose(): void {
    this.off();
  }
}
