import { clamp } from "@demos/core";
import { DART, FATE, WRATH } from "../../content/tuning.ts";
import type { Craft } from "../craft.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";
import { hitsFor } from "./gunning.ts";

/** Something an angry rival has thrown at the player. */
export interface Dart {
  live: boolean;
  from: Craft;
  run: number;
  x: number;
  y: number;
  left: number;
  /** 1 when it comes from behind, -1 when it comes from ahead. */
  way: 1 | -1;
}

/** Metres the darts of one volley are apart. */
const FAN = 3.2;

/**
 * Those who came back stronger. One at a time they warn, then throw darts. The mind has no hold on them: darts are shot
 * down or steered round, and the rival is shot, or rammed with a boost, until calm. Nothing they do can push the player off
 * the road, and after a hit there is a moment in which nothing else can.
 */
export class Wrathing extends System {
  readonly darts: Dart[];

  constructor(race: Race) {
    super(race);
    this.darts = Array.from({ length: DART.most }, () => ({ live: false, from: race.player, run: 0, x: 0, y: 0, left: 0, way: 1 as const }));
    race.bus.on("bump", ({ a, b, hard }) => {
      const other = a === race.player ? b : b === race.player ? a : null;
      if (other?.wrath && hard > WRATH.ram && (race.player.boost.time > 0 || race.player.overdrive > 0)) this.strike(other, "ram");
    });
  }

  /** Whoever is warning now, for the picture and the sound. */
  get warning(): Craft | null {
    return this.race.crafts.find((c) => c.wrath?.mood === "warn") ?? null;
  }

  enrage(c: Craft): void {
    c.wrath = { left: WRATH.lasts, hits: hitsFor(c.wronged), volleys: WRATH.volleys, mood: "brood", wait: WRATH.brood };
  }

  /** A blow that counts. A ram is worth all the hits at once. */
  strike(c: Craft, how: "shot" | "ram"): void {
    if (!c.wrath) return;
    c.wrath.hits -= how === "ram" ? c.wrath.hits : 1;
    if (c.wrath.hits > 0) return;
    c.wrath = null;
    c.grace = FATE.grace;
    const v = c.body.linvel();
    c.body.setLinvel({ ...v, z: v.z * 0.72 }, true);
    for (const d of this.darts) if (d.from === c) d.live = false;
    this.race.bus.emit("calm", { craft: c, how });
  }

  override shift(by: number): void {
    for (const d of this.darts) d.run -= by;
  }

  tick(dt: number): void {
    for (const c of this.race.crafts) if (c.wrath && c.there) this.rage(c, dt);
    for (const d of this.darts) if (d.live) this.fly(d, dt);
  }

  private rage(c: Craft, dt: number): void {
    const { player, bus, phase, crafts } = this.race;
    const w = c.wrath!;
    if ((w.left -= dt) <= 0 || phase !== "run") {
      c.wrath = null;
      return;
    }
    if ((w.wait -= dt) > 0) return;
    const gap = c.pose.run - player.pose.run;
    if (w.mood === "brood") {
      const busy = this.darts.some((d) => d.live) || crafts.some((o) => o !== c && o.wrath?.mood === "warn");
      if (busy || !player.there || player.grace > 0 || w.volleys <= 0 || Math.abs(gap) > WRATH.range || Math.abs(gap) < 12) return;
      Object.assign(w, { mood: "warn", wait: WRATH.warn });
      bus.emit("warn", { craft: c, behind: gap < 0 });
      return;
    }
    w.mood = "brood";
    w.wait = WRATH.brood;
    w.volleys--;
    const count = Math.min(3, c.wronged + (w.volleys === 0 ? 1 : 0));
    let n = 0;
    for (const d of this.darts) {
      if (n >= count) break;
      if (d.live) continue;
      Object.assign(d, { live: true, from: c, run: c.pose.run, x: c.pose.x + (n - (count - 1) / 2) * FAN, y: c.pose.y, left: DART.life, way: gap < 0 ? 1 : -1 });
      n++;
    }
    bus.emit("dart", { craft: c, count: n });
  }

  private fly(d: Dart, dt: number): void {
    const { player, course, bus, perks } = this.race;
    const was = d.run - player.last.run;
    d.run += -player.body.linvel().z * dt + d.way * DART.closing * dt;
    const now = d.run - player.pose.run;
    const off = course.across(d.x, player.pose.x, player.s);
    d.x += clamp(off, -DART.homing * dt, DART.homing * dt);
    d.y += (player.pose.y - d.y) * Math.min(1, 4 * dt);
    if ((d.left -= dt) <= 0 || !player.there || now * d.way > 6) {
      d.live = false;
      return;
    }
    if (Math.sign(was) === Math.sign(now) && Math.abs(now) > 1.5) return;
    if (Math.abs(off) > DART.radius) return;
    d.live = false;
    if (player.grace > 0) return;
    const soft = 1 - perks.plating;
    const v = player.body.linvel();
    player.body.setLinvel({ ...v, z: v.z * (1 - DART.slow * soft) }, true);
    player.gauge = Math.max(0, player.gauge - DART.gauge * soft);
    player.grace = DART.grace;
    bus.emit("hurt", { craft: d.from });
  }
}
