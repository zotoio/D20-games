import { beforeAll, describe, expect, it } from "vitest";
import { CIRCUIT_IDS, CIRCUITS } from "../src/content/circuits.ts";
import { LAW_IDS } from "../src/content/dimensions.ts";
import { FLIGHT, OVERDRIVE, SPLIT } from "../src/content/tuning.ts";
import { loadPhysics } from "../src/game/chart.ts";
import type { Race } from "../src/game/race.ts";
import { buildWorld } from "../src/world/world.ts";
import { allOf, DT, follow, make, put, run } from "./drive.ts";

beforeAll(loadPhysics);
/** Fires a full gauge as soon as the road is clear. */
const boost = (r: Race, at = 900) => {
  put(r, r.player, at, 0, 85);
  r.player.gauge = 1;
  run(r, DT, (c) => Object.assign(c, { throttle: 1, overdrive: true }));
};

describe("a long boost", () => {
  it("lasts well over ten seconds of road for a good loop, never past its limit, and opens a rift", () => {
    const r = make();
    const heard: string[] = [];
    const places = new Set<string>();
    r.bus.on("rift", (e) => heard.push(e.on ? "open" : "shut"));
    r.bus.on("dimension", (e) => places.add(e.id));
    boost(r);
    let longest = 0;
    let inside = 0;
    run(r, 25, (c) => {
      follow(r)(c);
      longest = Math.max(longest, r.player.overdrive);
      if (r.course.within(r.player.pose.run)) inside += DT;
    });
    expect(r.player.def.overdrive * OVERDRIVE.stretch).toBeGreaterThan(9);
    expect(longest).toBeLessThanOrEqual(OVERDRIVE.most);
    expect(heard).toEqual(["open", "shut"]);
    expect(places.size).toBeGreaterThanOrEqual(3);
    expect(inside).toBeGreaterThan(8);
    r.dispose();
  });

  it("is kept going by gates and by a good loop, and by nothing else", () => {
    const r = make();
    boost(r);
    const { rifting } = r.sys;
    r.player.overdrive = 5;
    rifting.prolong(OVERDRIVE.gate);
    expect(r.player.overdrive).toBeCloseTo(5 + OVERDRIVE.gate);
    rifting.prolong(99);
    expect(r.player.overdrive).toBe(OVERDRIVE.most);
    r.player.overdrive = 0;
    rifting.prolong(3);
    expect(r.player.overdrive).toBe(0);
    r.dispose();
  });

  it("builds up again and drops a second time", () => {
    const r = make();
    const drops: number[] = [];
    r.bus.on("drop", () => drops.push(r.time));
    boost(r);
    run(r, 13, follow(r));
    expect(drops).toHaveLength(2);
    expect(drops[1]! - drops[0]!).toBeGreaterThan(5);
    r.dispose();
  });

  it("gives the same road to the same drive", () => {
    const trace = () => {
      const r = make({ rivals: 3 });
      boost(r);
      run(r, 9, follow(r));
      const out = [[...r.course.stretches].map((s) => [s.dimension, ...s.to, s.count]), r.crafts.map((c) => [c.pose.run, c.pose.x])];
      r.dispose();
      return out;
    };
    expect(trace()).toEqual(trace());
  });

  it("goes round what it takes from the circuit: no ramp, pad or wall reaches into it", () => {
    const r = make();
    boost(r, 300);
    const heard: string[] = [];
    for (const e of ["ring", "jump"] as const) r.bus.on(e, () => heard.push(e));
    run(r, 6, follow(r));
    expect(r.course.open).toBe(true);
    expect(heard).toEqual([]);
    expect(r.player.meets).toBe("craft");
    run(r, 14, follow(r));
    expect(r.course.open).toBe(false);
    expect(r.player.meets).toBe("all");
    r.dispose();
  });
});

describe("driving under other laws", () => {
  const enter = (law: number) => {
    const r = make();
    put(r, r.player, 900, 0, 85);
    let at = 900;
    while (!r.course.begin(at, r.flag, 11, LAW_IDS[law])) at += 10;
    // Stays open for as long as the test runs.
    r.sys.rifting.follow("wormhole", LAW_IDS[law]!);
    Object.assign(r.sys.rifting, { stay: 14, asked: null });
    put(r, r.player, at, 0, 85);
    run(r, 3.6, follow(r));
    return r;
  };
  const id = (name: "curl" | "fly" | "pull" | "ice") => ({ curl: 1, fly: 2, pull: 3, ice: 4 })[name];

  it("goes all the way round a tube, and comes out at the bottom", () => {
    const r = enter(id("curl"));
    expect(r.course.lawAt(r.player.s).curl).toBe(1);
    let most = 0;
    run(r, 3.5, (c) => {
      Object.assign(c, { throttle: 1, steer: 1 });
      most = Math.max(most, Math.abs(r.player.pose.x));
    });
    expect(most).toBeGreaterThan(20);
    expect(r.player.wound).not.toBe(0);
    run(r, 10, follow(r));
    expect(r.course.open).toBe(false);
    expect(Math.abs(r.player.pose.x)).toBeLessThan(r.course.half);
    r.dispose();
  });

  it("flies where there is no floor", () => {
    const r = enter(id("fly"));
    run(r, 1.4, (c) => Object.assign(c, { throttle: 1, brake: 1 }));
    expect(r.player.pose.y).toBeGreaterThan(FLIGHT.cruise + 4);
    expect(r.player.pose.y).toBeLessThan(FLIGHT.ceiling + 1);
    expect(r.player.ahead).toBeGreaterThan(70);
    run(r, 1.4, (c) => Object.assign(c, { throttle: 1, brake: 0, drift: true }));
    expect(r.player.pose.y).toBeLessThan(3);
    run(r, 10, follow(r));
    expect(r.player.pose.y).toBeLessThan(2);
    r.dispose();
  });

  it("is drawn to the line of a well, and thrown on by passing close", () => {
    const drift = (law: number, side: number, seconds = 0.5) => {
      const r = enter(law);
      const { player: p, course } = r;
      put(r, p, p.pose.run, course.core(p.pose.run) + side, 85);
      // Nothing but the law may push.
      for (const st of course.stretches) for (const t of st.things) t.alive = false;
      p.boost.time = 0;
      run(r, seconds, (c) => Object.assign(c, { throttle: 1, steer: 0 }));
      const out = { x: p.pose.x, ahead: p.ahead };
      r.dispose();
      return out;
    };
    const well = [drift(id("pull"), 5), drift(id("pull"), -5)] as const;
    const flat = [drift(0, 5), drift(0, -5)] as const;
    // Let go on both sides of the line, two craft come together there and stay apart on a plain road.
    expect(well[0].x - well[1].x).toBeLessThan(flat[0].x - flat[1].x - 1.5);
    const quick = (law: number) => drift(law, 3, 0.2).ahead + drift(law, -3, 0.2).ahead;
    expect(quick(id("pull"))).toBeGreaterThan(quick(0) + 1);
  });

  it("slides on ice", () => {
    const slip = (r: Race) => {
      run(r, 0.5, (c) => Object.assign(c, { throttle: 1, steer: 1 }));
      const out = Math.abs(r.player.aside);
      r.dispose();
      return out;
    };
    expect(slip(enter(id("ice")))).toBeGreaterThan(slip(enter(0)) * 1.5);
  });
});

describe("computer drivers", () => {
  it("get through rifts of every law on every circuit, with their numbers in order", () => {
    for (const [n, circuit] of CIRCUIT_IDS.entries()) {
      const w = buildWorld(circuit, CIRCUITS[circuit].seed);
      const r = make({ rivals: 6, autopilot: true, loadout: allOf(1), laps: 3 }, w);
      let rifts = 0;
      let slow = 0;
      r.bus.on("rift", (e) => (rifts += e.on ? 1 : 0));
      let laws = n;
      while (r.player.finished === null && r.time < 200) {
        if (!r.course.open && r.time > 8 && r.sys.rifting.count <= laws - n) r.sys.rifting.follow("wormhole", LAW_IDS[laws++ % LAW_IDS.length]!);
        r.tick(DT);
        if (r.course.within(r.player.pose.run) && r.player.ahead < 40) slow++;
        for (const c of r.crafts) expect(Number.isFinite(c.pose.run + c.pose.x + c.pose.y + c.ahead)).toBe(true);
      }
      expect(r.player.finished).not.toBeNull();
      expect(rifts).toBeGreaterThanOrEqual(3);
      expect(slow).toBeLessThan(60 * 2);
      r.dispose();
    }
  }, 60_000);
});

describe("the kaleidoscope", () => {
  const apart = () => {
    const r = make();
    put(r, r.player, 1000, 0, 80);
    run(r, SPLIT.rest, follow(r));
    expect(r.sys.splitting.begin()).toBe(true);
    run(r, 1, follow(r));
    return r;
  };
  it("comes with the third place of a rift, and with drops", () => {
    const r = make();
    const seen: number[] = [];
    r.bus.on("split", (e) => e.on && seen.push(e.count));
    boost(r);
    run(r, 14, follow(r));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBeGreaterThanOrEqual(4);
    expect(seen[0]).toBeLessThanOrEqual(SPLIT.most);
    r.dispose();
  });
  it("opens and closes smoothly, once, and then rests", () => {
    const r = apart();
    const { splitting: s } = r.sys;
    expect(s.spread).toBe(1);
    expect(s.begin()).toBe(false);
    let last = 1;
    run(r, SPLIT.lasts + 1, (c) => {
      follow(r)(c);
      expect(Math.abs(s.spread - last)).toBeLessThan(0.05);
      last = s.spread;
    });
    expect(s.spread).toBe(0);
    expect(s.count).toBe(0);
    expect(s.begin()).toBe(false);
    r.dispose();
  });
  it("answers to stick, throttle, brake and trigger, on both sides alike", () => {
    const shape = (drive: Parameters<typeof run>[2]) => {
      const r = apart();
      run(r, 0.5, drive);
      const { echoes, count } = r.sys.splitting;
      const out = echoes.slice(0, count).map((e) => ({ ...e }));
      r.dispose();
      return { wide: Math.max(...out.map((e) => e.x)) - Math.min(...out.map((e) => e.x)), mid: out.reduce((s, e) => s + e.x, 0) / count, out };
    };
    const rest = shape((c) => Object.assign(c, { throttle: 0, brake: 0, steer: 0 }));
    const gas = shape((c) => Object.assign(c, { throttle: 1, brake: 0, steer: 0 }));
    const brake = shape((c) => Object.assign(c, { throttle: 0, brake: 1, steer: 0 }));
    const right = shape((c) => Object.assign(c, { throttle: 0, brake: 0, steer: 1 }));
    expect(gas.wide).toBeGreaterThan(rest.wide * 1.05);
    expect(brake.wide).toBeLessThan(rest.wide * 0.85);
    expect(right.mid).toBeGreaterThan(rest.mid + 0.5);
    expect(rest.out[0]!.x).toBeCloseTo(-rest.out[1]!.x, 1);
    // None of them hides the road straight ahead.
    for (const e of gas.out) expect(e.z).toBeLessThanOrEqual(0.5);

    const r = apart();
    run(r, 0.05, (c) => Object.assign(c, { fire: true }));
    expect(r.sys.gunning.bolts.filter((b) => b.live)).toHaveLength(3);
    r.dispose();
  });
  it("adds nothing that can be hit", () => {
    const r = apart();
    const bodies = r.chart.world.bodies.len();
    expect(bodies).toBe(1 + r.sys.breaking.shards.length);
    r.dispose();
  });
});
