import { FixedLoop } from "@demos/core";
import { DEFAULTS, type Settings } from "../content/settings.ts";
import { Game } from "../game/game.ts";
import { newState } from "../game/state.ts";
import { View } from "../view/index.ts";
import { Stage } from "../view/stage.ts";
import { Input } from "./input.ts";

export class App {
  readonly stage: Stage;
  readonly input: Input;
  game: Game | null = null;
  view: View | null = null;
  settings: Settings = DEFAULTS;
  manual = false;
  private last = 0;
  private readonly loop = new FixedLoop();

  constructor(canvas: HTMLCanvasElement) {
    this.stage = new Stage(canvas, this.settings);
    this.input = new Input(canvas);
    const size = () => this.stage.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
    window.addEventListener("resize", size);
    size();
    this.game = new Game(newState(Number(new URLSearchParams(location.search).get("seed") ?? 7)), this.settings);
    this.view = new View(this.game, this.stage);
    this.input.attach(this.game.controls);
    canvas.addEventListener("click", () => this.input.engage());
    requestAnimationFrame((t) => this.tick(t));
  }

  private tick(t: number): void {
    requestAnimationFrame((n) => this.tick(n));
    const dt = Math.min(0.1, Math.max(0.001, (t - this.last) / 1000));
    this.last = t;
    if (!this.manual) this.frame(dt);
  }

  frame(dt: number): void {
    const { game, view } = this;
    if (!game || !view) return;
    this.input.update(dt);
    const alpha = this.loop.advance(dt, (s) => {
      view.rig.keep();
      game.update(s);
    });
    view.frame(dt, alpha, 0);
  }
}
