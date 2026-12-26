import { AIR, GAINS, PAD, RING } from "../../content/tuning.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";

/** Boost pads, warp rings, and what a landing is worth. */
export class Hazards extends System {
  /** Who is on which pad or in which ring, so that each pass counts once. */
  private readonly inside = new Set<string>();

  constructor(race: Race) {
    super(race);
    race.bus.on("land", ({ craft, clean, rolls }) => {
      if (!clean || craft.airTime < 0.45) return;
      craft.fill(GAINS.landing + GAINS.roll * rolls);
      craft.kick(AIR.landBoost * (1 + rolls * 0.5), AIR.landPower + rolls * 3);
    });
  }

  tick(): void {
    const { crafts, course, bus } = this.race;
    const { pads, rings } = course.features;
    for (const c of crafts) {
      // A rift takes the place of whatever lies on the circuit there.
      if (!c.there || course.covers(c.s)) continue;
      pads.forEach((p, i) => {
        const on = Math.abs(course.gap(c.s, p.s)) < PAD.halfLength && Math.abs(c.pose.x - p.x) < PAD.halfWidth + 0.7 && !c.airborne;
        if (this.enter(`p${c.index}/${i}`, on)) {
          c.kick(PAD.boost, PAD.power);
          c.fill(GAINS.pad);
          bus.emit("pad", { craft: c, index: i });
        }
      });
      rings.forEach((r, i) => {
        const on = Math.abs(course.gap(c.s, r.s)) < 2.5 && Math.hypot(c.pose.x - r.x, c.pose.y - r.y) < RING.radius;
        if (this.enter(`r${c.index}/${i}`, on)) {
          c.kick(RING.boost, RING.power);
          c.warp = RING.warp;
          c.fill(GAINS.ring);
          bus.emit("ring", { craft: c, index: i });
        }
      });
    }
  }

  private enter(key: string, on: boolean): boolean {
    if (!on) {
      this.inside.delete(key);
      return false;
    }
    if (this.inside.has(key)) return false;
    this.inside.add(key);
    return true;
  }
}
