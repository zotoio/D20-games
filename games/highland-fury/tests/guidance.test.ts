import { GuidanceDirector, type StorageLike } from "@demos/guidance";
import { describe, expect, it } from "vitest";
import { BRUSH_KINDS, MUTATION_KINDS } from "../src/content/weird.ts";
import { HighlandFurySim } from "../src/game/sim.ts";
import {
  HIGHLAND_MECHANIC_IDS,
  HIGHLAND_MECHANICS,
  resolveGuidanceWorldTarget,
  type HighlandGuidanceCtx,
} from "../src/ui/guidance-registry.ts";

class MemStorage implements StorageLike {
  readonly data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

function makeCtx(sim: HighlandFurySim, extra: Partial<HighlandGuidanceCtx> = {}): HighlandGuidanceCtx {
  return {
    sim,
    showLineage: false,
    unlockedStageIndex: 0,
    movedDistance: 0,
    lookedDelta: 0,
    calmSeconds: 0,
    ...extra,
  };
}

describe("Highland Fury guidance integration", () => {
  it("registers every core mechanic, mutation, boss, anomaly, golden bell & endless mode with unique ids and triggers", () => {
    const ids = new Set(HIGHLAND_MECHANIC_IDS);
    expect(ids.size).toBe(HIGHLAND_MECHANICS.length);

    const required = [
      "move_look",
      "brush_cow",
      "carry_forage",
      "feed_cow",
      "weird_brushes",
      "dodge_dash",
      "calm_focus",
      "plant_seeds",
      "rage_charge",
      "lineage_panel",
      "coastal_treats",
      "mutation_static",
      "mutation_kelp",
      "mutation_braided",
      "mutation_cloud",
      "herd_moo_shockwave",
      "bellow_lure",
      "rival_farmers",
      "brass_contraptions",
      "weird_anomalies",
      "judge_boss",
      "golden_bell",
      "endless_weird",
      "glamour_tiers",
      "groom_groove",
      "fluff_puff",
    ];
    for (const id of required) {
      expect(ids.has(id)).toBe(true);
    }

    for (const m of HIGHLAND_MECHANICS) {
      expect(m.title.length).toBeGreaterThan(2);
      expect(m.verb.length).toBeGreaterThan(1);
      expect(m.steps.length).toBeGreaterThan(0);
      expect(m.controls).toBeTruthy();
      expect(typeof m.steps[0]?.glyph).toBe("object");
    }
  });

  it("advances move_look and brush_cow on real sim actions and resolves 3D world highlight targets", () => {
    const sim = new HighlandFurySim(1977, "croft_dawn");
    const director = new GuidanceDirector<HighlandGuidanceCtx>({
      gameId: "highland-fury-test",
      storage: new MemStorage(),
      mechanics: HIGHLAND_MECHANICS,
    });

    director.update(makeCtx(sim), 0.1);
    expect(director.getActiveGuide()?.mechanic.id).toBe("move_look");
    expect(resolveGuidanceWorldTarget(director.getActiveGuide(), sim)).not.toBeNull();

    // Real movement advances step 0 -> step 1, then real look completes move_look and promotes brush_cow
    director.update(makeCtx(sim, { movedDistance: 2.0, lookedDelta: 0 }), 0.1);
    expect(director.getActiveGuide()?.mechanic.id).toBe("move_look");
    expect(director.getActiveGuide()?.stepIndex).toBe(1);
    director.update(makeCtx(sim, { movedDistance: 2.0, lookedDelta: 0.5 }), 0.1);
    expect(director.getStatus("move_look")).toBe("mastered");
    expect(director.getActiveGuide()?.mechanic.id).toBe("brush_cow");

    // Real brush stroke completes brush_cow and unlocks weird_brushes + carry_forage
    const cow = sim.cows[0]!;
    sim.brushCowById(cow.id);
    const events = sim.drainEvents();
    for (const ev of events) {
      director.notify({ type: ev.type }, makeCtx(sim, { movedDistance: 2.0, lookedDelta: 0.5 }));
    }
    director.update(makeCtx(sim, { movedDistance: 2.0, lookedDelta: 0.5 }), 0.1);
    expect(director.getStatus("brush_cow")).toBe("mastered");
    expect(director.getProgress("weird_brushes").unlocked).toBe(true);
    expect(director.getProgress("carry_forage").unlocked).toBe(true);
  });

  it("unlocks mutations, brush swaps, boss battle, anomalies, golden bell, and endless mode when triggered", () => {
    const sim = new HighlandFurySim(1977, "fair_championship");
    const director = new GuidanceDirector<HighlandGuidanceCtx>({
      gameId: "highland-fury-late",
      storage: new MemStorage(),
      mechanics: HIGHLAND_MECHANICS,
    });

    // Grant all 4 mutations onto Gen 1 founders (capacity 3 each) and confirm every mutation entry unlocks
    for (let i = 0; i < MUTATION_KINDS.length; i++) {
      sim.grantMutation(sim.cows[i % 2]!, MUTATION_KINDS[i]!);
    }
    sim.selectBrush(BRUSH_KINDS[1]!);
    director.update(makeCtx(sim, { unlockedStageIndex: 4 }), 0.1);

    expect(director.getProgress("judge_boss").unlocked).toBe(true);
    expect(director.getProgress("brass_contraptions").unlocked).toBe(true);
    expect(director.getProgress("weird_anomalies").unlocked).toBe(true);
    expect(director.getProgress("mutation_static").unlocked).toBe(true);
    expect(director.getProgress("mutation_kelp").unlocked).toBe(true);
    expect(director.getProgress("mutation_braided").unlocked).toBe(true);
    expect(director.getProgress("mutation_cloud").unlocked).toBe(true);
    expect(director.getProgress("endless_weird").unlocked).toBe(true);

    // Gate open unlocks Golden Bell escort
    sim.gateOpen = true;
    director.update(makeCtx(sim, { unlockedStageIndex: 4 }), 0.1);
    expect(director.getProgress("golden_bell").unlocked).toBe(true);
  });

  it("staggers simultaneous Stage 1 and first-brush unlocks strictly one-at-a-time in queue with no stacking", () => {
    const sim = new HighlandFurySim(1977, "croft_dawn");
    const director = new GuidanceDirector<HighlandGuidanceCtx>({
      gameId: "highland-fury-stagger",
      storage: new MemStorage(),
      mechanics: HIGHLAND_MECHANICS,
    });

    const activeStarts: string[] = [];
    director.subscribe((ev) => {
      if (ev.reason === "start" && ev.mechanic) activeStarts.push(ev.mechanic.id);
    });

    // Tick 0 at Stage 1 start: move_look and brush_cow both unlock, ONLY move_look shows, brush_cow queues
    director.update(makeCtx(sim), 0.1);
    expect(director.getActiveGuide()?.mechanic.id).toBe("move_look");
    expect(director.getProgress("brush_cow").unlocked).toBe(true);
    expect(director.getQueuedIds()).toEqual(["brush_cow"]);
    expect(activeStarts).toEqual(["move_look"]);

    // Repeated ticks never stack or double-start queued mechanics
    director.update(makeCtx(sim), 0.1);
    director.update(makeCtx(sim), 0.1);
    expect(director.getActiveGuide()?.mechanic.id).toBe("move_look");
    expect(director.getQueuedIds()).toEqual(["brush_cow"]);
    expect(activeStarts).toEqual(["move_look"]);

    // Skip move_look -> brush_cow becomes the sole active guide
    expect(director.skip()).toBe(true);
    expect(director.getActiveGuide()?.mechanic.id).toBe("brush_cow");
    expect(director.getQueuedIds()).toEqual([]);

    // First brush completes brush_cow AND unlocks carry_forage + groom_groove + weird_brushes;
    // only carry_forage goes active and the rest queue cleanly behind it.
    const cow = sim.cows[0]!;
    sim.brushCowById(cow.id);
    for (const ev of sim.drainEvents()) {
      director.notify({ type: ev.type }, makeCtx(sim));
    }
    director.update(makeCtx(sim), 0.1);
    expect(director.getStatus("brush_cow")).toBe("mastered");
    expect(director.getProgress("carry_forage").unlocked).toBe(true);
    expect(director.getProgress("groom_groove").unlocked).toBe(true);
    expect(director.getProgress("weird_brushes").unlocked).toBe(true);
    expect(director.getActiveGuide()?.mechanic.id).toBe("carry_forage");
    expect(director.getQueuedIds()).toEqual(["groom_groove", "weird_brushes"]);

    // Skipping carry_forage promotes groom_groove, then weird_brushes, with no stacking
    expect(director.skip()).toBe(true);
    expect(director.getActiveGuide()?.mechanic.id).toBe("groom_groove");
    expect(director.getQueuedIds()).toEqual(["weird_brushes"]);
    expect(director.skip()).toBe(true);
    expect(director.getActiveGuide()?.mechanic.id).toBe("weird_brushes");
    expect(director.getQueuedIds()).toEqual([]);
  });
});
