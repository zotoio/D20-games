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
  /** Held to keep firing. */
  fire: boolean;
  /** Powers of the mind, true for the step in which they were pressed. */
  push: boolean;
  missile: boolean;
}
export const idle = (): Controls => ({ throttle: 0, brake: 0, steer: 0, drift: false, overdrive: false, fire: false, push: false, missile: false });

/** What has become of a craft that is not driving. `hurled` still flies, and the others are nowhere to be seen. */
export interface Fate {
  kind: "hurled" | "wrecked" | "swallowed";
  /** Seconds until the next thing happens. */
  left: number;
  /** Which way it was thrown. */
  dir: number;
}

/** What drives someone who came back angry. */
export interface Wrath {
  /** Seconds until they give up. */
  left: number;
  /** Hits it still takes to calm them. */
  hits: number;
  volleys: number;
  mood: "brood" | "warn";
  wait: number;
}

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
  fate: Fate | null = null;
  wrath: Wrath | null = null;
  /** Times it was hurled or swallowed. Each makes it come back a little stronger. */
  wronged = 0;
  /** Seconds in which it is left alone. */
  grace = 0;
  /** What was bought for it, as shares of its own figures. */
  readonly gain = { top: 1, grip: 1, overdrive: 1 };
  /** Metres its `x` has jumped by going all the way round a tube. Lets a picture follow without a jump. */
  wound = 0;
  /** What its collider meets: everything, only other craft, or nothing. */
  meets: "all" | "craft" | "none" = "all";

  constructor(index: number, id: CraftId, def: CraftDef, name: string, paint: Paint, player: boolean) {
    this.index = index;
    this.id = id;
    this.def = def;
    this.name = name;
    this.paint = paint;
    this.player = player;
  }

  /** On the road and in the race, as far as others are concerned. */
  get there(): boolean {
    return this.fate === null;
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
