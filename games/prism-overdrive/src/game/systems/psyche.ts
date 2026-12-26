import { clamp01, smoothstep } from "@demos/core";
import { PORTAL_IDS, PORTALS, type LawId, type PortalId } from "../../content/dimensions.ts";
import { GROOVE, MIND, PORTAL } from "../../content/tuning.ts";
import type { Craft } from "../craft.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";

export type Power = "push" | "missile";
export const POWERS: readonly Power[] = ["push", "missile"];

/** A thought on its way to someone. It cannot miss: the skill is in choosing when. */
export interface Thought {
  live: boolean;
  power: Power;
  target: Craft;
  run: number;
  x: number;
  y: number;
  left: number;
}
/** A hole in the road ahead of whoever was struck. */
export interface Portal {
  live: boolean;
  kind: PortalId;
  law: LawId;
  run: number;
  x: number;
  left: number;
  target: Craft;
}

/**
 * The powers of the mind. They reach out for a rival by themselves, and cost a meter that comes back with time, crystals
 * and a good loop. A push hurls the rival off the road. A portal missile opens a hole in front of them, and the hole stays
 * open for a while: whoever steers into it goes after them, to a place with other laws.
 */
export class Psyche extends System {
  /** 0 to 1. */
  psi: number = MIND.start;
  /** Whom each power would strike now. */
  readonly locks: Record<Power, Craft | null> = { push: null, missile: null };
  readonly thoughts: Thought[];
  readonly portals: Portal[];
  private readonly rng;

  constructor(race: Race) {
    super(race);
    const { player } = race;
    this.rng = race.rng.fork("mind");
    this.thoughts = Array.from({ length: 4 }, () => ({ live: false, power: "push" as const, target: player, run: 0, x: 0, y: 0, left: 0 }));
    this.portals = Array.from({ length: PORTAL.most }, () => ({ live: false, kind: PORTAL_IDS[0]!, law: PORTALS[PORTAL_IDS[0]!].laws[0]!, run: 0, x: 0, left: 0, target: player }));
    race.bus.on("shatter", ({ craft, kind }) => {
      if (craft === player && kind === "crystal") this.psi = clamp01(this.psi + MIND.crystal);
    });
  }

  range(power: Power): number {
    const more = this.race.perks[power];
    return more > 0 ? MIND[power].range + more : 0;
  }

  override shift(by: number): void {
    for (const o of [...this.thoughts, ...this.portals]) o.run -= by;
  }

  tick(dt: number): void {
    const { race } = this;
    const { player, perks } = race;
    const groove = smoothstep(GROOVE.from, GROOVE.full, race.sys.looping.session.looper.grooveQuality);
    if (race.phase === "run") this.psi = clamp01(this.psi + (MIND.rest + MIND.groove * groove) * (1 + perks.mind) * dt);
    for (const p of POWERS) this.locks[p] = this.nearest(p, (c) => c.wrath === null && c.grace <= 0);
    for (const p of POWERS) if (player.controls[p]) this.think(p);
    for (const t of this.thoughts) if (t.live) this.fly(t, dt);
    for (const p of this.portals) if (p.live) this.hold(p, dt);
  }

  private nearest(power: Power, fit: (c: Craft) => boolean): Craft | null {
    const { player, crafts } = this.race;
    const range = this.range(power);
    if (range <= 0 || !player.there) return null;
    let best: Craft | null = null;
    let near = range;
    for (const c of crafts) {
      const far = c.pose.run - player.pose.run;
      if (c === player || !c.there || c.finished !== null || !fit(c) || far < -MIND[power].behind || Math.abs(far) > near) continue;
      if (this.thoughts.some((t) => t.live && t.target === c)) continue;
      [best, near] = [c, Math.abs(far)];
    }
    return best;
  }

  private think(power: Power): void {
    const { race } = this;
    const { player, bus } = race;
    const target = this.locks[power];
    const free = this.thoughts.find((t) => !t.live);
    if (race.phase !== "run" || !player.there || !free) return;
    if (this.range(power) <= 0) {
      bus.emit("fizzle", { why: "locked" });
      return;
    }
    if (!target) {
      bus.emit("fizzle", { why: this.nearest(power, (c) => c.wrath !== null) ? "angry" : "nobody" });
      return;
    }
    if (this.psi < MIND[power].cost) {
      bus.emit("fizzle", { why: "tired" });
      return;
    }
    this.psi -= MIND[power].cost;
    this.locks[power] = null;
    Object.assign(free, { live: true, power, target, run: player.pose.run, x: player.pose.x, y: player.pose.y + 0.4, left: MIND.missile.life });
    bus.emit(power, { target });
  }

  private fly(t: Thought, dt: number): void {
    const { course, player, sys, bus } = this.race;
    const { target } = t;
    const gap = target.pose.run - t.run;
    if ((t.left -= dt) <= 0 || !target.there || target.wrath) {
      t.live = false;
      return;
    }
    const step = Math.max(0, target.ahead) * dt + Math.sign(gap) * MIND[t.power].speed * dt;
    const share = Math.min(1, Math.abs(step) / Math.max(Math.abs(gap), 1e-3));
    t.x += course.across(t.x, target.pose.x, target.s) * share;
    t.y += (target.pose.y - t.y) * share;
    t.run += step;
    if (Math.abs(target.pose.run - t.run) > 4 && Math.sign(target.pose.run - t.run) === Math.sign(gap)) return;
    t.live = false;
    if (t.power === "push") {
      // Away from whoever pushed. From straight behind, the steeper side.
      const off = course.across(player.pose.x, target.pose.x, target.s);
      sys.fates.hurl(target, Math.abs(off) > 1.2 ? Math.sign(off) : sys.fates.steeper(target));
      return;
    }
    const p = this.portals.find((o) => !o.live) ?? this.portals[0]!;
    const kind = this.rng.pick(PORTAL_IDS);
    Object.assign(p, { live: true, kind, law: this.rng.pick(PORTALS[kind].laws), run: target.pose.run + PORTAL.ahead, x: target.pose.x, left: PORTAL.life, target });
    bus.emit("portal", { kind, target });
  }

  private hold(p: Portal, dt: number): void {
    const { course, player, sys } = this.race;
    const { target } = p;
    if ((p.left -= dt) <= 0 || player.pose.run > p.run + 60) {
      p.live = false;
      return;
    }
    if (target.there && target.pose.run < p.run) {
      // It draws in the one it was made for.
      const v = target.body.linvel();
      target.body.setLinvel({ ...v, x: course.across(target.pose.x, p.x, target.s) / PORTAL.pull }, true);
    } else if (target.there && target.last.run < p.run) sys.fates.swallow(target);
    if (!player.there || player.last.run >= p.run || player.pose.run < p.run) return;
    if (Math.abs(course.across(player.pose.x, p.x, player.s)) > PORTAL.radius) return;
    p.live = false;
    sys.fates.chase(target);
    sys.rifting.follow(p.kind, p.law);
  }
}
