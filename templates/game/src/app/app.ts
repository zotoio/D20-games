import * as THREE from "three";
import { Game } from "../game/game.ts";
import { Stage } from "../render/stage.ts";
import { Hud } from "../ui/hud.ts";

const STEER: Readonly<Record<string, readonly [x: number, z: number]>> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

/** Joins the page, the renderer and the current run. */
export class App {
  game!: Game;
  readonly renderer: THREE.WebGLRenderer;
  /** Tests turn this off and call `game.frame` themselves. */
  running = true;
  private readonly hud: Hud;
  private readonly held = new Set<string>();
  private last = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement, seed: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.hud = new Hud(ui);
    this.start(seed);
    addEventListener("resize", () => this.resize());
    addEventListener("blur", () => this.steer(() => this.held.clear()));
    addEventListener("keyup", (e) => this.steer(() => this.held.delete(e.code)));
    addEventListener("keydown", (e) => {
      if (e.code === "KeyR" && !e.repeat) this.start(this.game.arena.seed + 1);
      if (!STEER[e.code]) return;
      e.preventDefault();
      this.steer(() => this.held.add(e.code));
    });
    this.renderer.setAnimationLoop((now) => {
      const dt = (now - this.last) / 1000;
      this.last = now;
      if (this.running) this.frame(dt);
    });
  }

  start(seed: number): void {
    this.game?.stage?.dispose();
    this.game = new Game(seed);
    this.game.stage = new Stage(this.renderer, this.game.arena);
    this.game.bus.on("finished", ({ score }) => this.hud.end(score));
    this.hud.end(null);
    this.steer(() => undefined);
    this.resize();
  }

  frame(dt: number): void {
    this.game.frame(dt);
    this.hud.show(this.game.sys.scoring.score, this.game.sys.scoring.left);
  }

  private steer(change: () => void): void {
    change();
    const { input } = this.game;
    input.x = input.z = 0;
    for (const code of this.held) {
      input.x += STEER[code]![0];
      input.z += STEER[code]![1];
    }
  }

  private resize(): void {
    this.game.stage?.resize(innerWidth, innerHeight);
  }
}
