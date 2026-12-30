import { SeededRng } from "@demos/core";
import { describe, expect, it } from "vitest";
import { MECHANIC_IDS, MECHANICS, SCENE_ORDER } from "../src/content/index.ts";
import { MECHANIC_REGISTRY, createInitialNarrativeState, emptyInput } from "../src/world/index.ts";

describe("five night-house stages", () => {
  it("registers five stages in exact scene order", () => {
    expect(MECHANIC_IDS).toHaveLength(5);
    expect(SCENE_ORDER).toEqual(["unquiet_bed", "crowded_table", "dark_hall", "storm_pane", "open_door"]);
    expect(Object.keys(MECHANIC_REGISTRY)).toHaveLength(5);
  });

  for (const id of SCENE_ORDER) {
    it(`simulates stage #${MECHANICS[id].number} (${id}) to completion`, () => {
      const state = createInitialNarrativeState(1984);
      const sim = MECHANIC_REGISTRY[id](new SeededRng(101), state);
      const cues: string[] = [];
      sim.step(1 / 60, emptyInput(), (c) => cues.push(c));
      sim.driveForStance("honest", (c) => cues.push(c));
      sim.step(1 / 60, emptyInput(), (c) => cues.push(c));
      const snap = sim.snapshot();

      expect(snap.id).toBe(id);
      expect(snap.readyToResolve).toBe(true);
      expect(snap.chapterComplete).toBe(true);
      expect(snap.primitives.length).toBeGreaterThan(0);
      expect(snap.liveDialogue.length).toBeGreaterThan(0);
      expect(snap.meters.length).toBeGreaterThan(0);
      expect(cues.length).toBeGreaterThan(0);
    });
  }
});
