import { begin, buy, win } from "@demos/campaign";
import { beforeAll, describe, expect, it } from "vitest";
import { CIRCUIT_IDS } from "../src/content/circuits.ts";
import { SHOP, UPGRADE_IDS } from "../src/content/shop.ts";
import { type StageDef, STAGES, phaseOf, stageOf } from "../src/content/tour.ts";
import { loadPhysics } from "../src/game/chart.ts";
import { allOf, DT, follow, make, none, put, run, world } from "./drive.ts";

beforeAll(loadPhysics);
const easy: StageDef[] = [1, 1, 2].map((laps, i) => ({ name: `Stage ${i}`, laps, goal: i === 1 ? 1 : 3, edge: 0, wrath: 0.5 }));
const { length } = world.track;

describe("the stages of a phase", () => {
  /** Two rivals behind the player, a few metres before the line. */
  const near = (place: number) => {
    const r = make({ rivals: 2, stages: easy });
    put(r, r.player, length - 60, 0, 85);
    put(r, r.crafts[1]!, place > 1 ? length - 20 : length - 140, 5, 80);
    put(r, r.crafts[2]!, place > 2 ? length - 30 : length - 180, -5, 80);
    run(r, DT);
    return r;
  };

  it("run on without a stop: nobody moves, and the clock and the laps start again", () => {
    const r = near(1);
    const seen: { index: number; place: number }[] = [];
    r.bus.on("stage", (e) => seen.push({ index: e.index, place: e.place }));
    let last = r.player.ahead;
    let beats = r.sys.looping.beats;
    let at = r.player.body.translation();
    for (let t = 0; t < 3; t += DT) {
      run(r, DT, follow(r));
      expect(Math.abs(r.player.ahead - last)).toBeLessThan(12);
      const now = r.player.body.translation();
      expect(Math.abs(now.x - at.x)).toBeLessThan(1);
      expect(r.phase).toBe("run");
      // The tune has gone on too.
      expect(r.sys.looping.beats).toBeGreaterThan(beats);
      [last, at, beats] = [r.player.ahead, now, r.sys.looping.beats];
    }
    expect(seen).toEqual([{ index: 1, place: 1 }]);
    expect(r.laps).toBe(easy[1]!.laps);
    expect(r.player).toMatchObject({ lap: 0, finished: null });
    expect(r.player.pose.run).toBeGreaterThan(0);
    expect(r.player.pose.run).toBeLessThan(length);
    expect(r.time).toBeLessThan(3.1);
    expect(r.crafts.map((c) => c.lap)).toEqual([0, 0, 0]);
    r.dispose();
  });

  it("go through new road, made at the line", () => {
    const laws = new Set<string>();
    const r = near(1);
    const rifts: boolean[] = [];
    r.bus.on("rift", (e) => {
      rifts.push(e.on);
      laws.add(e.law);
    });
    run(r, 5, follow(r));
    expect(rifts[0]).toBe(true);
    expect(r.course.from).toBeGreaterThan(0);
    expect(r.course.from).toBeLessThan(length / 2);
    r.dispose();
  });

  it("end for whoever misses the goal", () => {
    const r = near(3);
    r.crafts.forEach((c) => c !== r.player && put(r, c, length - 5, c.index === 1 ? 5 : -5, 80));
    const [lost] = [make({ rivals: 2, stages: [{ ...easy[0]!, goal: 1 }, easy[1]!] })];
    put(lost, lost.player, length - 60, 0, 85);
    put(lost, lost.crafts[1]!, length - 10, 5, 80);
    let stages = 0;
    lost.bus.on("stage", () => stages++);
    run(lost, 2, follow(lost));
    expect(lost.phase).toBe("over");
    expect(lost.player.finished).not.toBeNull();
    expect(stages).toBe(0);
    // Third is good enough for the first one.
    run(r, 2, follow(r));
    expect(r.index).toBe(1);
    r.dispose();
    lost.dispose();
  });

  it("can all be driven in one go, and the last one ends the phase", () => {
    const r = make({ rivals: 3, stages: easy.map((s) => ({ ...s, goal: 9 })), autopilot: true, loadout: allOf(1) });
    const at: number[] = [];
    const finishes: number[] = [];
    r.bus.on("stage", (e) => at.push(e.index));
    r.bus.on("finish", (e) => e.craft.player && finishes.push(e.place));
    for (let t = 0; t < 320 && r.phase !== "over"; t += DT) {
      r.tick(DT);
      for (const c of r.crafts) expect(Number.isFinite(c.pose.run + c.pose.x)).toBe(true);
    }
    expect(at).toEqual([1, 2]);
    expect(finishes).toHaveLength(3);
    expect(r.phase).toBe("over");
    expect(new Set(r.crafts.map((c) => c.place)).size).toBe(4);
    r.dispose();
  }, 60_000);

  it("pay for what was done, once", () => {
    const r = near(1);
    run(r, 2, follow(r));
    const got = r.sys.scoring.take();
    expect(got.points).toBeGreaterThanOrEqual(500);
    expect(got.bonus).toBeGreaterThanOrEqual(2);
    expect(r.sys.scoring.take()).toEqual({ points: 0, bonus: 0 });
    r.dispose();
  });
});

describe("the tour", () => {
  it("gets harder, within reason", () => {
    for (let i = 1; i < STAGES.length; i++) expect(STAGES[i]!.goal).toBeLessThan(STAGES[i - 1]!.goal);
    expect(stageOf(3, 1).edge).toBeGreaterThan(stageOf(0, 1).edge);
    expect(stageOf(500, 2).edge).toBeLessThan(0.08);
    expect(stageOf(500, 2).wrath).toBeLessThanOrEqual(1);
  });
  it("goes round the circuits, and then on roads of its own that follow from the seed", () => {
    expect([0, 1, 2].map((p) => phaseOf(7, p).circuit)).toEqual(CIRCUIT_IDS);
    expect(phaseOf(7, 5)).toEqual(phaseOf(7, 5));
    expect(phaseOf(7, 5).seed).not.toBe(phaseOf(8, 5).seed);
  });
  it("can afford something after the first phase, and not everything", () => {
    let c = begin(1, UPGRADE_IDS);
    for (let i = 0; i < STAGES.length; i++) c = win(c, STAGES.length, { points: 350, bonus: 1 });
    expect(buy(c, SHOP, "missile").levels.missile).toBe(1);
    const all = UPGRADE_IDS.reduce((s, id) => s + SHOP[id].prices.reduce((n, p) => n + p.points, 0), 0);
    expect(all).toBeGreaterThan(c.points * 5);
  });
});

describe("what was bought", () => {
  it("makes the ship quicker, and leaves the rivals as they are", () => {
    const [plain, tuned] = [make({ rivals: 1, loadout: none }), make({ rivals: 1, loadout: allOf(3) })];
    const top = (r: typeof plain) => {
      put(r, r.player, 1000, 0, 80);
      run(r, 3, follow(r));
      return r.player.ahead;
    };
    expect(top(tuned)).toBeGreaterThan(top(plain) + 2);
    expect(tuned.crafts[1]!.gain).toEqual({ top: 1, grip: 1, overdrive: 1 });
    tuned.player.gauge = plain.player.gauge = 1;
    for (const r of [plain, tuned]) run(r, DT, (c) => (c.overdrive = true));
    expect(tuned.player.overdrive).toBeGreaterThan(plain.player.overdrive * 1.15);
    plain.dispose();
    tuned.dispose();
  });
  it("makes the gun quicker, darts softer and the mind faster", () => {
    const shots = (level: number) => {
      const r = make({ loadout: { ...none, cannon: level } });
      put(r, r.player, 1000, 0, 60);
      let n = 0;
      r.bus.on("shot", () => n++);
      run(r, 3, (c) => (c.fire = true));
      r.dispose();
      return n;
    };
    expect(shots(3)).toBeGreaterThan(shots(0) * 1.3);
    const mind = (level: number) => {
      const r = make({ loadout: { ...none, focus: level } });
      put(r, r.player, 1000, 0, 60);
      r.sys.psyche.psi = 0;
      run(r, 3);
      const { psi } = r.sys.psyche;
      r.dispose();
      return psi;
    };
    expect(mind(3)).toBeGreaterThan(mind(0) * 1.4);
  });
});
