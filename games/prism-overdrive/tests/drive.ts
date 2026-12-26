import { CIRCUITS } from "../src/content/circuits.ts";
import { type Loadout, UPGRADE_IDS } from "../src/content/shop.ts";
import type { Controls, Craft } from "../src/game/craft.ts";
import { Race, type RaceOptions } from "../src/game/race.ts";
import { buildWorld } from "../src/world/world.ts";

export const DT = 1 / 60;
export const world = buildWorld("canyon", CIRCUITS.canyon.seed);
export const make = (o: Partial<RaceOptions> = {}, on = world) => new Race(on, { craft: "halcyon", rivals: 0, ...o });
export const run = (r: Race, seconds: number, drive?: (c: Controls, t: number) => void) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    drive?.(r.player.controls, i * DT);
    r.tick(DT);
    Object.assign(r.player.controls, { overdrive: false, push: false, missile: false });
  }
};
/** Keeps to the drivers' line at full throttle. */
export const follow = (r: Race) => (c: Controls) => {
  const p = r.player;
  const want = r.course.sample(r.course.line, p.s + p.ahead * 0.25) * 0.8;
  const road = r.course.bendAt(p.s, p.pose.x) * p.ahead;
  Object.assign(c, { throttle: 1, brake: 0, drift: false, steer: Math.max(-1, Math.min(1, (want - p.pose.x) * 0.09 - p.pose.yaw * 3 + road * 0.5)) });
};
/** Puts a craft somewhere at a speed, with the race on. */
export const put = (r: Race, c: Craft, at: number, x: number, speed: number) => {
  r.phase = "run";
  r.time = Math.max(r.time, 0.01);
  r.sys.fates.seat(c, at, x, speed);
};
export const allOf = (level: number): Loadout => Object.fromEntries(UPGRADE_IDS.map((id) => [id, level])) as Loadout;
export const none = allOf(0);
