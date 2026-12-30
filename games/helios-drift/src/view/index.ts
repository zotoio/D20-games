import { clamp01, damp, smoothstep } from "@demos/core";
import { Vector3 } from "three";
import { heliosAudioReady } from "../audio/index.ts";
import type { Game } from "../game/game.ts";
import { Effects } from "./effects.ts";
import { Foes } from "./actors/foes.ts";
import { Pilot } from "./actors/pilot.ts";
import { Things } from "./actors/things.ts";
import { Rig } from "./rig.ts";
import { ShipView } from "./ship.ts";
import type { Stage } from "./stage.ts";
import { WorldView } from "./world/index.ts";

const hand = new Vector3();

/** Everything seen of one playthrough. It reads the game and never changes it. */
export class View {
  readonly rig: Rig;
  private readonly game: Game;
  private readonly stage: Stage;
  private readonly world: WorldView;
  private readonly ship: ShipView;
  private readonly foes: Foes;
  private readonly things: Things;
  private readonly pilot: Pilot;
  readonly effects: Effects;
  /** 1 black. The app raises it to cover a cut. */
  private cover = 1;
  private place: unknown = null;
  private waited = 0;
  private frost = 0;
  private hurt = 0;
  /** The pilot's eyes. The app closes them for a waking. */
  readonly eyes = { open: 1, blur: 0 };

  constructor(game: Game, stage: Stage) {
    this.game = game;
    this.stage = stage;
    this.rig = new Rig(game, stage);
    this.world = new WorldView(game, stage);
    this.ship = new ShipView(game, stage);
    this.foes = new Foes(game, stage);
    this.things = new Things(game, stage);
    this.pilot = new Pilot(game, stage);
    this.effects = new Effects(game, stage, this.rig);
    stage.scene.add(this.foes.group, this.things.group, this.pilot.group);
  }

  /** True when the ground is in and the curtain is up. */
  get ready(): boolean {
    return this.cover < 0.05 && heliosAudioReady();
  }
  get settled(): boolean {
    return this.world.settled;
  }
  get chunks(): number {
    return this.world.chunks;
  }

  /** Draws one frame. `alpha` is how far the picture is between the last step and the next. */
  frame(dt: number, alpha: number, fade: number): void {
    const { game, stage } = this;
    const { crew, ship, sys, state } = game;
    if (game.place !== this.place) {
      this.place = game.place;
      this.cover = 1;
      this.waited = 0;
      this.rig.keep();
    }
    this.rig.update(dt, alpha);
    this.waited += dt;
    const hidden = this.cover > 0.5;
    const lite = stage.quality === "mobile" || stage.quality === "low";
    this.world.update(dt, hidden ? (lite ? 16 : 40) : lite ? 2 : 5);
    if (this.world.settled || this.waited > 6) this.cover = damp(this.cover, 0, 3.2, dt);

    const inside = this.rig.within;
    const low = game.place.planet !== null && sys.flight.altitude < 260;
    const reach = crew.mode === "foot" ? 60 : crew.mode === "rover" ? 110 : crew.mode === "seat" && low && !ship.landed && !state.docked ? 120 : crew.mode === "eva" ? 70 : ship.def.radius * 1.5;
    stage.light(game, dt, crew.outside ? crew.pos : this.rig.ship.pos, reach, inside, this.effects.flash);
    this.world.cull();

    this.ship.update(dt, this.rig, this.world.map);
    this.foes.update(dt);
    this.pilot.update(dt, this.rig);
    this.things.update(dt, inside, this.pilot.group.visible ? this.pilot.hand(hand) : null);
    this.effects.muzzle = crew.outside && crew.mode !== "rover" ? this.things.muzzle : null;
    this.effects.update(dt);

    const cold = crew.outside ? sys.life.feel.cold * 0.35 : 0;
    this.frost = damp(this.frost, Math.max(smoothstep(0, 0.7, sys.transit.drowsy), cold), 4, dt);
    this.hurt = damp(this.hurt, clamp01(sys.damage.sting + (crew.outside && state.pilot.health < 30 ? 0.35 : 0)), 7, dt);
    const suit = (crew.mode === "foot" || crew.mode === "eva") && !this.rig.outsideView;
    const noise = clamp01((1 - sys.scanner.clarity()) * 0.55) * (crew.outside ? 1 : 0.35);
    const asleep = smoothstep(0.55, 1, sys.transit.drowsy) * 0.62;
    stage.render({ time: state.played, hurt: this.hurt, fade: Math.max(this.cover, fade, asleep), visor: suit ? 1 : 0, static: noise * 0.36, frost: this.frost, lids: this.eyes.open, blur: this.eyes.blur });
  }

  dispose(): void {
    for (const d of [this.world, this.ship, this.foes, this.things, this.pilot, this.effects]) d.dispose();
    this.stage.clear();
  }
}
