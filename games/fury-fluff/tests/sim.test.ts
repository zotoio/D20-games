import { describe, expect, it } from "vitest";
import { TUNING } from "../src/content/tuning.ts";
import { bots, createSim } from "../src/game/sim.ts";

describe("Fury Fluff simulation core loop", () => {
  it("replays identically for the same seed", () => {
    const runOnce = () => {
      const sim = createSim(77);
      for (let i = 0; i < 600 && !sim.over; i++) sim.step(TUNING.dt, bots.careful(sim));
      return {
        x: sim.player.x,
        z: sim.player.z,
        score: sim.score,
        restored: sim.restoredCount,
        gardenHp: sim.gardenHp,
      };
    };
    expect(runOnce()).toEqual(runOnce());
  });

  it("supports calm seed pickup, patch planting, and Anger Puff-Charge scattering held seeds", () => {
    const sim = createSim(1984);
    const opener = sim.seeds[0]!;
    // Walk calmly to opener seed
    for (let i = 0; i < 120 && sim.player.seeds === 0; i++) {
      const dx = opener.x - sim.player.x;
      const dz = opener.z - sim.player.z;
      const d = Math.hypot(dx, dz) || 1;
      sim.step(TUNING.dt, { moveX: dx / d, moveZ: dz / d, calm: true });
    }
    expect(sim.player.seeds).toBe(1);

    // Plant on opener damaged patch
    const targetPatch = sim.patches[0]!;
    for (let i = 0; i < 180 && targetPatch.state === "damaged"; i++) {
      const dx = targetPatch.x - sim.player.x;
      const dz = targetPatch.z - sim.player.z;
      const d = Math.hypot(dx, dz) || 1;
      sim.step(TUNING.dt, { moveX: dx / d, moveZ: dz / d, calm: true });
    }
    expect(targetPatch.state).toBe("restored");
    expect(sim.restoredCount).toBe(1);
    expect(sim.tutorialStep).toBeGreaterThanOrEqual(1);

    // Verify calm-vs-anger trade-off: unleashing Puff-Charge scatters held seeds onto the meadow
    sim.player.seeds = 2;
    sim.player.anger = 70;
    const seedsBefore = sim.seeds.length;
    sim.drainEvents();
    sim.step(TUNING.dt, { charge: true });
    const evs = sim.drainEvents();
    expect(sim.player.seeds).toBe(0);
    expect(sim.seeds.length).toBe(seedsBefore + 2);
    expect(sim.player.chargeTimer).toBeGreaterThan(0);
    expect(evs.some((e) => e.kind === "seed_scatter")).toBe(true);
    expect(evs.some((e) => e.kind === "puff_charge")).toBe(true);
  });

  it("provokes rival fluffies into telegraphed charges that crash into robotic mowers", () => {
    const sim = createSim(11);
    // Advance until both a mower and a rival have spawned
    for (let i = 0; i < 400 && (sim.mowers.length === 0 || sim.rivals.length === 0); i++) {
      sim.step(TUNING.dt, bots.careful(sim));
    }
    expect(sim.mowers.length).toBeGreaterThan(0);
    expect(sim.rivals.length).toBeGreaterThan(0);

    // Place rival, mower, and player along one clean line and press Q (taunt)
    const rival = sim.rivals[0]!;
    const mower = sim.mowers[0]!;
    rival.state = "prowl";
    rival.x = -5;
    rival.z = 0;
    mower.x = 0;
    mower.z = 0;
    mower.hp = 1;
    sim.player.x = 3.5;
    sim.player.z = 0;
    sim.player.tauntCooldown = 0;
    sim.player.chargeTimer = 0;
    sim.drainEvents();

    sim.step(TUNING.dt, { taunt: true });
    expect(rival.state).toBe("telegraph");

    // Step player safely aside while rival finishes telegraph and rockets through the mower!
    let sawCrash = false;
    for (let i = 0; i < 120; i++) {
      sim.step(TUNING.dt, { moveX: 0, moveZ: 1 });
      if (sim.drainEvents().some((e) => e.kind === "rival_crash")) {
        sawCrash = true;
        break;
      }
    }
    expect(sawCrash).toBe(true);
    expect(sim.stats.rivalCrashes).toBeGreaterThanOrEqual(1);
    expect(rival.state).toBe("dizzy");
  });

  it("keeps diagonal hop-dodge direction at full unit length", () => {
    const sim = createSim(1984);
    sim.step(TUNING.dt, { moveX: 1, moveZ: 1, dodge: true });
    expect(sim.player.dodgeTimer).toBeGreaterThan(0);
    expect(Math.hypot(sim.player.dodgeDirX, sim.player.dodgeDirZ)).toBeCloseTo(1, 5);
  });

  it("passes all 6 D20 bot balance gates over 40 seeds", () => {
    const SEEDS = 40;
    const MAX_STEPS = Math.ceil(240 / TUNING.dt);

    const runBot = (name: keyof typeof bots, seed: number) => {
      const sim = createSim(seed);
      let steps = 0;
      while (!sim.over && steps < MAX_STEPS) {
        sim.step(TUNING.dt, bots[name](sim));
        steps++;
      }
      return { over: sim.over || "timeout", score: sim.score, hits: sim.hits };
    };

    const idleRuns = Array.from({ length: SEEDS }, (_, i) => runBot("idle", i + 1));
    const carefulRuns = Array.from({ length: SEEDS }, (_, i) => runBot("careful", i + 1));
    const greedyRuns = Array.from({ length: SEEDS }, (_, i) => runBot("greedy", i + 1));

    const idleWins = idleRuns.filter((r) => r.over === "win").length;
    const carefulWins = carefulRuns.filter((r) => r.over === "win").length;
    const greedyWins = greedyRuns.filter((r) => r.over === "win").length;
    const timeouts = [...idleRuns, ...carefulRuns, ...greedyRuns].filter((r) => r.over === "timeout").length;
    const greedyWinsWithMore = greedyRuns.filter((r, i) => r.over === "win" && r.score > carefulRuns[i]!.score).length;
    const carefulHits = carefulRuns.reduce((a, r) => a + r.hits, 0) / SEEDS;
    const greedyHits = greedyRuns.reduce((a, r) => a + r.hits, 0) / SEEDS;

    expect(timeouts).toBe(0);
    expect(idleWins).toBeLessThanOrEqual(SEEDS * 0.05);
    expect(carefulWins).toBeGreaterThanOrEqual(SEEDS * 0.95);
    expect(greedyWinsWithMore).toBeGreaterThan(0);
    expect(greedyWins < carefulWins || greedyHits > carefulHits).toBe(true);
  });
});
