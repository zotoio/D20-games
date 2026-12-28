import { describe, expect, it } from "vitest";
import { ENDING_IDS, MECHANICS, SCENE_ORDER } from "../src/content/index.ts";
import { QuietHoursSession, createInitialNarrativeState } from "../src/world/index.ts";

function runPlaythrough(branch: "shared_harbour" | "honest_morning" | "borrowed_loop" | "quiet_fracture") {
  const session = new QuietHoursSession(createInitialNarrativeState(1984));
  for (const id of SCENE_ORDER) {
    expect(session.state.currentSceneId).toBe(id);
    const meta = MECHANICS[id];
    const stance = branch === "shared_harbour" || branch === "honest_morning" ? "honest" : "avoidant";
    if (branch === "quiet_fracture" && id === "borrowed_hours") {
      session.invokeAction("answer_guarded", () => {});
      session.invokeAction("answer_guarded", () => {});
      session.invokeAction("answer_guarded", () => {});
    } else {
      session.scene.driveForStance(stance, () => {});
    }
    let choice = meta.effects[0]!.id;

    if (branch === "honest_morning") {
      if (
        id === "booked_floor" ||
        id === "split_shift" ||
        id === "drifting_stop" ||
        id === "choir_of_machines" ||
        id === "misheard_street" ||
        id === "wrong_lyric_weather" ||
        id === "peeled_number" ||
        id === "salt_and_silence" ||
        id === "tide_ledger" ||
        id === "unreliable_lighthouse" ||
        id === "borrowed_hours" ||
        id === "local_gravity_garden"
      ) {
        choice = meta.effects[0]!.id;
      } else {
        choice = meta.effects[1]?.id ?? meta.effects[0]!.id;
      }
    } else if (branch === "borrowed_loop") {
      if (id === "borrowed_hours") {
        session.invokeAction("rewind_15m", () => {});
        session.invokeAction("rewind_15m", () => {});
        session.invokeAction("rewind_15m", () => {});
        choice = "rewind_until_safe";
      } else {
        choice = meta.effects[1]?.id ?? meta.effects[0]!.id;
      }
    } else if (branch === "quiet_fracture") {
      if (id === "split_shift") choice = "keep_split";
      else if (id === "borrowed_hours") choice = "leave_words_unfinished";
      else if (
        id === "booked_floor" ||
        id === "drifting_stop" ||
        id === "peeled_number" ||
        id === "salt_and_silence" ||
        id === "tide_ledger" ||
        id === "unreliable_lighthouse"
      ) {
        choice = meta.effects[0]!.id;
      } else {
        choice = meta.effects[1]?.id ?? meta.effects[0]!.id;
      }
    }

    session.commitChoice(choice);
  }
  return session.state;
}

describe("end-to-end 5-act playthroughs & all 4 distinct endings", () => {
  for (const ending of ENDING_IDS) {
    it(`reaches ending "${ending}" deterministically across all 19 scenes`, () => {
      const finalState = runPlaythrough(ending);
      expect(finalState.activeEnding).toBe(ending);
      expect(finalState.unlockedEndings).toContain(ending);
      expect(Object.keys(finalState.sceneOutcomes)).toHaveLength(19);
      expect(finalState.journalEntries).toHaveLength(19);

      if (ending === "shared_harbour") {
        expect(finalState.halvesReunited).toBe(true);
        expect(finalState.truthsSpoken).toBeGreaterThanOrEqual(7);
        expect(finalState.debtsSettled).toBeGreaterThanOrEqual(5);
        expect(finalState.roomsRemembered.length).toBeGreaterThanOrEqual(2);
      } else if (ending === "honest_morning") {
        expect(finalState.halvesReunited).toBe(true);
        expect(finalState.truthsSpoken).toBeGreaterThanOrEqual(5);
        expect(finalState.roomsRemembered.length).toBeLessThan(2);
      } else if (ending === "borrowed_loop") {
        expect(finalState.hoursBorrowed).toBeGreaterThanOrEqual(4);
        expect(finalState.npcMemories.nora?.rewindsWitnessed).toBeGreaterThanOrEqual(3);
      } else if (ending === "quiet_fracture") {
        expect(finalState.halvesReunited).toBe(false);
        expect(finalState.hoursBorrowed).toBeLessThan(4);
      }
    });
  }

  it("preserves unlocked endings across chapter replay and replaces per-scene deltas without inflation", () => {
    const session = new QuietHoursSession(createInitialNarrativeState(1984));
    session.commitChoice("honest_gaps");
    const afterFirst = session.state.truthsSpoken;
    session.jumpToScene("booked_floor");
    session.commitChoice("honest_gaps");
    expect(session.state.truthsSpoken).toBe(afterFirst);
  });
});
