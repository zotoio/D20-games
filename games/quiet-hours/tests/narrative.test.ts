import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BANNED_CLICHE_PATTERNS,
  BORROWED_BEATS,
  collectAllNarrativeStrings,
  getNoraBeatOpening,
  getNoraBeatReply,
  renderDialogueScriptMarkdown,
} from "../src/narrative/index.ts";
import {
  QuietHoursSession,
  createInitialNarrativeState,
  safeParseNarrativeState,
  safeParseSettings,
} from "../src/world/index.ts";

const root = path.resolve(import.meta.dirname, "..");

describe("narrative & editorial craft", () => {
  it("contains zero therapy-speak or clinical clichés across every line of dialogue, prose, journal, and endings", () => {
    const entries = collectAllNarrativeStrings();
    expect(entries.length).toBeGreaterThan(150);
    const hits: string[] = [];
    for (const entry of entries) {
      for (const rule of BANNED_CLICHE_PATTERNS) {
        if (rule.pattern.test(entry.text)) {
          hits.push(`${entry.source} matched [${rule.label}]: ${entry.text}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("keeps DIALOGUE_SCRIPT.md 100% synchronized with src/narrative/", () => {
    const onDisk = readFileSync(path.join(root, "DIALOGUE_SCRIPT.md"), "utf8");
    expect(onDisk).toBe(renderDialogueScriptMarkdown());
  });

  it("mutates Nora's dialogue in Borrowed Hours when Mara rewinds and records rewinds in npcMemories", () => {
    const beat0 = BORROWED_BEATS[0]!;
    const pass0 = getNoraBeatOpening(beat0, 0);
    const pass1 = getNoraBeatOpening(beat0, 1);
    const pass2 = getNoraBeatOpening(beat0, 2);
    const pass3 = getNoraBeatOpening(beat0, 3);
    expect(new Set([pass0, pass1, pass2, pass3]).size).toBe(4);

    const opt = beat0.options[0];
    expect(getNoraBeatReply(opt, 0)).not.toBe(getNoraBeatReply(opt, 1));
    expect(getNoraBeatReply(opt, 1)).not.toBe(getNoraBeatReply(opt, 2));

    const session = new QuietHoursSession(createInitialNarrativeState(1984));
    session.jumpToScene("borrowed_hours");
    const firstSnap = session.snapshot();
    const firstNoraLine = firstSnap.liveDialogue.find((d) => d.speaker === "nora")?.text;

    session.invokeAction("rewind_15m", () => {});
    const afterOne = session.snapshot();
    const secondNoraLine = afterOne.liveDialogue.find((d) => d.speaker === "nora")?.text;

    expect(session.state.hoursBorrowed).toBe(1);
    expect(session.state.npcMemories.nora?.rewindsWitnessed).toBe(1);
    expect(secondNoraLine).toBeTruthy();
    expect(secondNoraLine).not.toBe(firstNoraLine);
  });
});

describe("strict Zod storage validation", () => {
  it("defaults graphics quality to ultra and rejects tampered/malformed settings", () => {
    const fresh = safeParseSettings(null, false);
    expect(fresh.graphicsQuality).toBe("ultra");
    expect(fresh.reducedMotion).toBe(false);

    const reduced = safeParseSettings(null, true);
    expect(reduced.reducedMotion).toBe(true);

    const tampered = safeParseSettings('{"graphicsQuality":"<script>","muted":"yes"}', false);
    expect(tampered.graphicsQuality).toBe("ultra");
    expect(tampered.muted).toBe(false);
  });

  it("round-trips valid narrative state and rejects corrupted JSON cleanly", () => {
    const state = createInitialNarrativeState(2026);
    const parsed = safeParseNarrativeState(JSON.stringify(state));
    expect(parsed).toEqual(state);

    expect(safeParseNarrativeState("{not-json")).toBeNull();
    expect(safeParseNarrativeState('{"version":999,"currentSceneId":"hack"}')).toBeNull();
  });
});
