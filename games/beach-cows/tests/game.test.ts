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
  it("is deterministic for the same seed on the beach contest", () => {
    const a = createSim(17, { skipIntro: true });
    const b = createSim(17, { skipIntro: true });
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

  it("starts the full story in the farmyard with three cows and breakfast food", () => {
    const sim = createSim(1);
    expect(sim.chapter).toBe("farm_feed");
    expect(sim.player.z).toBeLessThan(RULES.farmMaxZ);
    expect(sim.cows).toHaveLength(COW_KINDS.length);
    expect(sim.foods.length).toBeGreaterThan(0);
    expect(sim.rivals.every((r) => r.state === "hidden")).toBe(true);
  });

  it("starts skipped intro on the beach with rivals, seagulls, and mixed food", () => {
    const sim = createSim(1, { skipIntro: true });
    expect(sim.chapter).toBe("beach_play");
    expect(sim.cows).toHaveLength(3);
    expect(sim.rivals).toHaveLength(RIVAL_KINDS.length);
    expect(sim.seagulls).toHaveLength(RULES.seagullCount);
    expect(sim.foods.some((f) => FOODS[f.kind].washRisk)).toBe(true);
    expect(sim.foods.some((f) => !FOODS[f.kind].washRisk)).toBe(true);
  });

  it("washes uncollected wash-risk food away when the tide surges in", () => {
    const sim = createSim(3, { skipIntro: true });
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
    const sim = createSim(5, { skipIntro: true });
    const cow = sim.cows[0]!;
    const gull = sim.seagulls[0]!;
    const food = sim.foods[0]!;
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
    const sim = createSim(9, { skipIntro: true });
    const rival = sim.rivals[0]!;
    const def = RIVALS[rival.kind];
    sim.beachElapsed = RULES.firstShotgunGraceSeconds + 1;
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
      if (playerHit) break;
    }
    expect(warnedAt).toBeGreaterThanOrEqual(0);
    expect(blastedAt).toBeGreaterThan(warnedAt);
    expect(blastedAt - warnedAt).toBeGreaterThan(def.telegraphSeconds - 0.08);
    expect(playerHit).toBe(true);
    expect(sim.player.hearts).toBe(RULES.playerMaxHearts - 1);
  });

  it("opens the exit gate only after feeds, per-cow quota, and beating rival score", () => {
    const sim = createSim(11, { skipIntro: true });
    // Force objective state without waiting for a full bot round.
    for (const cow of sim.cows) {
      cow.playerFeeds = RULES.minFeedsPerCow;
      cow.hunger = 80;
    }
    sim.playerFeeds = RULES.minFeedsToWin;
    sim.score = 200;
    sim.rivalScore = 50;
    for (let i = 0; i < 5; i++) sim.step(DT, bots.idle(sim));
    expect(sim.gateOpen).toBe(true);
    expect(sim.chapter).toBe("gate_open");
  });

  it("wins by leading enough cows through the open gate", () => {
    const sim = createSim(13, { skipIntro: true });
    for (const cow of sim.cows) {
      cow.playerFeeds = RULES.minFeedsPerCow;
      cow.hunger = 90;
      cow.x = RULES.gateX;
      cow.z = RULES.gateZ;
      cow.state = "escort";
    }
    sim.playerFeeds = RULES.minFeedsToWin;
    sim.score = 220;
    sim.rivalScore = 40;
    sim.player.x = RULES.gateX;
    sim.player.z = RULES.gateZ;
    for (let i = 0; i < 10; i++) sim.step(DT, bots.idle(sim));
    expect(sim.chapter === "ending" || sim.over === "win").toBe(true);
    // Finish the short ending vignette.
    for (let i = 0; i < RULES.endingSeconds * 60 + 5; i++) {
      if (sim.over) break;
      sim.step(DT, bots.idle(sim));
    }
    expect(sim.over).toBe("win");
  });

  it("brushing a cow increases friendship, coat gloss, and value", () => {
    const sim = createSim(21, { skipIntro: true });
    const cow = sim.cows[0]!;
    const startFriend = cow.friendship;
    const startGloss = cow.gloss;
    const startValue = cow.value;
    sim.player.x = cow.x;
    sim.player.z = cow.z + 2.0;
    sim.player.yaw = 0; // looking -z toward the cow

    sim.step(DT, { x: 0, z: 0, dash: false, feed: false, brush: true });
    const events = sim.drainEvents();
    expect(events.some((e) => e.type === "brush")).toBe(true);
    expect(cow.friendship).toBeGreaterThan(startFriend);
    expect(cow.gloss).toBeGreaterThan(startGloss);
    expect(cow.value).toBeGreaterThan(startValue);
    expect(sim.brushStrokes).toBe(1);
    expect(sim.player.brushStrokeTimer).toBeGreaterThan(0);
  });

  it("breeds a higher-generation calf when two cows are friendly and fed, and persists lineage via Zod", () => {
    const sim = createSim(23, { skipIntro: true });
    sim.cows[0]!.friendship = 82;
    sim.cows[0]!.gloss = 0.78;
    sim.cows[0]!.hunger = 80;
    sim.cows[1]!.friendship = 79;
    sim.cows[1]!.gloss = 0.74;
    sim.cows[1]!.hunger = 80;
    sim.player.x = sim.cows[0]!.x;
    sim.player.z = sim.cows[0]!.z + 1.8;
    sim.player.yaw = 0;

    let calfEvent = false;
    for (let i = 0; i < 120; i++) {
      sim.step(DT, { x: 0, z: 0, dash: false, feed: false, brush: i === 0 });
      if (sim.drainEvents().some((e) => e.type === "calfBorn")) {
        calfEvent = true;
        break;
      }
    }
    expect(calfEvent).toBe(true);
    expect(sim.calvesBorn).toBeGreaterThanOrEqual(1);
    expect(sim.cows.some((c) => c.generation === 2 && c.isCalf)).toBe(true);

    // Persist and reload across rounds via strict Zod storage.
    const bag = new Map<string, string>();
    const storage = {
      getItem: (k: string) => bag.get(k) ?? null,
      setItem: (k: string, v: string) => {
        bag.set(k, v);
      },
    };
    const exported = sim.exportLineage();
    writeSave({ ...DEFAULT_SAVE, bestScore: 321, bestHerdValue: sim.herdValue, lineage: exported }, storage);
    const loaded = loadSave(storage);
    expect(loaded.bestScore).toBe(321);
    expect(loaded.lineage.length).toBeGreaterThanOrEqual(4);

    // Next round rehydrates the Gen 2 descendant into the active herd!
    const nextRound = createSim(24, { skipIntro: true, savedLineage: loaded.lineage });
    expect(nextRound.cows.some((c) => c.generation === 2)).toBe(true);
    expect(nextRound.herdValue).toBeGreaterThan(0);
  });
});
