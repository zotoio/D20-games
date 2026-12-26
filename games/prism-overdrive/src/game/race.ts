import { Emitter, SeededRng } from "@demos/core";
import { CRAFTS, type CraftId } from "../content/crafts.ts";
import { RIVALS } from "../content/rivals.ts";
import { LOAN, type Loadout, type Perk, perksOf } from "../content/shop.ts";
import type { StageDef } from "../content/tour.ts";
import { HOVER, RACE } from "../content/tuning.ts";
import { Course } from "../world/course.ts";
import type { World } from "../world/world.ts";
import { Chart } from "./chart.ts";
import { Craft } from "./craft.ts";
import type { RaceEvents } from "./events.ts";
import type { Lap } from "./ghost.ts";
import type { System } from "./system.ts";
import { createSystems, type Systems } from "./systems/index.ts";

export interface RaceOptions {
  craft: CraftId;
  /** How many of the six rivals line up. */
  rivals: number;
  laps?: number;
  ghost?: Lap | null;
  /** The computer drives the player's craft too. For the title screen and for bots. */
  autopilot?: boolean;
  /** What the player has bought. */
  loadout?: Loadout;
  /** The stages that are left of a phase. Winning one goes straight on to the next, in the same race. */
  stages?: readonly StageDef[];
}

/** A race that is not part of a tour. */
const ALONE: StageDef = { name: "", laps: RACE.laps, goal: 99, edge: 0, wrath: 0.6 };

/** One race. It needs no picture or sound, which is how the tests and bots run it. `loadPhysics` must have finished first. */
export class Race {
  readonly world: World;
  /** The road as it is now: the circuit's, with a rift over part of it at times. */
  readonly course: Course;
  /** What the player has bought, added up. */
  readonly perks: Readonly<Record<Perk, number>>;
  readonly stages: readonly StageDef[];
  /** Which of the stages this is. */
  index = 0;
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
  private readonly order: readonly System[];

  constructor(world: World, options: RaceOptions) {
    this.world = world;
    this.course = new Course(world.track);
    this.stages = options.stages?.length ? options.stages : [{ ...ALONE, laps: options.laps ?? RACE.laps }];
    this.perks = perksOf(options.loadout ?? LOAN);
    this.autopilot = options.autopilot ?? false;
    this.ghost = options.ghost ?? null;
    this.rng = new SeededRng(world.seed).fork(`race/${options.craft}`);
    this.chart = new Chart(world.track);
    const def = CRAFTS[options.craft];
    this.player = new Craft(0, options.craft, def, "You", def.paint, true);
    this.crafts = [this.player, ...RIVALS.slice(0, options.rivals).map((r, i) => new Craft(i + 1, r.craft, CRAFTS[r.craft], r.name, r.paint, false))];
    const { gain } = this.player;
    gain.top += this.perks.top;
    gain.grip += this.perks.grip;
    gain.overdrive += this.perks.overdrive;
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

  get stage(): StageDef {
    return this.stages[this.index]!;
  }
  get laps(): number {
    return this.stage.laps;
  }
  /** Metres driven at the flag. */
  get flag(): number {
    return this.laps * this.world.track.length;
  }

  /** Goes on to the next stage at full speed. Nobody moves: the line just counts as the start again. */
  advance(place: number): void {
    const by = this.flag;
    this.index++;
    this.time = 0;
    this.phase = "run";
    for (const c of this.crafts) {
      c.lap -= Math.round(by / this.world.track.length);
      c.pose.run -= by;
      c.last.run -= by;
      c.lapStart = 0;
      c.laps = [];
      c.finished = null;
    }
    this.course.shift(by);
    for (const s of this.order) s.shift(by);
    this.bus.emit("stage", { index: this.index, stage: this.stage, place });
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
