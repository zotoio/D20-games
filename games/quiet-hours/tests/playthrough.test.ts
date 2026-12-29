import { describe, expect, it } from "vitest";
import { MECHANICS, SCENE_ORDER } from "../src/content/index.ts";
import { QuietHoursSession, createInitialNarrativeState } from "../src/world/index.ts";

describe("end-to-end night-house playthrough", () => {
  it("reaches dawn after completing all five stages", () => {
    const session = new QuietHoursSession(createInitialNarrativeState(1984));
    for (const id of SCENE_ORDER) {
      expect(session.state.currentSceneId).toBe(id);
      session.scene.driveForStance("honest", () => {});
      expect(session.snapshot().chapterComplete).toBe(true);
      session.commitChoice(MECHANICS[id].effects[0]!.id);
    }
    expect(session.state.activeEnding).toBe("dawn");
    expect(session.state.unlockedEndings).toContain("dawn");
    expect(Object.keys(session.state.sceneOutcomes)).toHaveLength(5);
    expect(session.state.journalEntries).toHaveLength(5);
  });

  it("preserves dawn across chapter replay without inflating truths", () => {
    const session = new QuietHoursSession(createInitialNarrativeState(1984));
    session.scene.driveForStance("honest", () => {});
    session.commitChoice("continue");
    const afterFirst = session.state.truthsSpoken;
    session.jumpToScene("unquiet_bed");
    session.scene.driveForStance("honest", () => {});
    session.commitChoice("continue");
    expect(session.state.truthsSpoken).toBe(afterFirst);
  });
});
