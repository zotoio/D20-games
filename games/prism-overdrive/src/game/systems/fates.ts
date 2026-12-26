import { damp } from "@demos/core";
import { FATE, HOVER, MIND } from "../../content/tuning.ts";
import type { Craft } from "../craft.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";

/** Metres beside the road at which the ground is looked at, to see which side is steeper. */
const BESIDE = 26;

/** What becomes of a craft that was hurled off the road or swallowed by a portal, and how it comes back. */
export class Fates extends System {
  private chased: Craft | null = null;
  private readonly rng;

  constructor(race: Race) {
    super(race);
    this.rng = race.rng.fork("fates");
  }

  /** The side on which the land stands higher against the road. */
  steeper(c: Craft): number {
    const { course, world } = this.race;
    if (world.ground.empty || course.covers(c.s)) return c.pose.x >= 0 ? 1 : -1;
    const height = (side: number) => {
      const { p } = course.place(c.s, side * BESIDE);
      return world.ground.height(p[0], p[2]) - p[1];
    };
    return height(1) >= height(-1) ? 1 : -1;
  }

  /** Throws a craft off the road, to the right for 1 and to the left for -1. */
  hurl(c: Craft, dir: number): void {
    if (!c.there) return;
    this.lose(c, { kind: "hurled", left: FATE.tumble, dir });
    const v = c.body.linvel();
    c.body.setLinvel({ x: dir * MIND.push.throw, y: MIND.push.lift, z: v.z * 0.8 }, true);
    this.race.bus.emit("hurled", { craft: c, cliff: false });
  }

  swallow(c: Craft): void {
    if (!c.there) return;
    this.lose(c, { kind: "swallowed", left: FATE.away, dir: 0 });
    this.park(c);
  }

  /** The player is going after someone, who will be waiting on the other side. */
  chase(c: Craft): void {
    this.chased = c;
    if (c.there) this.swallow(c);
    if (c.fate) c.fate.left = Math.min(c.fate.left, 1.2);
  }

  tick(dt: number): void {
    for (const c of this.race.crafts) {
      c.grace = Math.max(0, c.grace - dt);
      const { fate } = c;
      if (!fate) continue;
      fate.left -= dt;
      if (fate.kind === "hurled") this.tumble(c, dt);
      else {
        this.park(c);
        if (fate.left <= 0) this.bring(c);
      }
    }
  }

  private lose(c: Craft, fate: NonNullable<Craft["fate"]>): void {
    c.fate = fate;
    c.wrath = null;
    c.wronged++;
    c.overdrive = c.boost.time = 0;
    c.airborne = false;
    Object.assign(c.drift, { on: false, dir: 0, charge: 0, tier: 0 });
  }

  private tumble(c: Craft, dt: number): void {
    const { course, world, bus } = this.race;
    const fate = c.fate!;
    c.pose.roll += fate.dir * 9 * dt;
    c.pose.pitch += 3 * dt;
    c.pose.yaw = damp(c.pose.yaw, fate.dir * 0.9, 2, dt);
    // Into the land, if there is any in the way. Otherwise it is simply gone over the edge.
    const { p } = course.place(c.s, c.pose.x, c.pose.y);
    const cliff = !world.ground.empty && !course.covers(c.s) && Math.abs(c.pose.x) > course.half && world.ground.height(p[0], p[2]) > p[1] - 1;
    if (!cliff && fate.left > 0) return;
    bus.emit("crash", { craft: c, cliff });
    Object.assign(fate, { kind: "wrecked", left: FATE.wreck });
    this.park(c);
  }

  /** Out of everyone's way, with its place on the road kept. */
  private park(c: Craft): void {
    const at = c.body.translation();
    c.body.setTranslation({ x: at.x, y: HOVER.height, z: at.z }, true);
    c.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    c.ahead = c.aside = c.climb = 0;
  }

  private bring(c: Craft): void {
    const { race } = this;
    const { player, crafts, course, bus } = race;
    let { run } = c.pose;
    if (this.chased === c && player.there) run = Math.max(run, player.pose.run + FATE.back);
    this.chased = this.chased === c ? null : this.chased;
    run = Math.min(run, race.flag - 30);
    // Not on top of anyone.
    for (let n = 0; n < 8 && crafts.some((o) => o !== c && o.there && Math.abs(o.pose.run - run) < 9); n++) run -= 10;
    c.fate = null;
    this.seat(c, run, course.covers(course.wrap(run)) ? course.sample(course.line, course.wrap(run)) : 0, Math.max(55, player.ahead * 0.85));
    const angry = !c.player && (c.wronged > 1 || this.rng.chance(race.stage.wrath));
    if (angry) race.sys.wrathing.enrage(c);
    else c.grace = FATE.grace;
    bus.emit("returned", { craft: c, angry });
  }

  /** Puts a craft on the road at a speed. */
  seat(c: Craft, run: number, x: number, speed: number): void {
    const { course } = this.race;
    const s = course.wrap(run);
    c.body.setTranslation({ x, y: HOVER.height, z: -s }, true);
    c.body.setLinvel({ x: 0, y: 0, z: -speed }, true);
    c.s = s;
    c.lap = Math.floor(run / course.length);
    c.ahead = speed;
    c.aside = c.climb = 0;
    Object.assign(c.pose, { run, x, y: HOVER.height, yaw: 0, slew: 0, roll: 0, pitch: 0 });
    Object.assign(c.last, c.pose);
  }
}
