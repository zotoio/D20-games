import { HOME, LAW_IDS, type LawId, type PortalId } from "../../content/dimensions.ts";
import { OVERDRIVE, PORTAL } from "../../content/tuning.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";

/** Seconds of Overdrive that are worth opening a rift for, and rest after one. */
const WORTH = 2.2;
const REST = 1.2;
/** How long it keeps trying to open one that was asked for, and how long the way into a new stage is. */
const ASK = 6;
const PASSAGE = 6;

/**
 * When the road leaves the circuit. A boost opens a rift and keeps it open for as long as it lasts, following someone
 * through a portal opens one with other laws, and so does the line between two stages.
 */
export class Rifting extends System {
  /** Rifts opened in this race, which is also what the next one's seed is made from. */
  count = 0;
  /** Seconds the rift stays open without a boost. */
  private stay = 0;
  private asked: { law: LawId; left: number; stay: number } | null = null;
  private rest = 0;
  private known = 0;
  private place: string | null = null;
  private readonly rng;

  constructor(race: Race) {
    super(race);
    this.rng = race.rng.fork("rifts");
    race.bus.on("stage", () => this.ask(this.rng.pick(LAW_IDS), PASSAGE));
  }

  /** The player has gone after someone through a portal. */
  follow(kind: PortalId, law: LawId): void {
    this.ask(law, PORTAL.stay + this.race.perks.stay);
    this.race.bus.emit("follow", { kind, law });
  }

  private ask(law: LawId, stay: number): void {
    this.asked = { law, left: ASK, stay };
  }

  tick(dt: number): void {
    const { race } = this;
    const { course, player, bus } = race;
    const { run } = player.pose;
    this.rest = Math.max(0, this.rest - dt);
    this.stay = Math.max(0, this.stay - dt);
    const { asked } = this;
    if (asked && (asked.left -= dt) <= 0) this.asked = null;

    if (!course.open) {
      const wants = asked !== null || (player.overdrive > WORTH && this.rest <= 0);
      if (!wants || race.phase !== "run" || !player.there || player.airborne || Math.abs(player.pose.x) > course.half) return;
      const law = asked?.law ?? HOME;
      if (!course.begin(run, race.flag, this.rng.int(1, 2 ** 31), law)) return;
      this.count++;
      this.stay = asked?.stay ?? 0;
      this.asked = null;
      this.known = -1;
      bus.emit("rift", { on: true, law });
    } else if (asked && course.to === Number.POSITIVE_INFINITY) {
      course.rule(asked.law, run + 130);
      this.stay = Math.max(this.stay, asked.stay);
      this.asked = null;
      this.known = -1;
    }

    const speed = Math.max(60, -player.body.linvel().z);
    course.extend(run, run + Math.max(player.overdrive, this.stay) * speed);
    if (this.known !== course.stretches.end) {
      this.known = course.stretches.end;
      race.sys.pilots.reroute(Math.max(run, course.from), Math.min(course.made, course.to));
    }
    if (!course.advance(run, dt)) {
      this.rest = REST;
      this.place = null;
      bus.emit("rift", { on: false, law: HOME });
      return;
    }
    const here = course.within(run) ? course.stretchAt(run) : null;
    if (here && here.dimension !== this.place) {
      this.place = here.dimension;
      bus.emit("dimension", { id: here.dimension });
    }
  }

  /** Adds time to a boost that is running, up to the longest one can be. */
  prolong(seconds: number): void {
    const { player } = this.race;
    if (player.overdrive <= 0) return;
    player.overdrive = Math.min(OVERDRIVE.most, player.overdrive + seconds);
    player.overdriveFull = Math.max(player.overdriveFull, player.overdrive);
  }
}
