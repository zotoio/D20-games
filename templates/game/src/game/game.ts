import { Emitter, FixedLoop } from "@demos/core";
import type { Stage } from "../render/stage.ts";
import { buildArena, type Arena } from "../world/arena.ts";
import type { GameEvents } from "./events.ts";
import type { System } from "./system.ts";
import { createSystems, type Systems } from "./systems/index.ts";

/** One run. It works without a stage, which is how the tests play it. */
export class Game {
  readonly bus = new Emitter<GameEvents>();
  readonly arena: Arena;
  readonly player = { x: 0, z: 0 };
  /** Where the player is steering, -1 to 1 on each axis. */
  readonly input = { x: 0, z: 0 };
  readonly sys: Systems;
  stage: Stage | null = null;
  over = false;
  private readonly systems: readonly System[];
  private readonly loop = new FixedLoop();

  constructor(seed: number) {
    this.arena = buildArena(seed);
    this.sys = createSystems(this);
    this.systems = Object.values(this.sys);
  }

  frame(dt: number): void {
    const alpha = this.loop.advance(dt, (step) => {
      if (!this.over) for (const s of this.systems) s.tick(step);
    });
    for (const s of this.systems) s.animate(dt, alpha);
    this.stage?.render();
  }

  finish(score: number): void {
    this.over = true;
    this.bus.emit("finished", { score });
  }
}
