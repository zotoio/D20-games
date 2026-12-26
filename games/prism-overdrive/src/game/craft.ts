import type RAPIER from "@dimforge/rapier3d-compat";
import type { CraftDef, CraftId } from "../content/crafts.ts";

export interface Controls {
  throttle: number;
  brake: number;
  /** -1 left to 1 right. */
  steer: number;
  drift: boolean;
  /** True for the step in which it was pressed. */
  overdrive: boolean;
}
export const idle = (): Controls => ({ throttle: 0, brake: 0, steer: 0, drift: false, overdrive: false });

/** Where a craft is in the chart. `run` is metres since the start of the first lap and never wraps. */
export interface Pose {
  run: number;
  x: number;
  y: number;
  yaw: number;
  /** How much further the nose points than the craft travels, in a drift. */
  slew: number;
  roll: number;
  pitch: number;
}

export interface Paint {
  hull: number;
  trim: number;
  glow: number;
}

/** One racer. The rules write to it, and the picture reads it. */
export class Craft {
  readonly index: number;
  readonly id: CraftId;
  readonly name: string;
  readonly def: CraftDef;
  readonly paint: Paint;
  readonly player: boolean;
  readonly controls: Controls = idle();
  body!: RAPIER.RigidBody;
  collider!: RAPIER.Collider;

  readonly pose: Pose = { run: 0, x: 0, y: 0, yaw: 0, slew: 0, roll: 0, pitch: 0 };
  readonly last: Pose = { run: 0, x: 0, y: 0, yaw: 0, slew: 0, roll: 0, pitch: 0 };
  /** Metres along this lap. */
  s = 0;
  /** -1 on the grid, 0 on the first lap. */
  lap = -1;
  /** Speed ahead and sideways, seen from the craft, m/s. */
  ahead = 0;
  aside = 0;
  climb = 0;
  airborne = false;
  airTime = 0;
  /** Radians rolled since take-off. */
  rolled = 0;
  drift = { on: false, dir: 0, charge: 0, tier: 0 };
  boost = { time: 0, power: 0 };
  gauge = 0.2;
  /** Seconds of Overdrive left. */
  overdrive = 0;
  overdriveFull = 1;
  /** Seconds of warp left after a ring. */
  warp = 0;
  /** 0 to 1, how well it sits in someone's wake. */
  draft = 0;
  /** Share of top speed it may use. Rivals change it to keep the race together. */
  pace = 1;
  place = 1;
  lapStart = 0;
  laps: number[] = [];
  finished: number | null = null;
  /** Seconds until a wall can hurt again. */
  sore = 0;

  constructor(index: number, id: CraftId, def: CraftDef, name: string, paint: Paint, player: boolean) {
    this.index = index;
    this.id = id;
    this.def = def;
    this.name = name;
    this.paint = paint;
    this.player = player;
  }

  get speed(): number {
    return Math.hypot(this.ahead, this.aside);
  }

  /** Never takes away a stronger push that is still running. */
  kick(time: number, power: number): void {
    const running = this.boost.time > 0;
    this.boost.time = Math.max(this.boost.time, time);
    this.boost.power = running ? Math.max(this.boost.power, power) : power;
  }

  fill(amount: number): void {
    this.gauge = Math.min(1, this.gauge + amount);
  }
}
