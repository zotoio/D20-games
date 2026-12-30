import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { coatGradeOf } from "../src/content/cows.ts";
import { fairJudgeVerdict, glamourLabel, glamourTierOf } from "../src/content/glamour.ts";
import { RULES } from "../src/content/rules.ts";
import { FINAL_WAVE_BURSTS } from "../src/content/waves.ts";
import { HighlandFurySim } from "../src/game/sim.ts";
import { GuidanceDirector } from "@demos/guidance";
import { HIGHLAND_MECHANICS, type HighlandGuidanceCtx } from "../src/ui/guidance-registry.ts";
import { loadSave, persistLineage, writeSave } from "../src/app/storage.ts";

describe("consolidated cow-game mechanics", () => {
  it("maps Show-Fluffed to coastal shades and Golden Fleece to a show-ring crown", () => {
    expect(glamourTierOf(0.2)).toBe("none");
    expect(coatGradeOf(0.7)).toBe("Show-Fluffed");
    expect(glamourTierOf(0.7)).toBe("shades");
    expect(glamourTierOf(0.92)).toBe("crown");
    expect(glamourLabel("shades")).toBe("Coastal Shades");
    expect(glamourLabel("crown")).toBe("Show-Ring Crown");
  });

  it("emits a glamour event and raises puff scale as cows are brushed and anger rises", () => {
    const sim = new HighlandFurySim(21, "croft_dawn");
    const cow = sim.cows[0]!;
    cow.groomed = 0.4;
    sim.brushCowById(cow.id);
    const events = sim.drainEvents();
    expect(cow.glamourTier).toBe("shades");
    expect(events.some((ev) => ev.type === "glamour" && ev.glamourTier === "shades")).toBe(true);

    sim.player.anger = RULES.maxAnger;
    for (let i = 0; i < 30; i++) sim.step(RULES.dt, {});
    expect(sim.player.puffScale).toBeGreaterThan(1.05);
    expect(cow.puffScale).toBeGreaterThan(1.02);
  });

  it("restores inherited grooming and friendliness from a saved lineage", () => {
    const first = new HighlandFurySim(9, "croft_dawn");
    const founder = first.cows[0]!;
    founder.groomed = 0.88;
    founder.friendliness = 90;
    const saved = first.exportLineage();
    const next = new HighlandFurySim(9, "croft_dawn", saved);
    const restored = next.cows.find((c) => c.kind === founder.kind)!;
    expect(restored.groomed).toBeGreaterThan(0.5);
    expect(restored.friendliness).toBeGreaterThan(60);
  });

  it("writes a witty judge verdict from crowned cows and herd value", () => {
    expect(
      fairJudgeVerdict({
        herdValue: 240,
        crownedCows: 2,
        shadedCows: 2,
        mutations: 0,
        mooShockwaves: 0,
      }),
    ).toContain("Best in Pasture");
    const sim = new HighlandFurySim(4, "croft_dawn");
    expect(sim.judgeVerdict.startsWith("Judge's Verdict:")).toBe(true);
  });

  it("uses a data-driven final-wave burst table", () => {
    expect(FINAL_WAVE_BURSTS.length).toBeGreaterThanOrEqual(2);
    expect(FINAL_WAVE_BURSTS[0]?.delaySec).toBe(0);
    expect(FINAL_WAVE_BURSTS[1]?.delaySec).toBeGreaterThan(0);
  });

  it("persists lineage through the Zod save schema", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };
    const sim = new HighlandFurySim(3, "croft_dawn");
    const save = persistLineage(loadSave(storage), sim.exportLineage());
    writeSave(save, storage);
    expect(loadSave(storage).lineage.length).toBe(sim.cows.filter((c) => !c.isBloomCalf).length);
  });
});

describe("consolidated show-how triggers", () => {
  it("unlocks glamour, groom groove, and fluff puff from real sim state", () => {
    const sim = new HighlandFurySim(1977, "croft_dawn");
    const director = new GuidanceDirector<HighlandGuidanceCtx>({
      gameId: "highland-fury-consolidation",
      mechanics: HIGHLAND_MECHANICS,
    });
    const ctx = (extra: Partial<HighlandGuidanceCtx> = {}): HighlandGuidanceCtx => ({
      sim,
      showLineage: false,
      unlockedStageIndex: 0,
      movedDistance: 2,
      lookedDelta: 1,
      calmSeconds: 0,
      ...extra,
    });

    director.update(ctx(), 0.1);
    const cow = sim.cows[0]!;
    sim.brushCowById(cow.id);
    for (const ev of sim.drainEvents()) director.notify({ type: ev.type }, ctx());
    director.update(ctx(), 0.1);
    expect(director.getProgress("groom_groove").unlocked).toBe(true);

    cow.groomed = 0.7;
    cow.glamourTier = "shades";
    director.update(ctx(), 0.1);
    expect(director.getProgress("glamour_tiers").unlocked).toBe(true);

    sim.player.anger = 24;
    sim.player.puffScale = 1.08;
    director.update(ctx(), 0.1);
    expect(director.getProgress("fluff_puff").unlocked).toBe(true);
  });

  it("keeps shades, crown, and bandana visible after the wool-felt GLB hides the procedural body", () => {
    const src = readFileSync(path.resolve(import.meta.dirname, "../src/render/highland-cow.ts"), "utf8");
    expect(src).toContain("rig.scaleGroup.add(rig.shadesGroup)");
    expect(src).toContain("rig.scaleGroup.add(rig.crownGroup)");
    expect(src).toContain("rig.scaleGroup.add(rig.bandana)");
  });
});
