import type { Target } from "./combat.ts";
import type { Game } from "./game.ts";
import type { Offer } from "./interaction.ts";
import type { SaveData } from "./save.ts";
import type { Settings } from "../content/settings/index.ts";

export interface Frame {
  /** Seconds since the last frame, whether or not the game is paused. */
  dt: number;
  /** How far this frame falls between the last two ticks, 0 to 1. */
  alpha: number;
  /** False while a menu has the mouse. */
  control: boolean;
  paused: boolean;
  look: { x: number; y: number };
}

/**
 * One part of the rules. Override only the phases it needs. Within a phase, systems run in the
 * order they appear in systems/index.ts.
 *
 * A constructor may subscribe to `game.bus` but not touch `game.sys`: later systems do not exist yet.
 */
export abstract class System {
  protected readonly game: Game;

  constructor(game: Game) {
    this.game = game;
  }

  /** Adds everything it owns that can be shot, at the start of a tick. */
  targets(_out: Target[]): void {}
  /** Fixed step, 60 times a second. `control` is false while a menu has the mouse. */
  tick(_dt: number, _control: boolean): void {}
  /** After every tick: projectiles land, then their results are dealt with. */
  settle(_dt: number): void {}
  /** Slow checks, four times a second. */
  survey(_dt: number): void {}
  /** End of the step, once the world is consistent. Saving happens here. */
  late(_dt: number): void {}

  /** Mouse movement and key presses, once per frame before the ticks. */
  input(_look: { x: number; y: number }): void {}
  /** Models, once per frame after the ticks, unless paused. */
  animate(_dt: number, _alpha: number): void {}
  /** Everything else that follows the display, paused or not. */
  frame(_f: Frame): void {}
  /** Things the player could use from where they stand. */
  offers(_offer: Offer): void {}

  /** Settings changed. Also runs once at the start. */
  configure(_s: Settings): void {}
  /** A new run, with no save. */
  begin(): void {}
  load(_s: SaveData): void {}
  /** Fills in its part of a blank save. */
  save(_out: SaveData): void {}
  dispose(): void {}
}

export type Phase = Exclude<keyof System, "constructor">;
