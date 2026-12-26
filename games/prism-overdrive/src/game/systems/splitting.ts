import { clamp, clamp01, damp, smoothstep } from "@demos/core";
import { DIMENSIONS } from "../../content/dimensions.ts";
import { SPLIT } from "../../content/tuning.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";

/** One image of the player's craft, as metres and radians from the real one. */
export interface Echo {
  x: number;
  y: number;
  /** Along the road, negative behind. */
  z: number;
  roll: number;
  yaw: number;
}

/**
 * Now and then, deep in a rift or on a drop, the player's craft comes apart into a kaleidoscope: two mirrored wings of
 * smaller images that lean with the stick, open with the throttle, close with the brake, fire when it fires, and turn a
 * step on every beat. They bring in crystals. Nothing can hit them, and nobody but the real craft counts for the race.
 */
export class Splitting extends System {
  readonly echoes: Echo[] = Array.from({ length: SPLIT.most }, () => ({ x: 0, y: 0, z: 0, roll: 0, yaw: 0 }));
  /** How many of them are out. */
  count = 0;
  /** 0 whole, 1 fully apart. */
  spread = 0;
  private left = 0;
  private rest: number = SPLIT.rest / 2;
  private places = 0;
  private wide = 1;
  private lean = 0;
  private turn = 0;
  private flash = 0;
  private readonly rng;

  constructor(race: Race) {
    super(race);
    const { bus, player } = race;
    this.rng = race.rng.fork("split");
    bus.on("rift", () => (this.places = 0));
    // The third place of a rift is deep enough.
    bus.on("dimension", () => {
      if (++this.places >= 3) this.begin();
    });
    bus.on("drop", () => {
      if (race.course.open || this.rng.chance(SPLIT.chance)) this.begin();
    });
    bus.on("shot", ({ craft }) => {
      if (craft === player) this.flash = 1;
    });
  }

  begin(): boolean {
    const { race } = this;
    const { player, course } = race;
    if (this.left > 0 || this.spread > 0 || this.rest > 0 || race.phase !== "run" || !player.there) return false;
    const fold = DIMENSIONS[course.stretchAt(player.pose.run)?.dimension ?? this.rng.pick(Object.values(DIMENSIONS)).id].fold;
    this.count = clamp(fold - (fold % 2), 4, SPLIT.most);
    this.left = SPLIT.lasts;
    race.bus.emit("split", { on: true, count: this.count });
    return true;
  }

  tick(dt: number): void {
    const { race } = this;
    const { player, course } = race;
    const { controls } = player;
    if (this.left > 0 && ((this.left -= dt) <= 0 || !player.there || race.phase !== "run")) {
      this.left = 0;
      race.bus.emit("split", { on: false, count: 0 });
    }
    const out = this.left > 0;
    if (!out && this.spread <= 0) {
      this.rest = Math.max(0, this.rest - dt);
      this.count = 0;
      return;
    }
    this.spread = clamp01(this.spread + (out ? dt / SPLIT.open : -dt / SPLIT.close));
    if (this.spread <= 0) this.rest = SPLIT.rest;
    this.flash = Math.max(0, this.flash - dt * 7);

    const { beats, session } = race.sys.looping;
    const { duck } = session.adaptive.now;
    // A step on every beat, taken quickly and then held.
    const beat = Math.floor(beats);
    const step = beat + smoothstep(0, 0.35, beats - beat);
    this.turn = Math.sin(step * 1.05) * 0.42;
    this.wide = damp(this.wide, 1 + 0.22 * controls.throttle - 0.42 * controls.brake + (player.boost.time > 0 ? 0.12 : 0), 5, dt);
    this.lean = damp(this.lean, controls.steer, 7, dt);
    const open = smoothstep(0, 1, this.spread) * this.wide * (1 + 0.05 * Math.cos((beats - beat) * Math.PI * 2) + duck * 0.05);
    for (let i = 0; i < this.count; i++) {
      const side = i % 2 ? 1 : -1;
      const rank = (i >> 1) + 1;
      const a = this.turn + 0.24 + rank * 0.12;
      const e = this.echoes[i]!;
      const far = rank * 3.1 + 0.7;
      e.x = side * Math.cos(a) * far * open + this.lean * rank * 0.7 * this.spread;
      e.y = Math.max(-player.pose.y + 0.7, (Math.sin(a) * far * 0.62 - side * this.lean * rank * 0.5) * open);
      e.z = (-1.4 * rank + this.flash * 0.5) * open;
      e.roll = side * (this.turn * 1.5 + 0.2) * this.spread + this.lean * 0.35;
      e.yaw = -side * 0.1 * this.spread;
    }
    if (this.spread < 0.6) return;
    this.gather(course.within(player.pose.run));
  }

  /** Crystals that an image goes through are as good as driven through. */
  private gather(inside: boolean): void {
    const { player, course, sys } = this.race;
    const flies = course.lawAt(player.s).fly > 0.3;
    for (let i = 0; i < this.count; i++) {
      const e = this.echoes[i]!;
      const [run, x, y] = [player.pose.run + e.z, player.pose.x + e.x, player.pose.y + e.y];
      if (inside) {
        const s = course.stretchAt(run);
        for (let j = 0; s && j < s.count; j++) {
          const t = s.things[j]!;
          if (t.alive && t.kind === "crystal" && Math.abs(t.run - run) < 2 && Math.hypot(course.across(x, t.x, player.s), flies ? t.y - y : 0) < 1.9) sys.strewn.shatter(player, t);
        }
      } else
        sys.breaking.targets.forEach((t, k) => {
          if (t.collider && t.kind === "crystal" && Math.abs(course.gap(course.wrap(run), t.s)) < 1.5 && Math.abs(x - t.x) < 1.6 && !course.covers(t.s)) sys.breaking.hit(player, k);
        });
    }
  }
}
