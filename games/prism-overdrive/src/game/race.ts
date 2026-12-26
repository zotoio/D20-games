import { Emitter, SeededRng } from "@demos/core";
import { CRAFTS, type CraftId } from "../content/crafts.ts";
import { RIVALS } from "../content/rivals.ts";
import { HOVER, RACE } from "../content/tuning.ts";
import type { World } from "../world/world.ts";
import { Chart } from "./chart.ts";
import { Craft } from "./craft.ts";
import type { RaceEvents } from "./events.ts";
import type { Lap } from "./ghost.ts";
import { createSystems, type Systems } from "./systems/index.ts";

export interface RaceOptions {
  craft: CraftId;
  /** How many of the six rivals line up. */
  rivals: number;
  laps?: number;
  ghost?: Lap | null;
  /** The computer drives the player's craft too. For the title screen and for bots. */
  autopilot?: boolean;
}

/** One race. It needs no picture or sound, which is how the tests and bots run it. `loadPhysics` must have finished first. */
export class Race {
  readonly world: World;
  readonly laps: number;
  readonly bus = new Emitter<RaceEvents>();
  readonly rng: SeededRng;
  readonly chart: Chart;
  readonly crafts: readonly Craft[];
  readonly player: Craft;
  readonly ghost: Lap | null;
  readonly sys: Systems;
  autopilot: boolean;
  /** `grid` until the lights go out, then `run`, then `over` once the player is home. */
  phase: "grid" | "run" | "over" = "grid";
  /** Seconds since the start. Negative on the grid. */
  time: number = -RACE.countdown;
  private readonly order: readonly { tick(dt: number): void }[];

  constructor(world: World, options: RaceOptions) {
    this.world = world;
    this.laps = options.laps ?? RACE.laps;
    this.autopilot = options.autopilot ?? false;
    this.ghost = options.ghost ?? null;
    this.rng = new SeededRng(world.seed).fork(`race/${options.craft}`);
    this.chart = new Chart(world.track);
    const def = CRAFTS[options.craft];
    this.player = new Craft(0, options.craft, def, "You", def.paint, true);
    this.crafts = [this.player, ...RIVALS.slice(0, options.rivals).map((r, i) => new Craft(i + 1, r.craft, CRAFTS[r.craft], r.name, r.paint, false))];
    // The player starts at the back, so there is always someone to catch.
    this.crafts.forEach((c, i) => {
      const slot = i === 0 ? this.crafts.length - 1 : i - 1;
      const s = world.track.length - 14 - slot * RACE.gridGap;
      const x = this.crafts.length === 1 ? 0 : slot % 2 ? RACE.gridLane : -RACE.gridLane;
      this.chart.addCraft(c, s, x);
      c.s = s;
      c.place = slot + 1;
      Object.assign(c.pose, { run: s - world.track.length, x, y: HOVER.height });
      Object.assign(c.last, c.pose);
    });
    this.sys = createSystems(this);
    this.order = Object.values(this.sys);
  }

  tick(dt: number): void {
    const before = this.time;
    this.time += dt;
    if (this.phase === "grid") {
      const [a, b] = [Math.ceil(-before), Math.ceil(-this.time)];
      if (this.time >= 0) {
        this.phase = "run";
        for (const c of this.crafts) c.lapStart = 0;
        this.bus.emit("go", {});
      } else if (b < a && b <= 3) this.bus.emit("count", { left: b });
    }
    for (const c of this.crafts) Object.assign(c.last, c.pose);
    for (const s of this.order) s.tick(dt);
  }

  dispose(): void {
    this.bus.clear();
    this.chart.dispose();
  }
}
