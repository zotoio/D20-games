import { GUN, WRATH } from "../../content/tuning.ts";
import type { Thing } from "../../world/course.ts";
import type { Craft } from "../craft.ts";
import type { Dart } from "./wrathing.ts";
import { System } from "../system.ts";

export interface Bolt {
  live: boolean;
  run: number;
  /** Where it was a step ago, so that nothing is jumped over. */
  was: number;
  x: number;
  y: number;
  /** 1 ahead, -1 behind. */
  way: 1 | -1;
  left: number;
  /** What it is meant for. It bends that way a little. */
  aim: Aim | null;
}
type Aim = { dart: Dart } | { craft: Craft } | { thing: Thing };

/** How far a shot looks for someone angry, and how fast it bends towards what it is meant for, m/s. */
const FOE = 130;
const BEND = 70;

/**
 * The gun: the kinetic half of the arms. Everyone has it from the first race. It shoots down what angry rivals throw, calms
 * them, and clears the road. It finds its own mark, darts first, so that defending is a matter of firing in time.
 */
export class Gunning extends System {
  readonly bolts: Bolt[] = Array.from({ length: GUN.most }, () => ({ live: false, run: 0, was: 0, x: 0, y: 0, way: 1 as const, left: 0, aim: null }));
  private wait = 0;
  private next = 0;
  private turn = 0;

  /** The thing that most needs shooting now: a dart on its way, or else someone angry in reach. */
  threat(): Aim | null {
    const { player, crafts, sys } = this.race;
    let best: Aim | null = null;
    let near: number = GUN.see;
    for (const d of sys.wrathing.darts) {
      const far = Math.abs(d.run - player.pose.run);
      if (d.live && far < near) [best, near] = [{ dart: d }, far];
    }
    if (best) return best;
    near = FOE;
    for (const c of crafts) {
      const far = Math.abs(c.pose.run - player.pose.run);
      if (c.wrath && c.there && far < near) [best, near] = [{ craft: c }, far];
    }
    return best;
  }

  override shift(by: number): void {
    for (const b of this.bolts) {
      b.run -= by;
      b.was -= by;
    }
  }

  tick(dt: number): void {
    const { race } = this;
    const { player } = race;
    this.wait -= dt;
    if (player.controls.fire && this.wait <= 0 && player.there && race.phase === "run") this.fire();
    for (const b of this.bolts) if (b.live) this.fly(b, dt);
  }

  private fire(): void {
    const { player, perks, sys, bus } = this.race;
    this.wait = GUN.every / (1 + perks.rate);
    const aim = this.threat() ?? this.ahead();
    this.launch(player.pose.x, player.pose.y, player.pose.run, aim);
    // The images fire too, one pair after another.
    const { echoes, count, spread } = sys.splitting;
    if (spread > 0.6)
      for (const e of [echoes[this.turn % count]!, echoes[(this.turn + 1) % count]!]) this.launch(player.pose.x + e.x, player.pose.y + e.y, player.pose.run + e.z, aim);
    this.turn += 2;
    bus.emit("shot", { craft: player });
  }

  private launch(x: number, y: number, run: number, aim: Aim | null): void {
    const b = this.bolts[this.next++ % this.bolts.length]!;
    const way = aim && at(aim).run < run ? -1 : 1;
    Object.assign(b, { live: true, run: run + way * 3, was: run, x, y, way, left: GUN.life, aim });
  }

  /** Something breakable close to the line of fire. */
  private ahead(): Aim | null {
    const { course, player } = this.race;
    if (!course.within(player.pose.run)) return null;
    let best: Aim | null = null;
    let near: number = GUN.see;
    for (const s of course.stretches)
      for (let i = 0; i < s.count; i++) {
        const t = s.things[i]!;
        const far = t.run - player.pose.run;
        if (t.alive && (t.kind === "pillar" || t.kind === "crystal") && far > 8 && far < near && Math.abs(course.across(player.pose.x, t.x, player.s)) < 3.5) [best, near] = [{ thing: t }, far];
      }
    return best;
  }

  private fly(b: Bolt, dt: number): void {
    const { race } = this;
    const { course, crafts, player, bus, sys } = race;
    if ((b.left -= dt) <= 0) {
      b.live = false;
      return;
    }
    b.was = b.run;
    b.run += (Math.max(0, player.ahead) + b.way * GUN.speed) * dt;
    const s = course.wrap(b.run);
    if (b.aim) {
      const to = at(b.aim);
      const most = BEND * dt;
      b.x += Math.max(-most, Math.min(most, course.across(b.x, to.x, s)));
      b.y += Math.max(-most, Math.min(most, to.y - b.y));
    }
    const [low, high] = [Math.min(b.was, b.run) - 1.5, Math.max(b.was, b.run) + 1.5];
    const meets = (run: number, x: number, wide: number = GUN.reach) => run >= low && run <= high && Math.abs(course.across(b.x, x, s)) < wide;

    for (const d of sys.wrathing.darts)
      if (d.live && meets(d.run, d.x)) {
        d.live = b.live = false;
        bus.emit("parry", {});
        return;
      }
    for (const c of crafts) {
      if (c === player || !c.there || !meets(c.pose.run, c.pose.x)) continue;
      b.live = false;
      bus.emit("hit", { craft: c });
      if (c.wrath) sys.wrathing.strike(c, "shot");
      else {
        const v = c.body.linvel();
        c.body.setLinvel({ ...v, z: v.z * GUN.sting }, true);
      }
      return;
    }
    if (course.within(b.run)) {
      const st = course.stretchAt(b.run);
      for (let i = 0; st && i < st.count; i++) {
        const t = st.things[i]!;
        if (!t.alive || (t.kind !== "pillar" && t.kind !== "crystal") || !meets(t.run, t.x, t.size + 0.7)) continue;
        b.live = false;
        sys.strewn.shatter(player, t);
        return;
      }
      return;
    }
    const { targets } = sys.breaking;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]!;
      if (!t.collider || course.covers(t.s) || !meets(b.run + course.gap(s, t.s), t.x, t.size + 0.7)) continue;
      b.live = false;
      sys.breaking.hit(player, i);
      return;
    }
  }
}

const at = (a: Aim): { run: number; x: number; y: number } => ("dart" in a ? a.dart : "craft" in a ? a.craft.pose : a.thing);
/** Hits it takes to calm someone who has been wronged `times`. */
export const hitsFor = (times: number): number => WRATH.hits + Math.max(0, Math.min(WRATH.most, times) - 1);
