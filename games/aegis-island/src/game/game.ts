import { Emitter } from "@demos/core";
import { PhysicsLoop } from "../world/physics.ts";
import type { Audio } from "../audio/audio.ts";
import { keyFor, type Action } from "../content/keys.ts";
import { FINAL_RELAY } from "../content/relays.ts";
import type { Settings } from "../content/settings/index.ts";
import type { Stage } from "../render/stage.ts";
import { Combat, type Target } from "./combat.ts";
import type { GameEvents, GameUi, PlaySound } from "./events.ts";
import type { Input } from "./input.ts";
import type { Netplay } from "./netplay/netplay.ts";
import { Player } from "./player.ts";
import { blankSave, newInventory, type Inventory, type SaveData } from "./save.ts";
import { newStory, type Story } from "./story.ts";
import { System, type Phase } from "./system.ts";
import { createSystems, type Systems } from "./systems/index.ts";

export type Mode = "story" | "skirmish";

export interface GameOptions {
  stage: Stage;
  audio: Audio;
  input: Input;
  ui: GameUi;
  settings: Settings;
  mode: Mode;
  chaos: boolean;
  save: SaveData | null;
}

const SURVEY = 0.25;

/**
 * One run on one island. This holds the state every system shares and runs them in order.
 * The rules themselves live in systems/, one file each.
 */
export class Game {
  readonly stage: Stage;
  readonly audio: Audio;
  readonly input: Input;
  readonly ui: GameUi;
  readonly bus = new Emitter<GameEvents>();
  readonly mode: Mode;
  readonly combat: Combat;
  readonly player: Player;
  readonly inventory: Inventory;
  readonly story: Story = newStory();
  readonly sys: Systems;
  settings: Settings;
  /** Seconds of hit-stop left after a kill. Simulation holds while the picture keeps drawing. */
  hitStop = 0;
  /** Whether Chaos Bots roam the island. */
  chaos: boolean;
  /** Null when playing alone. */
  net: Netplay | null = null;
  /** Seconds since this session began, and since the run did. */
  time = 0;
  playSeconds = 0;
  /** Plays a sound at a place, or in the player's head when `p` is null. */
  readonly sound: PlaySound = (name, p = null, gain = 1, rate = 1) => this.audio.play(name, p, gain, rate);
  private readonly loop = new PhysicsLoop();
  private readonly phases = new Map<Phase, System[]>();
  private untilSurvey = 0;
  private disposed = false;

  constructor(o: GameOptions) {
    this.stage = o.stage;
    this.audio = o.audio;
    this.input = o.input;
    this.ui = o.ui;
    this.settings = o.settings;
    this.mode = o.save?.mode ?? o.mode;
    this.chaos = o.chaos;
    this.combat = new Combat(o.stage.collision, o.stage.fx, o.settings, {
      sound: this.sound,
      explosion: (at, radius, kind, local) => this.bus.emit("explosion", { at, radius, kind, local }),
      landed: (target, damage, head, by) => this.bus.emit("landed", { target, damage, head, by }),
    });
    this.player = new Player(o.stage.world, o.stage.collision, o.settings);
    this.inventory = o.save ? structuredClone(o.save.inventory) : newInventory(o.settings.startKit);
    this.sys = createSystems(this);
    this.configure(o.settings);
    if (o.save) {
      this.playSeconds = o.save.playSeconds;
      this.run("load", o.save);
    } else this.run("begin");
  }

  /** The run is won once the final relay is cut. */
  get won(): boolean {
    return this.story.relays.has(FINAL_RELAY);
  }

  /** Calls one phase on every system that has it, in registry order. */
  run<P extends Phase>(phase: P, ...args: Parameters<System[P]>): void {
    let list = this.phases.get(phase);
    if (!list) {
      list = Object.values<System>(this.sys).filter((s) => s[phase] !== System.prototype[phase]);
      this.phases.set(phase, list);
    }
    for (const s of list) (s[phase] as (...a: Parameters<System[P]>) => void)(...args);
  }

  configure(s: Settings): void {
    this.settings = this.combat.rules = this.player.rules = s;
    this.run("configure", s);
  }

  snapshot(): SaveData {
    const out = blankSave(this.stage.world.seed, this.mode, structuredClone(this.inventory));
    out.playSeconds = Math.round(this.playSeconds);
    this.run("save", out);
    return out;
  }

  tick(dt: number, control: boolean): void {
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      return;
    }
    this.time += dt;
    this.playSeconds += dt;
    this.run("tick", dt, control);
    this.run("settle", dt);
    this.untilSurvey -= dt;
    if (this.untilSurvey <= 0) {
      this.untilSurvey = SURVEY;
      this.run("survey", SURVEY);
    }
    this.run("late", dt);
  }

  /** One rendered frame. `control` is false while a menu has the mouse. */
  frame(dt: number, control: boolean, paused: boolean): void {
    if (this.disposed) return;
    const look = this.input.takeLook(dt);
    if (control) this.run("input", look);
    const alpha = paused ? 1 : this.loop.advance(dt, (step) => this.tick(step, control));
    this.input.endFrame();
    if (!paused) this.run("animate", dt, alpha);
    this.run("frame", { dt, alpha, control, paused, look });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.run("dispose");
    this.bus.clear();
  }

  // ---- Shared questions --------------------------------------------------

  /** Metres from the player, ignoring height. */
  distance(p: { x: number; z: number }): number {
    return Math.hypot(p.x - this.player.x, p.z - this.player.z);
  }

  /** Whether the player did it, on foot or from a vehicle. */
  isMine(by: Target | null): boolean {
    return !!by && (by === this.player || by === this.sys.garage.riding);
  }

  /** What to call whoever did something to the player. */
  nameOf(t: Target): string {
    return t === this.player ? "your own blast" : (t.label ?? "AEGIS");
  }

  /** The player's own name for a key. */
  key(a: Action): string {
    return keyFor(this.settings.keys, a);
  }

  /** Puts key names into written lines, for example "Press {map}". */
  fill(text: string): string {
    return text.replace(/\{(\w+)\}/g, (all, a: string) => (a in this.settings.keys ? this.key(a as Action) : all));
  }
}
