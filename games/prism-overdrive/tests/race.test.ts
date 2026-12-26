import { beforeAll, describe, expect, it } from "vitest";
import { CIRCUITS } from "../src/content/circuits.ts";
import { ACTS } from "../src/content/acts.ts";
import { DRIFT, GROOVE, OVERDRIVE, RACE, SMASH, TIERS, tierOf } from "../src/content/tuning.ts";
import { loadPhysics } from "../src/game/chart.ts";
import type { Controls } from "../src/game/craft.ts";
import { ghostAt, GHOST_STEP, LapSchema, Recorder } from "../src/game/ghost.ts";
import { Race, type RaceOptions } from "../src/game/race.ts";
import { buildWorld } from "../src/world/world.ts";

const DT = 1 / 60;
const world = buildWorld("canyon", CIRCUITS.canyon.seed);
const make = (o: Partial<RaceOptions> = {}) => new Race(world, { craft: "halcyon", rivals: 0, ...o });
const run = (r: Race, seconds: number, drive?: (c: Controls) => void) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    drive?.(r.player.controls);
    r.tick(DT);
  }
};
/** Puts the player somewhere on the road at a speed, with the race on. */
const put = (r: Race, s: number, x: number, speed: number) => {
  r.phase = "run";
  r.time = Math.max(r.time, 0.01);
  const { player: p } = r;
  p.body.setTranslation({ x, y: 0.85, z: -s }, true);
  p.body.setLinvel({ x: 0, y: 0, z: -speed }, true);
  Object.assign(p, { s, ahead: speed, lap: 0 });
  Object.assign(p.pose, { run: s, x, y: 0.85, yaw: 0 });
};
/** The straightest and the most bent stretch of the road. */
const bends = Array.from({ length: Math.floor(world.track.length / 10) }, (_, i) => i * 10)
  .filter((s) => s > 100 && s < world.track.length - 200 && !world.track.features.ramps.some((q) => Math.abs(q.s - s) < 160) && world.track.along(s - 100) < 0 && world.track.along(s + 150) < 0)
  .map((s) => ({ s, k: [0, 30, 60].reduce((sum, d) => sum + world.track.sample(world.track.flatBend, s + d), 0) }))
  .sort((a, b) => Math.abs(a.k) - Math.abs(b.k));
const straight = bends[0]!;
const bent = bends.at(-1)!;

beforeAll(loadPhysics);

describe("the start", () => {
  it("counts down, holds everyone still and then lets go", () => {
    const r = make({ rivals: 6 });
    const heard: (number | string)[] = [];
    r.bus.on("count", (e) => heard.push(e.left));
    r.bus.on("go", () => heard.push("go"));
    const from = r.crafts.map((c) => c.pose.run);
    run(r, RACE.countdown - 0.1, (c) => (c.throttle = 1));
    r.crafts.forEach((c, i) => {
      expect(Math.abs(c.pose.run - from[i]!)).toBeLessThan(0.5);
    });
    run(r, 3, (c) => (c.throttle = 1));
    expect(heard).toEqual([3, 2, 1, "go"]);
    expect(r.player.ahead).toBeGreaterThan(40);
    expect(r.crafts).toHaveLength(7);
    r.dispose();
  });
});

describe("driving", () => {
  it("settles at ride height and near top speed on the straight", () => {
    const r = make();
    put(r, straight.s, 0, 70);
    run(r, 1.2, (c) => (c.throttle = 1));
    expect(r.player.pose.y).toBeGreaterThan(0.4);
    expect(r.player.pose.y).toBeLessThan(1.6);
    expect(r.player.ahead).toBeGreaterThan(70);
    expect(r.player.ahead).toBeLessThan(r.player.def.top * 1.05);
    r.dispose();
  });

  it("steers the way the stick points", () => {
    for (const steer of [-1, 1]) {
      const r = make();
      put(r, straight.s, 0, 60);
      run(r, 0.6, (c) => Object.assign(c, { throttle: 1, steer }));
      expect(Math.sign(r.player.pose.x)).toBe(steer);
      r.dispose();
    }
  });

  it("is turned back by the barrier and stays on the road whatever is pressed", () => {
    const r = make();
    let walls = 0;
    r.bus.on("wall", () => walls++);
    put(r, straight.s, 0, 80);
    for (let i = 0; i < 60 * 25; i++) {
      Object.assign(r.player.controls, { throttle: 1, steer: i % 300 < 150 ? 1 : -1 });
      r.tick(DT);
      const [left, right] = world.track.edges(r.player.s);
      expect(r.player.pose.x).toBeGreaterThan(left - 1);
      expect(r.player.pose.x).toBeLessThan(right + 1);
      expect(Number.isFinite(r.player.ahead)).toBe(true);
    }
    expect(walls).toBeGreaterThan(2);
    r.dispose();
  });
});

describe("drift", () => {
  const drift = (seconds: number) => {
    const r = make();
    const dir = Math.sign(bent.k);
    const seen: number[] = [];
    r.bus.on("tier", (e) => seen.push(e.tier));
    put(r, bent.s - 40, -dir * 3, 62);
    run(r, seconds, (c) => {
      // Counter-steer to stay on the road, as a player would.
      const off = r.player.pose.x * dir;
      Object.assign(c, { throttle: 1, drift: true, steer: r.player.drift.on ? dir * Math.max(-1, Math.min(1, -off * 0.25 - r.player.pose.yaw * dir * 2.2)) : dir });
    });
    return { r, seen };
  };

  it("needs speed and a turn", () => {
    const r = make();
    put(r, straight.s, 0, DRIFT.minSpeed - 12);
    run(r, 0.1, (c) => Object.assign(c, { drift: true, steer: 1 }));
    expect(r.player.drift.on).toBe(false);
    put(r, straight.s, 0, 60);
    run(r, 0.1, (c) => Object.assign(c, { drift: true, steer: 0 }));
    expect(r.player.drift.on).toBe(false);
    run(r, 0.1, (c) => Object.assign(c, { drift: true, steer: 1 }));
    expect(r.player.drift).toMatchObject({ on: true, dir: 1 });
    r.dispose();
  });

  it("climbs through the tiers and turns into a boost that matches", () => {
    const { r, seen } = drift(1.9);
    expect(seen[0]).toBe(1);
    const { tier } = r.player.drift;
    expect(tier).toBeGreaterThan(0);
    const [gauge, before] = [r.player.gauge, r.player.ahead];
    let released = 0;
    r.bus.on("release", (e) => (released = e.tier));
    run(r, DT, (c) => (c.drift = false));
    expect(released).toBe(tier);
    expect(r.player.gauge).toBeCloseTo(gauge + TIERS[tier - 1]!.gauge, 5);
    expect(r.player.boost.power).toBe(TIERS[tier - 1]!.power);
    run(r, 0.4, (c) => Object.assign(c, { drift: false, steer: 0 }));
    expect(r.player.ahead).toBeGreaterThan(before);
    r.dispose();
  });

  it("keeps the stronger of two boosts while one runs, and forgets it afterwards", () => {
    const r = make();
    const { boost } = r.player;
    r.player.kick(1, 30);
    r.player.kick(0.5, 10);
    expect(boost).toEqual({ time: 1, power: 30 });
    boost.time = 0;
    r.player.kick(0.5, 10);
    expect(boost).toEqual({ time: 0.5, power: 10 });
    r.dispose();
  });

  it("orders the four tiers by charge, power and gauge", () => {
    expect(TIERS.map((t) => t.name)).toEqual(["Cyan", "Magenta", "Solar Gold", "Prismatic"]);
    for (const key of ["charge", "boost", "power", "gauge"] as const) for (let i = 1; i < TIERS.length; i++) expect(TIERS[i]![key]).toBeGreaterThan(TIERS[i - 1]![key]);
    expect([0, 0.59, 0.6, 1.3, 2.1, 3.1, 99].map(tierOf)).toEqual([0, 0, 1, 2, 3, 4, 4]);
  });
});

describe("Prism Overdrive", () => {
  it("waits for the mark, then spends the whole gauge and goes faster than top speed", () => {
    const r = make();
    put(r, straight.s - 60, 0, 80);
    r.player.gauge = OVERDRIVE.need - 0.01;
    run(r, DT, (c) => Object.assign(c, { throttle: 1, overdrive: true }));
    expect(r.player.overdrive).toBe(0);
    r.player.gauge = 1;
    run(r, DT, (c) => (c.overdrive = true));
    expect(r.player.gauge).toBe(0);
    expect(r.player.overdrive).toBeCloseTo(r.player.def.overdrive * OVERDRIVE.stretch, 1);
    let top = 0;
    run(r, 1.6, (c) => {
      c.overdrive = false;
      top = Math.max(top, r.player.ahead);
    });
    expect(top).toBeGreaterThan(r.player.def.top * 1.08);
    const ends: boolean[] = [];
    r.bus.on("overdrive", (e) => ends.push(e.on));
    run(r, OVERDRIVE.most);
    expect(ends).toEqual([false]);
    r.dispose();
  });
});

describe("things to break and jump", () => {
  it("shatters a crystal into bodies that move, pays out and clears up", () => {
    const r = make();
    const i = r.sys.breaking.targets.findIndex((t) => t.kind === "crystal" && world.track.along(t.s) < 0 && t.s > 60);
    const t = r.sys.breaking.targets[i]!;
    put(r, t.s - 25, t.x, 75);
    r.player.gauge = 0;
    const hits: string[] = [];
    r.bus.on("shatter", (e) => hits.push(e.kind));
    run(r, 0.5);
    expect(hits).toContain("crystal");
    expect(r.player.gauge).toBeGreaterThan(0.04);
    expect(r.sys.breaking.shards.length).toBeGreaterThanOrEqual(SMASH.perCrystal);
    expect(r.sys.breaking.shards.length).toBeLessThanOrEqual(SMASH.maxShards);
    const s = r.sys.breaking.shards[0]!;
    expect(Math.hypot(...Object.values(s.body.linvel()))).toBeGreaterThan(1);
    put(r, straight.s, 0, 0);
    run(r, SMASH.shardLife + 0.2, (c) => Object.assign(c, { throttle: 0 }));
    expect(r.sys.breaking.shards).toHaveLength(0);
    r.dispose();
  });

  it("opens the short lane to speed, cracks at a crawl, and never traps anyone", () => {
    const at = world.track.features.barriers[0]!;
    const fast = make();
    let broke = 0;
    fast.bus.on("shatter", (e) => (broke += e.kind === "barrier" ? 1 : 0));
    put(fast, at.s - 30, at.x, SMASH.barrierSpeed + 12);
    run(fast, 0.7, (c) => (c.throttle = 1));
    expect(broke).toBe(1);
    expect(fast.player.gauge).toBeGreaterThan(0.2);
    fast.dispose();

    const slow = make();
    const heard: string[] = [];
    slow.bus.on("bounce", () => heard.push("bounce"));
    slow.bus.on("shatter", (e) => e.kind === "barrier" && heard.push("break"));
    put(slow, at.s - 12, at.x, 14);
    run(slow, 5, (c) => (c.throttle = 0.4));
    expect(heard.slice(0, 2)).toEqual(["bounce", "break"]);
    slow.dispose();
  });

  it("leaves a ramp with an impulse, flies, and lands", () => {
    const r = make();
    const ramp = world.track.features.ramps[0]!;
    const heard: string[] = [];
    for (const e of ["jump", "ring", "land"] as const) r.bus.on(e, () => heard.push(e));
    put(r, ramp.s - 25, ramp.x, 78);
    let top = 0;
    run(r, 4, (c) => {
      c.throttle = 1;
      top = Math.max(top, r.player.pose.y);
    });
    expect(heard[0]).toBe("jump");
    expect(heard).toContain("land");
    expect(top).toBeGreaterThan(4);
    r.dispose();
  });
});

describe("rivals", () => {
  let full: Race;
  const order: number[] = [];
  let bumps = 0;
  let closest = Infinity;
  let drifts = 0;
  let overdrives = 0;

  it("all finish a lap by driving the same craft the player does", () => {
    full = make({ rivals: 6, autopilot: true, laps: 1 });
    full.bus.on("bump", () => bumps++);
    full.bus.on("release", (e) => (drifts += e.craft.player ? 0 : 1));
    full.bus.on("overdrive", (e) => (overdrives += e.on && !e.craft.player ? 1 : 0));
    while (full.crafts.some((c) => c.finished === null) && full.time < 90) {
      full.tick(DT);
      if (full.time > 6)
        for (const a of full.crafts)
          for (const b of full.crafts) if (a.index < b.index && Math.abs(a.pose.run - b.pose.run) < 2 && !a.airborne && !b.airborne) closest = Math.min(closest, Math.abs(a.pose.x - b.pose.x));
    }
    order.push(...[...full.crafts].sort((a, b) => a.place - b.place).map((c) => c.index));
    expect(full.crafts.every((c) => c.finished !== null)).toBe(true);
    expect(new Set(full.crafts.map((c) => c.place)).size).toBe(7);
  });

  it("keep off each other, drift and use Overdrive", () => {
    expect(bumps).toBeLessThan(60);
    expect(closest).toBeGreaterThan(1);
    expect(drifts).toBeGreaterThan(3);
    expect(overdrives).toBeGreaterThan(0);
  });

  it("are steered by path, separation and avoidance behaviours", () => {
    for (const p of full.sys.pilots.list) expect(p.vehicle.steering.behaviors.map((b) => b.constructor.name).sort()).toEqual(["FollowPathBehavior", "ObstacleAvoidanceBehavior", "SeparationBehavior"]);
    full.dispose();
  });

  it("help from behind and hold back in front, within a few parts in a hundred", () => {
    const r = make({ rivals: 2 });
    const [, a, b] = r.crafts;
    r.phase = "run";
    r.player.pose.run = 1000;
    a!.pose.run = 400;
    b!.pose.run = 1600;
    r.sys.pilots.tick(DT);
    expect(a!.pace).toBeGreaterThan(1.03);
    expect(b!.pace).toBeLessThan(0.95);
    expect(a!.pace).toBeLessThan(1.12);
    expect(b!.pace).toBeGreaterThan(0.85);
    r.dispose();
  });

  it("race the same race twice from the same seed", () => {
    const trace = () => {
      const r = make({ rivals: 6, autopilot: true });
      run(r, 14);
      const out = r.crafts.map((c) => [c.pose.run, c.pose.x]);
      r.dispose();
      return out;
    };
    expect(trace()).toEqual(trace());
  });
});

describe("the ghost", () => {
  it("plays back what was recorded", () => {
    const rec = new Recorder();
    rec.start();
    for (let t = 0; t <= 2; t += DT) rec.note(t, t * 50, Math.sin(t), 0.85, 0);
    const lap = LapSchema.parse({ version: 1, circuit: "canyon", craft: "halcyon", seed: 1, time: 2, path: rec.take() });
    expect(ghostAt(lap, 1)!.s).toBeCloseTo(50, 0);
    expect(ghostAt(lap, 1 + GHOST_STEP / 2)!.s).toBeCloseTo(52.5, 0);
    expect(ghostAt(lap, -1)).toBeNull();
    expect(ghostAt(lap, 9)).toBeNull();
  });
});

describe("the player's loop", () => {
  /** Plays a pattern of surges, brakes and boosts on the race's own beat. `late` pushes each off the grid, in sixteenths. */
  const jam = (seconds: number, late: (n: number) => number) => {
    const r = make();
    const { looping } = r.sys;
    r.phase = "run";
    r.time = 0;
    r.player.gauge = 0;
    const pattern = ["accel", null, null, "boost", null, null, "brake", null, null, null, "boost", null, "accel", null, null, null] as const;
    let [n, due] = [0, 0];
    for (let t = 0; t < seconds; t += DT) {
      while (looping.beats * 4 >= due + late(n)) {
        const id = pattern[due % 16];
        if (id === "boost") looping.session.act(ACTS.boost, 0.9);
        else if (id) looping.session.looper.capture(id, looping.beats, 0.9);
        due++;
        n++;
      }
      looping.tick(DT);
    }
    return r;
  };
  const wild = (n: number) => (n * 0.618034) % 1;

  it("fills the gauge when it grooves, slowly when it does not, and not at all when nobody plays", () => {
    const fill = (r: Race) => {
      const { gauge } = r.player;
      r.dispose();
      return gauge;
    };
    const [good, loose] = [fill(jam(12, () => 0)), fill(jam(12, wild))];
    expect(good).toBeGreaterThan(0.35);
    expect(good).toBeLessThan(0.8);
    expect(loose).toBeLessThan(good * 0.4);
    const r = make();
    const { gauge } = r.player;
    for (let i = 0; i < 600; i++) r.sys.looping.tick(DT);
    expect(fill(r)).toBe(gauge);
  });
  it("never fills faster than it may", () => {
    const r = jam(8, () => 0);
    expect(r.sys.looping.gain).toBeGreaterThan(GROOVE.rate * 0.5);
    expect(r.sys.looping.gain).toBeLessThanOrEqual(GROOVE.rate);
    r.dispose();
  });
  it("turns Overdrive into a drop, harder after a build", () => {
    const strength = (seconds: number, gauge: number) => {
      const r = jam(seconds, () => 0);
      const drops: number[] = [];
      r.bus.on("drop", (e) => drops.push(e.strength));
      for (let i = 0; i < 120; i++) {
        r.player.gauge = gauge;
        r.sys.looping.tick(DT);
      }
      r.bus.emit("overdrive", { craft: r.player, on: true });
      r.sys.looping.tick(DT);
      r.dispose();
      return drops.at(-1)!;
    };
    expect(strength(0.1, 0.4)).toBeCloseTo(0.45);
    expect(strength(9, 0.8)).toBeGreaterThan(0.6);
  });
  it("leaves rivals out of it", () => {
    const r = make({ rivals: 1 });
    const rival = r.crafts[1]!;
    for (let i = 0; i < 6; i++) r.bus.emit("ring", { craft: rival, index: 0 });
    expect(r.sys.looping.session.looper.shape.occupiedSteps).toEqual([]);
    r.dispose();
  });
  it("follows the music it is told about, and is not worn down by a pause", () => {
    const r = jam(8, () => 0);
    const { looping } = r.sys;
    const [was, held] = [looping.beats, looping.session.looper.shape.occupiedSteps.length];
    // Whole loops on, and a quarter of a beat late.
    looping.hear(was + 8 * 40 + 0.25);
    expect(looping.beats).toBeCloseTo(was + 0.25, 6);
    looping.tick(DT);
    expect(looping.session.looper.shape.occupiedSteps).toHaveLength(held);
    r.dispose();
  });
  it("records engine surges, shooting and hitting opponents, and item pickups from real gameplay and replays them in the next loop cycle", () => {
    const r = make({ rivals: 1 });
    const events: string[] = [];
    r.bus.on("surge", ({ kind }) => events.push(`surge:${kind}`));
    r.bus.on("shot", ({ craft }) => craft === r.player && events.push("shot"));
    r.bus.on("hit", () => events.push("hit"));
    r.bus.on("shatter", ({ craft, kind }) => craft === r.player && events.push(`shatter:${kind}`));
    r.bus.on("pad", ({ craft }) => craft === r.player && events.push("pad"));
    r.bus.on("ring", ({ craft }) => craft === r.player && events.push("ring"));

    // Hold throttle from the countdown into the start of the race: must emit an accel surge into the loop.
    run(r, RACE.countdown + 0.25, (c) => Object.assign(c, { throttle: 1, brake: 0, fire: false }));
    expect(events).toContain("surge:accel");

    // Tap brake while still holding throttle, then release brake: both brake and the fresh accel surge enter the loop.
    run(r, 0.25, (c) => Object.assign(c, { throttle: 1, brake: 1, fire: false }));
    run(r, 0.25, (c) => Object.assign(c, { throttle: 1, brake: 0, fire: false }));
    expect(events).toContain("surge:brake");
    expect(events.filter((e) => e === "surge:accel").length).toBeGreaterThanOrEqual(2);

    // Put a rival ahead on the straight and fire bolts into them.
    put(r, straight.s, 0, 70);
    const rival = r.crafts[1]!;
    rival.body.setTranslation({ x: 0, y: 0.85, z: -(straight.s + 45) }, true);
    rival.body.setLinvel({ x: 0, y: 0, z: -70 }, true);
    Object.assign(rival, { s: straight.s + 45, ahead: 70, lap: 0 });
    Object.assign(rival.pose, { run: straight.s + 45, x: 0, y: 0.85, yaw: 0 });
    run(r, 0.5, (c) => Object.assign(c, { throttle: 1, brake: 0, fire: true }));
    expect(events).toContain("shot");
    expect(events).toContain("hit");

    // Advance into the second bar of the 2-bar loop and drive through real pickups (crystal, boost pad, warp ring).
    run(r, 0.9, (c) => Object.assign(c, { throttle: 1, brake: 0, fire: false }));
    const crystal = world.track.features.crystals[0]!;
    put(r, crystal.s - 10, crystal.x, 70);
    run(r, 0.3, (c) => Object.assign(c, { throttle: 1, brake: 0, fire: false }));
    expect(events).toContain("shatter:crystal");

    const pad = world.track.features.pads[0]!;
    put(r, pad.s - 10, pad.x, 70);
    run(r, 0.3, (c) => Object.assign(c, { throttle: 1, brake: 0, fire: false }));
    expect(events).toContain("pad");

    const ring = world.track.features.rings[0]!;
    put(r, ring.s - 10, ring.x, 70);
    r.player.body.setTranslation({ x: ring.x, y: ring.y, z: -(ring.s - 10) }, true);
    r.player.pose.y = ring.y;
    run(r, 0.25, (c) => Object.assign(c, { throttle: 1, brake: 0, fire: false }));
    expect(events).toContain("ring");

    // Now stop pressing any buttons and advance into the next 2-bar loop cycle: every action family must replay.
    const cycleStart = Math.floor(r.sys.looping.beats * 4) + 32;
    r.sys.looping.session.looper.advance(cycleStart / 4);
    const replayed = Array.from({ length: 32 }, (_, i) => r.sys.looping.session.at(cycleStart + i).loop)
      .filter((n): n is NonNullable<typeof n> => n !== null);
    const actions = new Set(replayed.map((n) => n.action));
    expect(actions.has("accel")).toBe(true);
    expect(actions.has("brake")).toBe(true);
    expect(actions.has("shoot")).toBe(true);
    expect(actions.has("hit")).toBe(true);
    expect(actions.has("pickup")).toBe(true);
    expect(actions.has("boost")).toBe(true);
    expect(actions.has("warp")).toBe(true);
    expect(replayed.every((n) => n.strength > 0.25)).toBe(true);
    r.dispose();
  });
});
