import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALLY_BARKS, barkCount } from "../src/content/ally-barks.ts";
import { ALLY_SPEAKERS, BARK_CATEGORIES, barkClipId } from "../src/content/betrayal.ts";
import { parseVoiceManifest } from "../src/audio/voices.ts";

const VOICES_DIR = path.resolve(__dirname, "../public/assets/audio/voices");

describe("ally betrayal barks", () => {
  it("gives every resistance speaker 6–10 lines in every bark category", () => {
    expect(ALLY_SPEAKERS).toHaveLength(6);
    for (const speaker of ALLY_SPEAKERS) {
      for (const category of BARK_CATEGORIES) {
        const lines = ALLY_BARKS[speaker][category];
        expect(lines.length, `${speaker} ${category}`).toBeGreaterThanOrEqual(6);
        expect(lines.length, `${speaker} ${category}`).toBeLessThanOrEqual(10);
        expect(new Set(lines).size).toBe(lines.length);
      }
    }
    expect(barkCount()).toBe(6 * BARK_CATEGORIES.length * 7);
  });

  it("ships a compressed clip for every bark once the local bake has run", () => {
    const manifestPath = path.join(VOICES_DIR, "manifest.json");
    const parsed = parseVoiceManifest(JSON.parse(readFileSync(manifestPath, "utf8")));
    expect(parsed).not.toBeNull();
    const missing: string[] = [];
    for (const speaker of ALLY_SPEAKERS) {
      for (const category of BARK_CATEGORIES) {
        ALLY_BARKS[speaker][category].forEach((text, i) => {
          const id = barkClipId(speaker, category, i);
          const clip = parsed!.clips[id];
          if (!clip || clip.text !== text || !existsSync(path.join(VOICES_DIR, clip.file))) missing.push(id);
        });
      }
    }
    expect(missing, missing.slice(0, 8).join(", ")).toEqual([]);
  });
});
