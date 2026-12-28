import { describe, expect, it } from "vitest";
import { coatGradeOf, COWS } from "../src/content/cows.ts";
import { RULES } from "../src/content/rules.ts";
import { BRUSHES, JUDGE_BOSS, MUTATION_KINDS, MUTATIONS, STAGE_IDS, STAGES } from "../src/content/weird.ts";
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

  it("brushes Highland cows to part eye fringe, unlock Calm aura perks, and cascade pedigree Gen 1 -> Gen 2 -> Gen 3", () => {
    const sim = new HighlandFurySim(12);
    const parent = sim.cows.find((c) => COWS[c.kind].generation === 1)!;
    const calf = sim.cows.find((c) => COWS[c.kind].generation === 2)!;
    const grandCalf = sim.cows.find((c) => COWS[c.kind].generation === 3)!;

    const parentValBefore = parent.fairValue;
    const calfValBefore = calf.fairValue;
    const calfLineageBefore = calf.lineageMultiplier;
    const grandValBefore = grandCalf.fairValue;
    const grandLineageBefore = grandCalf.lineageMultiplier;
    const calmAuraBefore = sim.activeCalmRadiusBonus;

    expect(coatGradeOf(0.1)).toBe("Tangled");
    expect(coatGradeOf(0.45)).toBe("Combed");
    expect(coatGradeOf(0.75)).toBe("Show-Fluffed");
    expect(coatGradeOf(0.95)).toBe("Golden Fleece");

    // Move next to Gen 1 parent and brush twice
    sim.player.x = parent.x;
    sim.player.z = parent.z - 1.4;
    sim.player.yaw = 0;
    sim.step(RULES.dt, { brush: true });
    const events = sim.drainEvents();
    const brushEv = events.find((e) => e.type === "brush");
    expect(brushEv).toBeDefined();
    expect(events.some((e) => e.type === "snort")).toBe(true);
    expect(sim.groomingGrooveTimer).toBeGreaterThan(3);

    // Wait cooldown and brush again
    for (let i = 0; i < 32; i++) sim.step(RULES.dt, {});
    sim.step(RULES.dt, { brush: true });

    expect(parent.groomed).toBeGreaterThan(0.7);
    expect(parent.fairValue).toBeGreaterThan(parentValBefore);
    expect(sim.activeCalmRadiusBonus).toBeGreaterThan(calmAuraBefore);
    // Gen 2 calf & Gen 3 grand-calf both cascade higher pedigree multiplier & Fair Value!
    expect(calf.lineageMultiplier).toBeGreaterThan(calfLineageBefore);
    expect(calf.fairValue).toBeGreaterThan(calfValBefore);
    expect(grandCalf.lineageMultiplier).toBeGreaterThan(grandLineageBefore);
    expect(grandCalf.fairValue).toBeGreaterThan(grandValBefore);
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
    expect(sim.player.carryingSeeds).toBe(0);
    expect(sim.seeds.length).toBeGreaterThanOrEqual(seedsOnFloorBefore + 2);
    for (let i = 0; i < 16; i++) sim.step(RULES.dt, {});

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

  it("supports all 5 campaign stages + Endless Weird Mode with distinct stage mechanics", () => {
    expect(STAGE_IDS).toHaveLength(5);
    for (const sid of STAGE_IDS) {
      const sim = new HighlandFurySim(42, sid);
      expect(sim.stageId).toBe(sid);
      expect(sim.stageDef.name).toBe(STAGES[sid].name);
      expect(sim.cows.length).toBeGreaterThanOrEqual(5);
    }

    // Stage 2: Brass Leaf-Blower Buggies & Over-Engineered Hedge-Shears appear cleanly
    const s2 = new HighlandFurySim(31, "coastal_pasture");
    expect(s2.stageDef.enableLeafBlower).toBe(true);
    expect(s2.stageDef.enableHedgeShears).toBe(true);
    const seenWeirdContraptions = new Set<string>();
    for (let i = 0; i < 60 * 35 && !s2.over; i++) {
      s2.step(RULES.dt, bots.careful(s2));
      for (const m of s2.mowers) seenWeirdContraptions.add(m.kind);
    }
    expect(seenWeirdContraptions.has("leafBlower") || seenWeirdContraptions.has("hedgeShears")).toBe(true);

    // Stage 3: Weird Tide Events spawn anomalies, rolling drift-buoys & Kleptomaniac Gull Squadrons
    const s3 = new HighlandFurySim(33, "tidal_beach");
    let sawAnomaly = false;
    let sawBuoy = false;
    for (let i = 0; i < 60 * 40 && !s3.over; i++) {
      s3.step(RULES.dt, bots.careful(s3));
      if (s3.activeAnomaly) sawAnomaly = true;
      if (s3.driftBuoys.length > 0) sawBuoy = true;
    }
    expect(sawAnomaly).toBe(true);
    expect(sawBuoy || s3.seagulls.length >= RULES.gullCount).toBe(true);

    // Stage 5: Endless Weird Mode escalates waves & anomalies with growing waveMultiplier
    const s5 = new HighlandFurySim(55, "endless_weird");
    expect(s5.chapter).toBe("endless_wave");
    const waveBefore = s5.endlessWave;
    for (let i = 0; i < 60 * 48 && !s5.over; i++) {
      s5.step(RULES.dt, bots.careful(s5));
    }
    expect(s5.endlessWave).toBeGreaterThan(waveBefore);
    expect(s5.waveMultiplier).toBeGreaterThan(1);
    expect(s5.activeAnomaly).not.toBeNull();
  });

  it("applies & inherits all 4 heritable weird lineage mutations with live gameplay effects", () => {
    const sim = new HighlandFurySim(77, "croft_dawn");
    sim.skipToBeach();
    const founder = sim.cows.find((c) => COWS[c.kind].generation === 1)!;
    const calf = sim.cows.find((c) => COWS[c.kind].generation === 2)!;

    // 1. Braided Show-Bangs multiplies Fair Value by 1.5x and inherits to a brushed Gen 2 calf!
    calf.groomed = 0.5;
    const baseFair = founder.fairValue;
    expect(sim.grantMutation(founder, "braidedBangs")).toBe(true);
    expect(founder.fairValue).toBeGreaterThanOrEqual(Math.round(baseFair * 1.4));
    expect(calf.mutations).toContain("braidedBangs");

    // 2. Cloud-Fluff Levitator smoothly hovers cow cleanly above the turf!
    const cloudCow = sim.cows[1]!;
    expect(sim.grantMutation(cloudCow, "cloudLevitator")).toBe(true);
    for (let i = 0; i < 25; i++) sim.step(RULES.dt, {});
    expect(cloudCow.hoverY).toBeGreaterThan(0.25);

    // 3. Static Puffball Coat zaps nearby mowers with wool-lightning!
    const staticCow = sim.cows[2]!;
    expect(sim.grantMutation(staticCow, "staticPuffball")).toBe(true);
    staticCow.zapCooldown = 0;
    const mower = sim.mowers[0]!;
    mower.x = staticCow.x + 1.4;
    mower.z = staticCow.z;
    mower.knockTimer = 0;
    mower.hp = 2;
    sim.drainEvents();
    sim.step(RULES.dt, {});
    const zapEvents = sim.drainEvents();
    expect(zapEvents.some((e) => e.type === "staticZap")).toBe(true);
    expect(sim.staticZapsFired).toBeGreaterThanOrEqual(1);

    // 4. Kelp-Crowned Mystic magnetizes nearby coastal treats toward the cow!
    const kelpCow = sim.cows[3]!;
    expect(sim.grantMutation(kelpCow, "kelpCrown")).toBe(true);
    sim.foods.push({ id: 7777, kind: "kelpBun", x: kelpCow.x + 3.2, z: kelpCow.z, age: 0, targetedByGullId: null });
    const startDist = Math.abs(sim.foods[sim.foods.length - 1]!.x - kelpCow.x);
    for (let i = 0; i < 30; i++) sim.step(RULES.dt, {});
    const treat = sim.foods.find((f) => f.id === 7777);
    if (treat) {
      expect(Math.abs(treat.x - kelpCow.x)).toBeLessThan(startDist);
    }
    expect(MUTATION_KINDS).toHaveLength(4);
    expect(MUTATIONS.braidedBangs.fairMultiplier).toBe(1.5);
  });

  it("swaps all 3 weird tactile brushes (1/2/3) and feeds coastal treats including Glowing Barnacle Truffle calf blooms", () => {
    const sim = new HighlandFurySim(88, "coastal_pasture");
    expect(sim.player.activeBrush).toBe("oakBoar");

    // Hotkey 2 -> Amber Static Comb supercharges Static Puffball halos
    sim.step(RULES.dt, { brushSlot: 2 });
    expect(sim.player.activeBrush).toBe("amberStatic");
    const c0 = sim.cows[0]!;
    sim.grantMutation(c0, "staticPuffball");
    sim.player.x = c0.x;
    sim.player.z = c0.z - 1.3;
    sim.player.yaw = 0;
    sim.step(RULES.dt, { brush: true });
    expect(c0.staticChargeTimer).toBeGreaterThan(2);

    // Hotkey 3 -> Driftwood Kelp-Whisk detangles multiple nearby cows in one wide sweep!
    sim.step(RULES.dt, { brushSlot: 3 });
    expect(sim.player.activeBrush).toBe("driftwoodKelp");
    expect(BRUSHES.driftwoodKelp.wideSweepRadius).toBeGreaterThan(3);
    const c1 = sim.cows[1]!;
    c1.x = c0.x + 2.0;
    c1.z = c0.z;
    const c1GroomBefore = c1.groomed;
    for (let i = 0; i < 32; i++) sim.step(RULES.dt, {});
    sim.step(RULES.dt, { brush: true });
    expect(c1.groomed).toBeGreaterThan(c1GroomBefore);

    // Feed Fizzing Heather Berry -> Rage Charge Anger boost!
    const angerBefore = sim.player.anger;
    sim.player.carryingFood = ["heatherBerry"];
    sim.step(RULES.dt, { interact: true });
    expect(sim.player.anger).toBeGreaterThan(angerBefore);

    // Feed Glowing Barnacle Truffle -> spawns a bonus Gen 3 mutated lineage bloom calf!
    const cowsBefore = sim.cows.length;
    sim.player.carryingFood = ["barnacleTruffle"];
    sim.step(RULES.dt, { interact: true });
    const bloomEv = sim.drainEvents().find((e) => e.type === "calfBloom");
    expect(bloomEv).toBeDefined();
    expect(sim.cows.length).toBe(cowsBefore + 1);
    expect(sim.cows[sim.cows.length - 1]!.isBloomCalf).toBe(true);
  });

  it("fires Synchronized Herd Moo Shockwave when 3+ cows are brushed, blasting hazards and snapping Judge-o-Matic boss springs", () => {
    const sim = new HighlandFurySim(99, "fair_championship");
    expect(sim.chapter).toBe("boss_battle");
    expect(sim.judgeBoss.active).toBe(true);
    expect(sim.judgeBoss.springs).toBe(JUDGE_BOSS.maxSprings);

    // Brush 3+ cows above threshold so Herd Moo Shockwave becomes ready
    for (let i = 0; i < 4; i++) {
      sim.cows[i]!.groomed = 0.85;
    }
    expect(sim.mooShockwaveReady).toBe(true);

    // Position player & boss in shockwave range + Braided Show-Bangs cow nearby to dazzle!
    sim.grantMutation(sim.cows[0]!, "braidedBangs");
    sim.cows[0]!.x = sim.judgeBoss.x + 2.5;
    sim.cows[0]!.z = sim.judgeBoss.z;
    sim.player.x = sim.judgeBoss.x;
    sim.player.z = sim.judgeBoss.z - 3.0;
    const springsBefore = sim.judgeBoss.springs;

    sim.step(RULES.dt, { mooShockwave: true });
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === "mooShockwave")).toBe(true);
    expect(evs.some((e) => e.type === "bossSpringBreak")).toBe(true);
    expect(sim.cows[0]!.mooChorusTimer).toBeGreaterThan(0.5);
    expect(sim.judgeBoss.springs).toBeLessThan(springsBefore);
    expect(sim.mooShockwavesFired).toBe(1);

    // Verify carefulBot can defeat Lord Archibald's Judge-o-Matic Carriage & win Stage 4!
    for (let i = 0; i < 60 * 190 && !sim.over; i++) {
      sim.step(RULES.dt, bots.careful(sim));
    }
    expect(sim.judgeBoss.defeated).toBe(true);
    expect(sim.over).toBe("win");
  });
});
