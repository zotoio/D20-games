import { describe, expect, it } from "vitest";
import { COWS } from "../src/content/cows.ts";
import { RULES } from "../src/content/rules.ts";
import { bots } from "../src/game/bots.ts";
import { HighlandFurySim } from "../src/game/sim.ts";

describe("Highland Fury deterministic simulation", () => {
  it("replays identically for the same seed and inputs", () => {
    const run = (seed: number) => {
      const sim = new HighlandFurySim(seed);
      for (let i = 0; i < 600 && !sim.over; i++) {
        sim.step(RULES.dt, bots.careful(sim));
      }
      return {
        chapter: sim.chapter,
        score: sim.score,
        fair: sim.herdFairValue,
        x: sim.player.x,
        z: sim.player.z,
      };
    };
    expect(run(1977)).toEqual(run(1977));
  });

  it("completes the playable farmyard -> coastal path -> beach intro and wins with careful bot", () => {
    const sim = new HighlandFurySim(7);
    expect(sim.chapter).toBe("farm_groom");

    const seen = new Set<string>([sim.chapter]);
    for (let i = 0; i < 60 * 210 && !sim.over; i++) {
      sim.step(RULES.dt, bots.careful(sim));
      seen.add(sim.chapter);
    }

    expect(seen.has("farm_groom")).toBe(true);
    expect(seen.has("farm_raid")).toBe(true);
    expect(seen.has("coastal_path")).toBe(true);
    expect(seen.has("beach_contest")).toBe(true);
    expect(seen.has("final_wave")).toBe(true);
    expect(seen.has("gate_open")).toBe(true);
    expect(sim.over).toBe("win");
    expect(sim.herdFairValue).toBeGreaterThan(sim.rivalScore);
  });

  it("brushes Highland cows to part eye fringe, boost friendliness, and propagate lineage value to Gen 2 calves", () => {
    const sim = new HighlandFurySim(12);
    const parent = sim.cows.find((c) => COWS[c.kind].generation === 1)!;
    const calf = sim.cows.find((c) => COWS[c.kind].generation === 2)!;

    const parentValBefore = parent.fairValue;
    const calfValBefore = calf.fairValue;
    const calfLineageBefore = calf.lineageMultiplier;

    // Move next to Gen 1 parent and brush twice
    sim.player.x = parent.x;
    sim.player.z = parent.z - 1.4;
    sim.player.yaw = 0;
    sim.step(RULES.dt, { brush: true });
    const events = sim.drainEvents();
    expect(events.some((e) => e.type === "brush")).toBe(true);
    expect(events.some((e) => e.type === "snort")).toBe(true);

    // Wait cooldown and brush again
    for (let i = 0; i < 32; i++) sim.step(RULES.dt, {});
    sim.step(RULES.dt, { brush: true });

    expect(parent.groomed).toBeGreaterThan(0.7);
    expect(parent.fairValue).toBeGreaterThan(parentValBefore);
    // Gen 2 calf automatically inherits higher lineage multiplier & Fair Value from parent brushing!
    expect(calf.lineageMultiplier).toBeGreaterThan(calfLineageBefore);
    expect(calf.fairValue).toBeGreaterThan(calfValBefore);
  });

  it("Highland Rage Charge smashes robotic mowers and scatters carried golden seed pods", () => {
    const sim = new HighlandFurySim(19);
    sim.skipToBeach();
    const mower = sim.mowers[0]!;
    sim.player.x = mower.x;
    sim.player.z = mower.z - 2.0;
    sim.player.yaw = 0;
    sim.player.anger = 65;
    sim.player.carryingSeeds = 2;
    const seedsOnFloorBefore = sim.seeds.length;

    sim.step(RULES.dt, { charge: true });
    for (let i = 0; i < 16; i++) sim.step(RULES.dt, {});

    expect(sim.player.carryingSeeds).toBe(0);
    expect(sim.seeds.length).toBeGreaterThanOrEqual(seedsOnFloorBefore + 2);
    expect(sim.mowersBonked).toBeGreaterThanOrEqual(1);
  });

  it("lures Rival Bull Barnacle via taunt [Q] so his red charge crashes into a robotic mower", () => {
    const sim = new HighlandFurySim(25);
    sim.skipToBeach();
    const mower = sim.mowers[0]!;
    mower.x = 0;
    mower.z = 0;
    sim.rivalBull.x = 0;
    sim.rivalBull.z = 5;
    sim.rivalBull.state = "prowl";
    sim.rivalBull.cooldown = 0;

    // Stand behind the mower along the line from Barnacle and press taunt [Q], then sidestep!
    sim.player.x = 0;
    sim.player.z = -3;
    sim.step(RULES.dt, { taunt: true });
    expect(sim.rivalBull.state).toBe("telegraph");

    sim.player.x = 5;
    for (let i = 0; i < 120; i++) {
      sim.step(RULES.dt, {});
      if (sim.rivalCrashes > 0) break;
    }

    expect(sim.rivalCrashes).toBeGreaterThanOrEqual(1);
    expect(sim.rivalBull.state).toBe("dizzy");
  });

  it("passes the D20 40-seed 3-bot balance gate cleanly", () => {
    const seeds = 40;
    const runBot = (name: "idle" | "careful" | "greedy", seed: number) => {
      const sim = new HighlandFurySim(seed);
      sim.skipToBeach();
      for (let i = 0; i < 60 * 220 && !sim.over; i++) {
        sim.step(RULES.dt, bots[name](sim));
      }
      return { over: sim.over ?? "timeout", score: sim.score, hits: sim.hits };
    };

    const idle = Array.from({ length: seeds }, (_, i) => runBot("idle", i + 1));
    const careful = Array.from({ length: seeds }, (_, i) => runBot("careful", i + 1));
    const greedy = Array.from({ length: seeds }, (_, i) => runBot("greedy", i + 1));

    expect(idle.filter((r) => r.over === "win").length).toBeLessThanOrEqual(2);
    expect(careful.filter((r) => r.over === "win").length).toBeGreaterThanOrEqual(38);
    expect([...idle, ...careful, ...greedy].filter((r) => r.over === "timeout")).toHaveLength(0);
    const greedyOutscores = greedy.filter((r, i) => r.over === "win" && r.score > careful[i]!.score).length;
    expect(greedyOutscores).toBeGreaterThan(0);
    const greedyMeanHits = greedy.reduce((a, r) => a + r.hits, 0) / seeds;
    const carefulMeanHits = careful.reduce((a, r) => a + r.hits, 0) / seeds;
    expect(greedyMeanHits).toBeGreaterThan(carefulMeanHits);
  });
});
