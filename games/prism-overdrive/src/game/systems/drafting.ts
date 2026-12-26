import { clamp01 } from "@demos/core";
import { DRAFT, GAINS } from "../../content/tuning.ts";
import { System } from "../system.ts";

/** The hole a craft leaves in the air. Sit in it and it pulls you along. */
export class Drafting extends System {
  tick(dt: number): void {
    const { crafts, course, bus } = this.race;
    for (const c of crafts) {
      let best = 0;
      for (const o of crafts) {
        if (o === c || o.ahead < 35 || !o.there) continue;
        const d = course.gap(c.s, o.s);
        if (d < DRAFT.near || d > DRAFT.far || Math.abs(o.pose.y - c.pose.y) > 3) continue;
        const side = Math.abs(o.pose.x - c.pose.x);
        if (side < DRAFT.side) best = Math.max(best, 1 - (d - DRAFT.near) / (DRAFT.far - DRAFT.near) * 0.5);
      }
      const was = c.draft;
      c.draft = clamp01(c.draft + (best > 0 && c.ahead > 35 ? DRAFT.build * best : -2.2) * dt);
      if (c.draft > 0.3) c.fill(GAINS.draft * c.draft * dt);
      if (was < 0.5 && c.draft >= 0.5) bus.emit("draft", { craft: c, on: true });
      if (was >= 0.5 && c.draft < 0.5) bus.emit("draft", { craft: c, on: false });
    }
  }
}
