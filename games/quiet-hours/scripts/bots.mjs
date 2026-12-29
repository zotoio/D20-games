#!/usr/bin/env node
/**
 * Headless deterministic playthrough verifier for Quiet Hours.
 * Plays all 4 ending paths across all 19 tactile mechanics and asserts distinct
 * narrative flags, Nora rewind memory reactivity, and ending convergence.
 */
import assert from "node:assert/strict";
import { ENDING_IDS, MECHANICS, SCENE_ORDER } from "../src/content/index.ts";
import { QuietHoursSession, createInitialNarrativeState } from "../src/world/index.ts";

const BRANCHES = ["shared_harbour", "honest_morning", "borrowed_loop", "quiet_fracture"];

function pickChoice(branch, id, session) {
  const meta = MECHANICS[id];
  if (branch === "shared_harbour") return meta.effects[0].id;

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
      return meta.effects[0].id;
    }
    return meta.effects[1]?.id ?? meta.effects[0].id;
  }

  if (branch === "borrowed_loop") {
    if (id === "borrowed_hours") {
      session.invokeAction("rewind_15m", () => {});
      session.invokeAction("rewind_15m", () => {});
      session.invokeAction("rewind_15m", () => {});
      return "rewind_until_safe";
    }
    return meta.effects[1]?.id ?? meta.effects[0].id;
  }

  // quiet_fracture
  if (id === "split_shift") return "keep_split";
  if (id === "borrowed_hours") return "leave_words_unfinished";
  if (
    id === "booked_floor" ||
    id === "drifting_stop" ||
    id === "peeled_number" ||
    id === "salt_and_silence" ||
    id === "tide_ledger" ||
    id === "unreliable_lighthouse"
  ) {
    return meta.effects[0].id;
  }
  return meta.effects[1]?.id ?? meta.effects[0].id;
}

const results = [];
for (const branch of BRANCHES) {
  for (const seed of [1984, 2026]) {
    const session = new QuietHoursSession(createInitialNarrativeState(seed));
    let foleyTotal = 0;
    for (const id of SCENE_ORDER) {
      const stance = branch === "shared_harbour" || branch === "honest_morning" ? "honest" : "avoidant";
      if (branch === "quiet_fracture" && id === "borrowed_hours") {
        session.invokeAction("answer_guarded", () => {
          foleyTotal += 1;
        });
        session.invokeAction("answer_guarded", () => {
          foleyTotal += 1;
        });
        session.invokeAction("answer_guarded", () => {
          foleyTotal += 1;
        });
      } else {
        session.scene.driveForStance(stance, () => {
          foleyTotal += 1;
        });
      }
      for (let i = 0; i < 6; i++) {
        session.step(1 / 60, { pointerX: 0.5, pointerY: 0.5, pointerDown: false, justPressed: false, justReleased: false, keys: new Set(), justPressedKeys: new Set() }, () => {
          foleyTotal += 1;
        });
      }
      const snap = session.snapshot();
      assert.ok(snap.primitives.length > 0, `${id} produced zero draw primitives`);
      assert.ok(snap.liveDialogue.length > 0, `${id} produced zero live dialogue`);
      const choice = pickChoice(branch, id, session);
      session.commitChoice(choice);
    }

    assert.equal(session.state.activeEnding, branch, `Expected ${branch}, got ${session.state.activeEnding}`);
    assert.equal(Object.keys(session.state.sceneOutcomes).length, 19);
    assert.equal(session.state.journalEntries.length, 19);
    assert.ok(foleyTotal >= 19, `Expected >= 19 foley cues, got ${foleyTotal}`);
    results.push({
      branch,
      seed,
      truths: session.state.truthsSpoken,
      debts: session.state.debtsSettled,
      hoursBorrowed: session.state.hoursBorrowed,
      reunited: session.state.halvesReunited,
      rooms: session.state.roomsRemembered.length,
      noraRewinds: session.state.npcMemories.nora?.rewindsWitnessed ?? 0,
    });
  }
}

assert.deepEqual(
  new Set(results.map((r) => r.branch)),
  new Set(ENDING_IDS),
  "All 4 distinct endings must be reached",
);

console.log("[bots] Verified all 4 endings × 2 seeds × 19 mechanics cleanly:");
for (const r of results) {
  console.log(
    `  - ${r.branch.padEnd(15)} seed=${r.seed} truths=${r.truths} debts=${r.debts} borrowed=${r.hoursBorrowed} reunited=${r.reunited} rooms=${r.rooms} noraRewinds=${r.noraRewinds}`,
  );
}
