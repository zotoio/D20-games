import { GAINS, OVERDRIVE, PAD, RIFT } from "../../content/tuning.ts";
import type { Thing } from "../../world/course.ts";
import type { Craft } from "../craft.ts";
import { System } from "../system.ts";

/** What lies on the road of a rift: gates, pads, crystals and pillars. None of it can stop anyone. */
export class Strewn extends System {
  tick(): void {
    const { course, crafts } = this.race;
    if (!course.open) return;
    for (const c of crafts) {
      if (!c.there || !course.within(c.pose.run)) continue;
      for (const s of course.stretches) {
        if (c.pose.run < s.a - 12 || c.pose.run > s.b + 12) continue;
        for (let i = 0; i < s.count; i++) {
          const t = s.things[i]!;
          if (t.alive && c.last.run < t.run && c.pose.run >= t.run) this.pass(c, t);
        }
      }
    }
  }

  private pass(c: Craft, t: Thing): void {
    const { race } = this;
    const { bus, course } = race;
    const across = Math.abs(course.across(t.x, c.pose.x, c.s));
    const up = course.lawAt(c.s).fly > 0.3 ? Math.abs(t.y - c.pose.y) : 0;
    if (t.kind === "pillar") {
      if (across > t.size + 1.1) return;
      this.shatter(c, t);
      const v = c.body.linvel();
      c.body.setLinvel({ x: v.x, y: v.y, z: v.z * (c.overdrive > 0 ? (1 + RIFT.pillar) / 2 : RIFT.pillar) }, true);
    } else if (t.kind === "crystal") {
      if (Math.hypot(across, up) < t.size + 1.5) this.shatter(c, t);
    } else if (t.kind === "gate") {
      if (Math.hypot(across, up) > t.size + 0.6) return;
      c.kick(0.5, 10);
      if (c !== race.player) return;
      t.alive = false;
      race.sys.rifting.prolong(OVERDRIVE.gate);
      bus.emit("gate", { craft: c });
    } else if (across < PAD.halfWidth + 0.7 && up < 3) {
      c.kick(PAD.boost, PAD.power);
      c.fill(GAINS.pad);
      bus.emit("pad", { craft: c, index: -1 });
    }
  }

  /** Breaks something, by whatever means, to the credit of `c`. */
  shatter(c: Craft, t: Thing): void {
    if (!t.alive || t.kind === "gate" || t.kind === "pad") return;
    const { race } = this;
    const s = race.course.wrap(t.run);
    const y = t.kind === "crystal" ? t.y + 0.2 : 2.4;
    t.alive = false;
    race.sys.breaking.burst(c, { kind: t.kind, s, x: t.x, size: t.size }, y);
    if (t.kind === "crystal") c.fill(GAINS.crystal);
    if (c.player) race.sys.breaking.score++;
    race.bus.emit("shatter", { craft: c, index: -1, kind: t.kind, s, x: t.x, y });
  }
}

