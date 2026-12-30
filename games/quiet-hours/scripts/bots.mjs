#!/usr/bin/env node
/**
 * Headless deterministic playthrough verifier for Quiet Hours v2.
 * Completes all five night-house stages and asserts the dawn ending.
 */
import assert from "node:assert/strict";
import { MECHANICS, SCENE_ORDER } from "../src/content/index.ts";
import { QuietHoursSession, createInitialNarrativeState } from "../src/world/index.ts";

for (const seed of [1984, 2026]) {
  const session = new QuietHoursSession(createInitialNarrativeState(seed));
  let foleyTotal = 0;
  for (const id of SCENE_ORDER) {
    session.scene.driveForStance("honest", () => {
      foleyTotal += 1;
    });
    const snap = session.snapshot();
    assert.ok(snap.primitives.length > 0, `${id} produced zero draw primitives`);
    assert.ok(snap.chapterComplete, `${id} did not complete`);
    session.commitChoice(MECHANICS[id].effects[0].id);
  }
  assert.equal(session.state.activeEnding, "dawn");
  assert.equal(Object.keys(session.state.sceneOutcomes).length, 5);
  assert.equal(session.state.journalEntries.length, 5);
  assert.ok(foleyTotal >= 5, `Expected >= 5 foley cues, got ${foleyTotal}`);
  console.log(`[bots] seed=${seed} dawn truths=${session.state.truthsSpoken}`);
}

console.log("[bots] Verified five-stage night playthrough to dawn.");
