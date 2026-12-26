import { Color, Vector3 } from "three";
import { TIERS } from "../content/tuning.ts";
import type { Craft } from "../game/craft.ts";
import type { Race } from "../game/race.ts";
import { spot } from "../render/furniture.ts";
import type { Scenery } from "../render/scenery.ts";
import type { Rig } from "./cameras.ts";
import type { Standing } from "./stand.ts";

/** Metres from the player inside which a rival's bursts are worth drawing. */
const NEAR = 150;
const [at, along, side, colour] = [new Vector3(), new Vector3(), new Vector3(), new Color()];

/** Listens to the race and answers with light: sparks, shockwaves, trails and knocks to the camera. */
export class Showing {
  private readonly race: Race;
  private readonly scenery: Scenery;
  private readonly standings: readonly Standing[];
  private readonly off: (() => void)[];
  private time = 0;

  constructor(race: Race, scenery: Scenery, standings: readonly Standing[], rig: Rig) {
    this.race = race;
    this.scenery = scenery;
    this.standings = standings;
    const { bus, player } = race;
    const { sparks, shocks, shared } = scenery;
    const near = (c: Craft) => c === player || Math.abs(c.pose.run - player.pose.run) < NEAR;
    const place = (c: Craft) => standings[c.index]!;
    const boom = (c: Craft, size: number, hue: Color) => {
      if (!near(c)) return;
      const p = place(c);
      at.copy(p.pos).addScaledVector(p.ahead, -2.4);
      shocks.open(at, p.ahead, size, hue);
      sparks.burst("boost", at, along.copy(p.ahead).negate(), hue);
    };
    this.off = [
      bus.on("release", ({ craft, tier }) => boom(craft, 5 + tier * 2.2, colour.setHex(TIERS[tier - 1]!.colour))),
      bus.on("pad", ({ craft }) => boom(craft, 7, shared.colour("rail"))),
      bus.on("ring", ({ craft }) => boom(craft, 18, shared.colour("contour"))),
      bus.on("overdrive", ({ craft, on }) => {
        if (!on || !near(craft)) return;
        boom(craft, 24, shared.colour("accent"));
        const p = place(craft);
        shocks.open(p.pos, p.up, 30, shared.colour("contour"));
        if (craft === player) rig.knock(0.6);
      }),
      bus.on("tier", ({ craft, tier }) => near(craft) && shocks.open(place(craft).pos, place(craft).up, 3 + tier * 1.4, colour.setHex(TIERS[tier - 1]!.colour))),
      bus.on("land", ({ craft, hard }) => {
        if (!near(craft)) return;
        shocks.open(place(craft).pos, place(craft).up, 4 + hard * 0.5, shared.colour("rail"));
        if (craft === player) rig.knock(Math.min(0.5, hard * 0.03));
      }),
      bus.on("wall", ({ craft, side: s, hard }) => {
        if (!near(craft)) return;
        const p = place(craft);
        at.copy(p.pos).addScaledVector(p.right, s * 1.7);
        sparks.burst("scrape", at, along.copy(p.ahead).multiplyScalar(-1).addScaledVector(p.right, -s * 0.8).addScaledVector(p.up, 0.4).normalize(), shared.colour("sun"));
        if (craft === player) rig.knock(Math.min(0.7, hard * 0.05));
      }),
      bus.on("bounce", ({ craft }) => craft === player && rig.knock(0.7)),
      bus.on("bump", ({ a, b, hard }) => {
        if (!near(a)) return;
        at.copy(place(a).pos).add(place(b).pos).multiplyScalar(0.5);
        sparks.burst("scrape", at, along.copy(place(a).ahead).negate(), shared.colour("contour"));
        if (a === player || b === player) rig.knock(Math.min(0.5, hard * 0.04));
      }),
      bus.on("shatter", ({ craft, s, x, y, kind }) => {
        if (!near(craft)) return;
        at.copy(spot(race.course, s, x, y));
        const p = place(craft);
        sparks.burst("shatter", at, p.ahead, shared.colour(kind === "barrier" ? "accent" : "contour"));
        shocks.open(at, p.ahead, kind === "barrier" ? 15 : 6, shared.colour("accent"));
        if (craft === player) rig.knock(kind === "barrier" ? 0.5 : 0.12);
      }),
      bus.on("gate", ({ craft }) => boom(craft, 13, shared.colour("contour"))),
      bus.on("hurled", ({ craft }) => {
        const p = place(craft);
        shocks.open(p.pos, p.up, 14, shared.colour("accent"));
        sparks.burst("shatter", p.pos, p.ahead, shared.colour("accent"));
        rig.knock(0.25);
      }),
      bus.on("crash", ({ craft }) => {
        if (!near(craft)) return;
        const p = place(craft);
        sparks.burst("shatter", p.pos, p.up, colour.setRGB(1, 0.28, 0.1));
        shocks.open(p.pos, p.up, 16, colour);
      }),
      bus.on("portal", ({ target }) => {
        const p = place(target);
        shocks.open(p.pos, p.ahead, 18, shared.colour("accent"));
      }),
      bus.on("follow", () => {
        boom(player, 26, shared.colour("contour"));
        shocks.open(place(player).pos, place(player).up, 28, shared.colour("accent"));
        rig.knock(0.55);
      }),
      bus.on("parry", () => {
        const p = place(player);
        at.copy(p.pos).addScaledVector(p.ahead, 12);
        shocks.open(at, p.ahead, 8, shared.colour("sun"));
        sparks.burst("shatter", at, p.ahead, shared.colour("contour"));
      }),
      bus.on("hurt", ({ craft }) => {
        if (!near(craft)) return;
        const p = place(craft);
        sparks.burst("scrape", p.pos, p.ahead, colour.setRGB(1, 0.18, 0.1));
        shocks.open(p.pos, p.up, 11, colour);
        if (craft === player) rig.knock(0.65);
      }),
      bus.on("calm", ({ craft }) => {
        const p = place(craft);
        shocks.open(p.pos, p.up, 15, shared.colour("contour"));
        sparks.burst("boost", p.pos, p.ahead, shared.colour("sun"));
        rig.knock(0.3);
      }),
      bus.on("split", ({ on }) => on && shocks.open(place(player).pos, place(player).up, 16, shared.colour("contour"))),
      bus.on("stage", () => {
        const p = place(player);
        shocks.open(p.pos, p.up, 24, shared.colour("sun"));
        sparks.burst("boost", p.pos, p.ahead, shared.colour("sun"));
      }),
    ];
  }

  /** Trails and embers, which run all the time. */
  update(dt: number): void {
    const { race, scenery, standings } = this;
    this.time += dt;
    for (const c of race.crafts) {
      const p = standings[c.index]!;
      const hidden = c.fate?.kind === "swallowed" || c.fate?.kind === "wrecked";
      const angry = c.wrath !== null;
      const { drift } = c;
      const over = c.overdrive > 0;
      if (angry) colour.setRGB(1, 0.18, 0.08);
      else if (over || drift.tier >= TIERS.length) colour.setHSL((this.time * 0.6 + c.index * 0.13) % 1, 0.9, 0.55);
      else if (drift.on && drift.tier) colour.setHex(TIERS[drift.tier - 1]!.colour);
      else colour.setHex(c.paint.glow);
      const strong = hidden ? 0 : angry ? 1.15 : over ? 1.1 : drift.on ? 0.55 + drift.tier * 0.2 : c.boost.time > 0 ? 0.5 : 0.16;
      const wide = c.def.pods[0]?.x ?? 0.9;
      for (const e of [0, 1]) {
        const k = e ? 1 : -1;
        at.copy(p.pos).addScaledVector(p.right, k * wide).addScaledVector(p.ahead, -1.8);
        side.copy(p.right).multiplyScalar(drift.on ? 0.34 : over || angry ? 0.42 : 0.14);
        scenery.trails.lay(c.index * 2 + e, at, side, colour, !hidden && c.ahead > 12 ? strong : 0);
      }
      const near = !hidden && Math.abs(c.pose.run - race.player.pose.run) < NEAR;
      at.copy(p.pos).addScaledVector(p.ahead, -2.3).addScaledVector(p.up, -0.35);
      along.copy(p.ahead).multiplyScalar(-0.5).addScaledVector(p.right, -drift.dir * 0.9).addScaledVector(p.up, 0.35).normalize();
      scenery.sparks.trail(c.index, at, along, colour, !near ? 0 : angry ? 0.65 : drift.on ? 0.35 + drift.tier * 0.18 : over ? 0.6 : c.boost.time > 0 ? 0.35 : 0);
    }
  }

  dispose(): void {
    for (const f of this.off) f();
  }
}
