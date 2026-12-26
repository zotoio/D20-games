import { clamp } from "@demos/core";
import { HOVER, WALL } from "../../content/tuning.ts";
import type { Craft } from "../craft.ts";
import { System } from "../system.ts";

/** How far inside the edge of a rift the middle of a craft is held, m, and how fast one is brought in from outside, m/s. */
const EDGE = 1.5;
const BRING = 45;

/** Steps the physics, and reads back where everything went and what it hit. */
export class Motion extends System {
  tick(dt: number): void {
    const { race } = this;
    const { chart, crafts, bus, course } = race;
    for (const c of crafts) chart.meet(c, c.there ? (course.covers(c.s) ? "craft" : "all") : "none");
    const before = crafts.map((c) => c.body.linvel());
    const walls = new Set<Craft>();
    chart.step(dt, (craft, what) => {
      if (what.kind === "wall") walls.add(craft);
      else if (what.kind === "crystal") race.sys.breaking.hit(craft, what.index);
      else {
        const [a, b] = [before[craft.index]!, before[what.other.index]!];
        const hard = Math.hypot(a.x - b.x, a.z - b.z);
        if (hard > 1.5) bus.emit("bump", { a: craft, b: what.other, hard });
      }
    });

    for (const c of crafts) {
      const p = c.body.translation();
      const v = c.body.linvel();
      const was = before[c.index]!;
      let s = -p.z;
      if (!Number.isFinite(p.x + p.y + s + v.x + v.y + v.z) || (c.there && (Math.abs(p.x) > 60 || p.y > 40 || p.y < -6))) {
        this.recover(c);
        continue;
      }
      const moved = s - c.s;
      if (s >= course.length) {
        s -= course.length;
        c.lap++;
        c.body.setTranslation({ x: p.x, y: p.y, z: -s }, true);
      } else if (s < 0) {
        s += course.length;
        c.lap--;
        c.body.setTranslation({ x: p.x, y: p.y, z: -s }, true);
      }
      c.s = s;
      c.pose.run += moved;
      c.pose.x = p.x;
      c.pose.y = p.y;
      if (!c.there) continue;
      if (course.covers(s)) {
        this.keep(c, dt);
        continue;
      }

      const push = v.x - was.x;
      const pressed = Math.abs(push) > 0.6 && Math.abs(push + was.x) < Math.abs(was.x) * 0.6 && this.byWall(c);
      if (walls.has(c) || pressed) {
        const side = Math.sign(was.x) || 1;
        const hard = Math.abs(push);
        // Turn along the wall, so that holding the stick into it still drives forwards.
        c.pose.yaw *= clamp(1 - hard * 0.06, 0.25, 0.9);
        if (hard > WALL.hit && c.sore <= 0) {
          c.sore = 0.5;
          c.body.setLinvel({ x: v.x, y: v.y, z: v.z * (1 - WALL.loss) }, true);
          Object.assign(c.drift, { on: false, dir: 0, charge: 0, tier: 0 });
          bus.emit("wall", { craft: c, side, hard });
        } else if (hard > 0.8) {
          c.body.setLinvel({ x: v.x, y: v.y, z: v.z * (1 - WALL.scrape * dt) }, true);
          if (c.sore <= 0) {
            c.sore = 0.16;
            bus.emit("wall", { craft: c, side, hard: Math.min(hard, WALL.hit * 0.9) });
          }
        }
      }
    }
  }

  /** The edge of a rift. It has no walls: it turns a craft back softly, or in a closed tube lets it go all the way round. */
  private keep(c: Craft, dt: number): void {
    const { course, bus } = this.race;
    const [, wide] = course.edges(c.s);
    const { x } = c.pose;
    const p = c.body.translation();
    const v = c.body.linvel();
    if (course.lawAt(c.s).curl >= 1) {
      if (Math.abs(x) <= wide) return;
      const round = -Math.sign(x) * wide * 2;
      c.pose.x += round;
      c.last.x += round;
      c.wound += round;
      c.body.setTranslation({ x: x + round, y: p.y, z: p.z }, true);
      return;
    }
    const most = wide - EDGE;
    if (Math.abs(x) <= most) return;
    const side = Math.sign(x);
    // Someone who was in the other lane when the road changed is brought in, and not all at once.
    c.pose.x = side * Math.max(most, Math.abs(x) - BRING * dt);
    c.body.setTranslation({ x: c.pose.x, y: p.y, z: p.z }, true);
    const hard = v.x * side;
    if (hard <= 0) return;
    c.pose.yaw *= clamp(1 - hard * 0.03, 0.6, 0.95);
    c.body.setLinvel({ x: 0, y: v.y, z: v.z * (1 - WALL.scrape * dt) }, true);
    if (hard > 3 && c.sore <= 0) {
      c.sore = 0.4;
      bus.emit("wall", { craft: c, side, hard: Math.min(hard, WALL.hit * 0.9) });
    }
  }

  /** Puts a craft back on the road, pointing along it, slowly. */
  recover(c: Craft): void {
    const { course: track } = this.race;
    const s = Number.isFinite(c.s) ? c.s : 0;
    const x = track.parted(s) && Math.abs(c.pose.x) > track.half ? track.branchX : 0;
    c.body.setTranslation({ x, y: HOVER.height + 1.2, z: -s }, true);
    c.body.setLinvel({ x: 0, y: 0, z: -22 }, true);
    Object.assign(c.pose, { x, y: HOVER.height + 1.2, yaw: 0, slew: 0, roll: 0, pitch: 0 });
    Object.assign(c.last, c.pose);
    Object.assign(c.drift, { on: false, dir: 0, charge: 0, tier: 0 });
    c.airborne = false;
    c.climb = c.aside = 0;
  }

  private byWall(c: Craft): boolean {
    const { course: track } = this.race;
    const [l, r] = track.edges(c.s);
    const x = c.pose.x;
    const inner = track.parted(c.s) ? Math.abs(Math.abs(x - Math.sign(track.branchX) * (track.half + 1.5)) - 1.5) < 2.6 : false;
    return x - l < 2.4 || r - x < 2.4 || inner;
  }
}
