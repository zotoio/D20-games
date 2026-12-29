import { SeededRng } from "@demos/core";
import { describe, expect, it } from "vitest";
import { MECHANIC_IDS, MECHANICS, SCENE_ORDER } from "../src/content/index.ts";
import {
  MECHANIC_REGISTRY,
  createInitialNarrativeState,
  emptyInput,
} from "../src/world/index.ts";

describe("all 19 tactile mechanics", () => {
  it("registers all 19 mechanics across 5 acts in exact scene order", () => {
    expect(MECHANIC_IDS).toHaveLength(19);
    expect(SCENE_ORDER).toHaveLength(19);
    expect(Object.keys(MECHANIC_REGISTRY)).toHaveLength(19);
  });

  for (const id of SCENE_ORDER) {
    it(`simulates mechanic #${MECHANICS[id].number} (${id}) cleanly for both stances`, () => {
      const state = createInitialNarrativeState(1984);
      const factory = MECHANIC_REGISTRY[id];

      // Honest / reconciled stance
      const simHonest = factory(new SeededRng(101), state);
      const cuesHonest: string[] = [];
      simHonest.step(1 / 60, emptyInput(), (c) => cuesHonest.push(c));
      simHonest.driveForStance("honest", (c) => cuesHonest.push(c));
      simHonest.step(1 / 60, emptyInput(), (c) => cuesHonest.push(c));
      const snapHonest = simHonest.snapshot();

      expect(snapHonest.id).toBe(id);
      expect(snapHonest.readyToResolve).toBe(true);
      expect(snapHonest.primitives.length).toBeGreaterThan(0);
      expect(snapHonest.liveDialogue.length).toBeGreaterThan(0);
      expect(snapHonest.meters.length).toBeGreaterThan(0);
      expect(cuesHonest.length).toBeGreaterThan(0);

      // Avoidant / alternate stance (for mechanics with multiple choices)
      if (MECHANICS[id].effects.length > 1) {
        const simAlt = factory(new SeededRng(101), state);
        const cuesAlt: string[] = [];
        simAlt.driveForStance("avoidant", (c) => cuesAlt.push(c));
        simAlt.step(1 / 60, emptyInput(), (c) => cuesAlt.push(c));
        const snapAlt = simAlt.snapshot();

        expect(snapAlt.readyToResolve).toBe(true);
        expect(snapAlt.suggestedChoiceId).not.toBe(snapHonest.suggestedChoiceId);
      }
    });
  }
});
