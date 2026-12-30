import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BANNED_CLICHE_PATTERNS,
  ENDING_COPY,
  collectAllNarrativeStrings,
  renderDialogueScriptMarkdown,
} from "../src/narrative/index.ts";
import { SCENE_NARRATIVE } from "../src/narrative/scenes.ts";
import { SCENE_ORDER } from "../src/content/index.ts";
import { safeParseNarrativeState, safeParseSettings, createInitialNarrativeState } from "../src/world/index.ts";

const root = path.resolve(import.meta.dirname, "..");

describe("narrative & editorial craft", () => {
  it("contains zero therapy-speak or clinical clichés across every shipped line", () => {
    const entries = collectAllNarrativeStrings();
    expect(entries.length).toBeGreaterThan(40);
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

  it("gives every stage a one-line player-facing objective", () => {
    for (const id of SCENE_ORDER) {
      expect(SCENE_NARRATIVE[id].objective.split(/\s+/).length).toBeLessThanOrEqual(10);
      expect(SCENE_NARRATIVE[id].objective.length).toBeGreaterThan(8);
    }
  });

  it("leaves a hopeful dawn ending", () => {
    const copy = ENDING_COPY.dawn;
    const fullText = [copy.summary, ...copy.paragraphs, copy.closingLine].join(" ");
    expect(fullText.length).toBeGreaterThan(120);
    expect(fullText).not.toMatch(/\bhopeless\b|\bno way out\b|\bnever recover\b/i);
    expect(fullText).toMatch(/morning|dawn|light/i);
  });
});

describe("strict Zod storage validation", () => {
  it("defaults graphics quality to auto and ambientIntensity to 0.75, and rejects tampered/malformed settings", () => {
    const fresh = safeParseSettings(null, false);
    expect(fresh.graphicsQuality).toBe("auto");
    expect(fresh.ambientIntensity).toBe(0.75);
    expect(fresh.reducedMotion).toBe(false);

    const legacy = safeParseSettings(
      JSON.stringify({
        muted: false,
        masterVolume: 0.5,
        graphicsQuality: "high",
        dyslexiaFont: false,
        highContrastInk: false,
        reducedMotion: false,
      }),
      false,
    );
    expect(legacy.ambientIntensity).toBe(0.75);
    expect(legacy.masterVolume).toBe(0.5);

    const reduced = safeParseSettings(null, true);
    expect(reduced.reducedMotion).toBe(true);

    const tampered = safeParseSettings('{"graphicsQuality":"<script>","muted":"yes","ambientIntensity":99}', false);
    expect(tampered.graphicsQuality).toBe("auto");
    expect(tampered.ambientIntensity).toBe(0.75);
    expect(tampered.muted).toBe(false);
  });

  it("treats only schema-valid saved graphics quality as a stored preference", async () => {
    const { hasSavedGraphicsQuality } = await import("../src/game/storage.ts");
    const store = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    Object.defineProperty(globalThis, "localStorage", { value: localStorage, configurable: true });
    expect(hasSavedGraphicsQuality()).toBe(false);
    store.set("quiet-hours/settings-v1", '{"graphicsQuality":"mobile"}');
    expect(hasSavedGraphicsQuality()).toBe(false);
    store.set(
      "quiet-hours/settings-v1",
      JSON.stringify({
        muted: false,
        masterVolume: 0.5,
        graphicsQuality: "high",
        dyslexiaFont: false,
        highContrastInk: false,
        reducedMotion: false,
      }),
    );
    expect(hasSavedGraphicsQuality()).toBe(true);
    store.set("quiet-hours/settings-v1", '{"graphicsQuality":"<script>","muted":"yes"}');
    expect(hasSavedGraphicsQuality()).toBe(false);
  });

  it("round-trips valid narrative state and rejects corrupted JSON cleanly", () => {
    const state = createInitialNarrativeState(2026);
    const parsed = safeParseNarrativeState(JSON.stringify(state));
    expect(parsed).toEqual(state);

    expect(safeParseNarrativeState("{not-json")).toBeNull();
    expect(safeParseNarrativeState('{"version":999,"currentSceneId":"hack"}')).toBeNull();
  });
});
