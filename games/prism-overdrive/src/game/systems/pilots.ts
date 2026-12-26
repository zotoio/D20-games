import { clamp, lerp, smoothstep, type SeededRng } from "@demos/core";
import * as YUKA from "yuka";
import { RIVALS, type RivalDef } from "../../content/rivals.ts";
import { DRIFT, DRIVE, PACK, WRATH } from "../../content/tuning.ts";
import type { Craft } from "../craft.ts";
import type { Race } from "../race.ts";
import { System } from "../system.ts";

const SPACING = 22;
const FOLLOW = 4;
/** How fast a pilot brings the nose round to where it wants it, per second. */
const REACT = 6;
/** Drives the player's craft on the title screen and in tests. */
const HOUSE: Pick<RivalDef, "skill" | "nerve" | "lane" | "style"> = { skill: 1, nerve: 0.8, lane: 0, style: 0.9 };

interface Pilot {
  craft: Craft;
  way: Pick<RivalDef, "skill" | "nerve" | "lane" | "style">;
  vehicle: YUKA.Vehicle;
  follow: YUKA.FollowPathBehavior;
  points: YUKA.Vector3[];
  /** How far into its own weave it is, in radians. */
  phase: number;
  avoid: YUKA.ObstacleAvoidanceBehavior;
  rng: SeededRng;
  /** Laps on which it takes the short way. */
  short: boolean[];
  /** Tier at which it lets a drift go. */
  want: number;
  rest: number;
}

/**
 * Rivals. Each has a Yuka vehicle that lives in the chart, with x across the road and z along it, and
 * follows a path of its own, keeps off its neighbours and goes round what it cannot break. What the
 * vehicle wants is turned into stick and buttons, so a rival drives the same craft as the player.
 */
export class Pilots extends System {
  readonly list: readonly Pilot[];
  private readonly manager = new YUKA.EntityManager();
  private readonly everyone: readonly { craft: Craft; entity: YUKA.GameEntity }[];
  private readonly posts: YUKA.GameEntity[];
  private readonly was = new YUKA.Vector3();
  private beat = 0;

  constructor(race: Race) {
    super(race);
    this.list = race.crafts.map((craft) => this.hire(craft, craft.player ? HOUSE : RIVALS[craft.index - 1]!));
    this.everyone = this.list.map((p) => ({ craft: p.craft, entity: p.vehicle }));
    for (const { entity } of this.everyone) this.manager.add(entity);
    // The nose between the lanes, and the pane across the short one.
    const { track } = race.world;
    this.posts = [];
    if (track.split) {
      const nose = track.walls().find((w) => w.x0 !== w.x1 && Math.abs(w.x0) > track.half && Math.abs(w.x0) < track.half + track.split!.gap);
      if (nose) this.posts.push(post(nose.x0, nose.s0 + 8, 2.4));
    }
  }

  tick(dt: number): void {
    const { race } = this;
    this.beat = (this.beat + 1) % 12;
    for (const { craft, entity } of this.everyone) {
      const v = craft.body.linvel();
      entity.position.set(craft.pose.x, 0, craft.pose.run);
      const vehicle = entity as YUKA.Vehicle;
      vehicle.velocity.set(v.x, 0, Math.max(1, -v.z));
      vehicle.maxSpeed = Math.max(20, craft.def.top * craft.pace);
      entity.rotation.set(0, Math.sin(craft.pose.yaw / 2), 0, Math.cos(craft.pose.yaw / 2));
    }
    for (const p of this.list) this.prepare(p);
    this.manager.update(dt);
    for (const p of this.list) if (!p.craft.player || race.autopilot || race.phase === "over") this.act(p, dt);
  }

  private hire(craft: Craft, way: Pilot["way"]): Pilot {
    const rng = this.race.rng.fork(`pilot ${craft.index}`);
    const short = Array.from({ length: this.race.laps + 2 }, () => rng.chance(way.nerve * 0.9));
    const phase = rng.range(0, 6.28);
    const points = this.plan(way, short, phase);
    const vehicle = new YUKA.Vehicle();
    vehicle.boundingRadius = 1.9;
    vehicle.maxForce = 420;
    vehicle.updateNeighborhood = true;
    vehicle.neighborhoodRadius = 9;
    const follow = new YUKA.FollowPathBehavior(pathOf(points), 36);
    follow.weight = FOLLOW;
    const apart = new YUKA.SeparationBehavior();
    apart.weight = 20 * (1.25 - way.nerve);
    const avoid = new YUKA.ObstacleAvoidanceBehavior([]);
    avoid.dBoxMinLength = 26;
    avoid.brakingWeight = 0;
    avoid.weight = 6;
    vehicle.steering.add(avoid).add(apart).add(follow);
    return { craft, way, vehicle, follow, points, phase, avoid, rng, short, want: 2, rest: rng.range(0, 1) };
  }

  /** Waypoints for the whole race: the quick line, leaning to the side this pilot likes. */
  private plan(way: Pilot["way"], short: readonly boolean[], phase: number): YUKA.Vector3[] {
    const { track } = this.race.world;
    const { split, half } = track;
    const points: YUKA.Vector3[] = [];
    const room = half - 3.2;
    for (let run = 0; run < track.length * (this.race.laps + 1.5); run += SPACING) {
      const s = track.wrap(run);
      let x = track.sample(track.line, s) * 0.72 + way.lane * room * 0.5 + Math.sin(run * 0.011 + phase) * 1.4;
      x = clamp(x, -room, room);
      if (split && s > split.a - 130 && s < split.b + 50) {
        const inside = short[Math.floor(run / track.length)];
        if (inside) x = lerp(split.side * room, track.branchX, smoothstep(split.a - 6, split.a + 34, s) * smoothstep(split.b + 6, split.b - 34, s));
        else x = clamp(x, split.side > 0 ? -room : -room + 2.5, split.side > 0 ? room - 2.5 : room);
      }
      points.push(new YUKA.Vector3(x, 0, run));
    }
    return points;
  }

  /** The road ahead is another one now. Everyone takes the safe line through it, each a little to their own side. */
  reroute(from: number, to: number): void {
    const { course } = this.race;
    for (const p of this.list)
      for (const w of p.points) {
        if (w.z < from || w.z > to) continue;
        w.x = course.sample(course.line, course.wrap(w.z)) + p.way.lane * 1.2;
      }
  }

  override shift(): void {
    for (const p of this.list) {
      p.short = Array.from({ length: this.race.laps + 2 }, () => p.rng.chance(p.way.nerve * 0.9));
      p.points = this.plan(p.way, p.short, p.phase);
      p.follow.path = pathOf(p.points);
    }
  }

  private prepare(p: Pilot): void {
    const { race } = this;
    const { craft, avoid, way } = p;
    const { path } = p.follow;
    // A waypoint that went by to the side is behind us now, and must not pull backwards.
    while (!path.finished() && path.current().z < craft.pose.run + 12) path.advance();
    const { track } = race.world;
    const { split, half } = track;
    if (split && p.short[craft.lap] && craft.lap >= 0) {
      const d = track.gap(craft.s, split.a);
      // Too far over to make the opening: take the long way after all.
      if (d < 12 && d > -30 && craft.pose.x * split.side < half * 0.35) {
        p.short[craft.lap] = false;
        for (const w of p.points) if (w.z > craft.pose.run - 40 && w.z < craft.pose.run + split.b - split.a + 60) w.x = 0;
      }
    }
    if (this.beat === craft.index) {
      const near = this.posts.filter((o) => Math.abs(track.gap(craft.s, o.position.z % track.length)) < 90);
      for (const o of near) o.position.z = craft.pose.run + track.gap(craft.s, track.wrap(o.position.z));
      // Slow craft ahead count as something to go round.
      const slow = this.everyone.filter((o) => o.craft !== craft && o.craft.there && o.craft.pose.run > craft.pose.run && o.craft.pose.run < craft.pose.run + 40 && o.craft.ahead < craft.ahead - 6).map((o) => o.entity);
      avoid.obstacles = [...near, ...slow];
    }
    if (craft.player) {
      craft.pace = 1;
      return;
    }
    // Rubber band: help from behind, and a held breath in front.
    const gap = race.player.pose.run - craft.pose.run;
    const pull = clamp(gap / PACK.gap, -1, 1);
    // Whoever came back angry is stronger each time, and will not be left behind.
    const anger = craft.wrath ? WRATH.pace * Math.min(WRATH.most, craft.wronged) + (gap > WRATH.near ? WRATH.catch : 0) : 0;
    craft.pace = (way.skill + race.stage.edge + anger) * (1 + (pull > 0 ? pull * PACK.help : pull * PACK.hold));
  }

  /** What the house driver does with the arms and the mind. */
  private wield(craft: Craft): void {
    const { psyche, gunning } = this.race.sys;
    const { controls } = craft;
    controls.fire = gunning.threat() !== null;
    controls.missile = psyche.locks.missile !== null && psyche.psi > 0.85;
    controls.push = !controls.missile && psyche.locks.push !== null && psyche.psi > 0.7;
  }

  private act(p: Pilot, dt: number): void {
    const { race } = this;
    const { course: track } = race;
    const { craft, vehicle, way } = p;
    if (!craft.there) return;
    const { controls, def, drift } = craft;
    const v = craft.body.linvel();
    this.was.set(v.x, 0, Math.max(1, -v.z));
    // What Yuka did to the velocity in this step says which way it wants to travel.
    const speed = Math.max(12, craft.ahead);
    const across = v.x + (vehicle.velocity.x - this.was.x) / (dt * FOLLOW);
    // To travel that way the nose has to point a little further into the bend, by as much as the craft slides.
    const road = track.bendAt(craft.s, craft.pose.x) * speed;
    const nose = clamp(across / speed, -0.5, 0.5) + road / (drift.on ? DRIFT.grip : def.grip);
    const turn = (nose - craft.pose.yaw) * REACT + road * (1 - (drift.on ? DRIFT.assist : DRIVE.assist));

    controls.overdrive = false;
    if (craft.player) this.wield(craft);
    if (craft.airborne) {
      Object.assign(controls, { throttle: 1, brake: craft.climb < 0 && way.style > 0.6 ? 0.5 : 0, steer: way.style > 0.8 && craft.airTime < 0.7 ? -Math.sign(craft.pose.x) || 1 : 0, drift: false });
      return;
    }
    if (track.lawAt(craft.s).fly > 0) {
      Object.assign(controls, { throttle: 1, brake: 0, drift: false, steer: clamp(turn / def.turn, -1, 1) });
      return;
    }
    const soon = track.sample(track.flatBend, craft.s + 18 + speed * 0.45);
    p.rest -= dt;
    if (drift.on) {
      controls.steer = clamp((turn / def.driftTurn - drift.dir * DRIFT.bias) / DRIFT.range, -1, 1);
      const done = drift.tier >= p.want || controls.steer * drift.dir < -0.95 || Math.abs(craft.pose.yaw) > 0.7;
      controls.drift = !done;
      if (done) p.rest = p.rng.range(0.6, 2.4) / Math.max(0.2, way.style);
    } else {
      controls.steer = clamp(turn / def.turn, -1, 1);
      controls.drift = false;
      if (p.rest <= 0 && Math.abs(soon) > 0.004 && speed > 45 && Math.sign(controls.steer) === Math.sign(soon) && Math.abs(controls.steer) > 0.2) {
        controls.drift = true;
        p.want = p.rng.chance(way.style * 0.6) ? 3 : 2;
      }
    }
    controls.throttle = craft.finished === null ? 1 : 0.35;
    controls.brake = Math.abs(turn) > def.turn * 1.5 && speed > 55 ? 0.35 : 0;
    if (track.covers(craft.s) && controls.drift && !drift.on) controls.drift = false;
    controls.overdrive = craft.gauge > 0.55 + 0.4 * (1 - way.nerve) && Math.abs(soon) < 0.006;
  }
}

const pathOf = (points: readonly YUKA.Vector3[]): YUKA.Path => {
  const path = new YUKA.Path();
  for (const w of points) path.add(w);
  return path;
};

function post(x: number, z: number, radius: number): YUKA.GameEntity {
  const e = new YUKA.GameEntity();
  e.position.set(x, 0, z);
  e.boundingRadius = radius;
  return e;
}
