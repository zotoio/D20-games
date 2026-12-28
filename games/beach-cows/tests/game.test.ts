import { describe, expect, it } from "vitest";
import { loadSave, writeSave } from "../src/app/storage.ts";
import { COW_KINDS } from "../src/content/cows.ts";
import { FOODS, TIDE_FOOD_KINDS } from "../src/content/foods.ts";
import { RIVAL_KINDS, RIVALS } from "../src/content/rivals.ts";
import { DEFAULT_SAVE, RULES } from "../src/content/rules.ts";
import { bots } from "../src/game/bots.ts";
import { createSim } from "../src/game/sim.ts";

const DT = RULES.fixedStepSeconds;

describe("Beach Cows simulation", () => {
  it("is deterministic for the same seed", () => {
    const a = createSim(17);
    const b = createSim(17);
    for (let i = 0; i < 600; i++) {
      a.step(DT, bots.careful(a));
      b.step(DT, bots.careful(b));
    }
    expect(a.score).toBe(b.score);
    expect(a.playerFeeds).toBe(b.playerFeeds);
    expect(a.player.x).toBeCloseTo(b.player.x, 8);
    expect(a.player.z).toBeCloseTo(b.player.z, 8);
    expect(a.cows.map((c) => c.hunger)).toEqual(b.cows.map((c) => c.hunger));
  });

  it("starts with 3 cows, 2 competing farmers, 3 seagulls, and both seaweed and land food", () => {
    const sim = createSim(1);
    expect(sim.cows).toHaveLength(COW_KINDS.length);
    expect(sim.cows).toHaveLength(3);
    expect(sim.rivals).toHaveLength(RIVAL_KINDS.length);
    expect(sim.seagulls).toHaveLength(RULES.seagullCount);
    expect(sim.foods.some((f) => FOODS[f.kind].washRisk)).toBe(true);
    expect(sim.foods.some((f) => !FOODS[f.kind].washRisk)).toBe(true);
  });

  it("washes uncollected wash-risk food away when the tide surges in", () => {
    const sim = createSim(3);
    const tideKind = TIDE_FOOD_KINDS[0]!;
    sim.foods.push({ id: 999, kind: tideKind, x: 0, z: RULES.shoreMaxZ - 0.8, age: 0, targetedByGullId: null });
    let washed = false;
    for (let i = 0; i < RULES.tideCycleSeconds * 60; i++) {
      sim.step(DT, bots.idle(sim));
      if (sim.drainEvents().some((e) => e.type === "tideWash")) {
        washed = true;
        break;
      }
    }
    expect(washed).toBe(true);
    expect(sim.tideWashes).toBeGreaterThan(0);
  });

  it("has defensive cows chase swooping seagulls away and award a chase bonus", () => {
    const sim = createSim(5);
    const cow = sim.cows[0]!;
    const gull = sim.seagulls[0]!;
    const food = sim.foods[0]!;
    // Place a swooping gull right next to a cow over a food item.
    food.x = cow.x + 2.8;
    food.z = cow.z;
    food.targetedByGullId = gull.id;
    gull.state = "grab";
    gull.targetFoodId = food.id;
    gull.x = food.x;
    gull.z = food.z;
    gull.y = 0.65;
    gull.grabTimer = 1.5;

    let chased = false;
    for (let i = 0; i < 120; i++) {
      sim.step(DT, bots.idle(sim));
      if (sim.drainEvents().some((e) => e.type === "cowChase")) {
        chased = true;
        break;
      }
    }
    expect(chased).toBe(true);
    expect(sim.cowChases).toBeGreaterThan(0);
    expect(gull.state).toBe("flee");
  });

  it("has competing farmers telegraph clearly before firing and knock back an unmoving player", () => {
    const sim = createSim(9);
    const rival = sim.rivals[0]!;
    const def = RIVALS[rival.kind];
    // Advance past initial grace window.
    sim.elapsed = RULES.firstShotgunGraceSeconds + 1;
    rival.reloadTimer = 0;
    rival.x = 0;
    rival.z = -3;
    sim.player.x = 0;
    sim.player.z = 1;

    let warnedAt = -1;
    let blastedAt = -1;
    let playerHit = false;
    for (let i = 0; i < 120; i++) {
      sim.step(DT, bots.idle(sim));
      for (const ev of sim.drainEvents()) {
        if (ev.type === "shotgunWarn" && warnedAt < 0) warnedAt = i * DT;
        if (ev.type === "shotgunBlast" && blastedAt < 0) blastedAt = i * DT;
        if (ev.type === "playerHit") playerHit = true;
      }
      if (blastedAt >= 0) break;
    }
    expect(warnedAt).toBeGreaterThanOrEqual(0);
    expect(blastedAt - warnedAt).toBeGreaterThanOrEqual(def.telegraphSeconds - 0.05);
    expect(playerHit).toBe(true);
    expect(sim.player.hearts).toBe(RULES.playerMaxHearts - 1);
  });

  it("lets an attentive player sidestep/dash cleanly out of a rival shotgun telegraph", () => {
    const sim = createSim(11);
    const rival = sim.rivals[0]!;
    sim.elapsed = RULES.firstShotgunGraceSeconds + 1;
    rival.reloadTimer = 0;
    rival.x = 0;
    rival.z = -3;
    sim.player.x = 0;
    sim.player.z = 1;

    let blasted = false;
    let hit = false;
    for (let i = 0; i < 120; i++) {
      sim.step(DT, bots.careful(sim));
      for (const ev of sim.drainEvents()) {
        if (ev.type === "shotgunBlast") blasted = true;
        if (ev.type === "playerHit") hit = true;
      }
      if (blasted) break;
    }
    expect(blasted).toBe(true);
    expect(hit).toBe(false);
    expect(sim.player.hearts).toBe(RULES.playerMaxHearts);
  });

  it("loses when standing idle and wins when playing carefully", () => {
    const idleSim = createSim(7);
    while (!idleSim.over && idleSim.elapsed < 120) idleSim.step(DT, bots.idle(idleSim));
    expect(idleSim.over).toBe("lose");

    const carefulSim = createSim(7);
    while (!carefulSim.over && carefulSim.elapsed < 120) carefulSim.step(DT, bots.careful(carefulSim));
    expect(carefulSim.over).toBe("win");
    expect(carefulSim.playerFeeds).toBeGreaterThanOrEqual(RULES.minFeedsToWin);
  });

  it("validates persisted save data through a strict Zod schema", () => {
    const map = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    writeSave({ version: 1, bestScore: 420, muted: true, reducedMotion: false }, fakeStorage);
    expect(loadSave(fakeStorage)).toEqual({ version: 1, bestScore: 420, muted: true, reducedMotion: false });

    // Corrupt or extra fields must be rejected cleanly back to defaults.
    map.set("beach-cows:v1:save", JSON.stringify({ version: 1, bestScore: 999, muted: false, reducedMotion: false, extra: "bad" }));
    expect(loadSave(fakeStorage)).toEqual(DEFAULT_SAVE);
  });
});
