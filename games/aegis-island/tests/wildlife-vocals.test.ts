import { describe, expect, it } from "vitest";
import { moodVocal, painVocal, vocalSound, VOCAL_EVENTS } from "../src/audio/wildlife-vocals.ts";
import { SPECIES } from "../src/content/species/index.ts";
import { PLAN_BONES, regionOf } from "../src/content/species/rig.ts";
import { readFileSync } from "node:fs";
import { SOUNDS } from "../src/audio/synth.ts";

describe("wildlife vocals", () => {
  it("maps moods onto idle, alarm, flee, threat and attack", () => {
    expect(moodVocal("graze")).toBe("idle");
    expect(moodVocal("rest")).toBe("idle");
    expect(moodVocal("alert")).toBe("alert");
    expect(moodVocal("flee")).toBe("flee");
    expect(moodVocal("stalk")).toBe("threat");
    expect(moodVocal("attack")).toBe("attack");
    expect(moodVocal("dead")).toBeNull();
  });

  it("scales pain from a light yelp to a distress loop", () => {
    expect(painVocal(3, 80, 90)).toBe("painLight");
    expect(painVocal(30, 60, 90)).toBe("painHeavy");
    expect(painVocal(4, 20, 90)).toBe("distress");
  });

  it("gives every species a recorded call for every vocal event", () => {
    const manifest = JSON.parse(readFileSync(new URL("../public/assets/wildlife/voice/manifest.json", import.meta.url), "utf8")) as {
      clips: { file: string; voice: string; event: string }[];
      sources: { licence: string }[];
    };
    expect(manifest.sources.every((s) => s.licence === "CC0-1.0")).toBe(true);
    for (const s of SPECIES) {
      for (const event of VOCAL_EVENTS) {
        const clips = manifest.clips.filter((c) => c.voice === s.voice && c.event === event);
        expect(clips.length, `${s.id} ${event}`).toBeGreaterThanOrEqual(3);
        expect(SOUNDS[vocalSound(s.id, event)], vocalSound(s.id, event)).toBeTruthy();
      }
    }
  });

  it("names ragdoll bones and body regions for every plan", () => {
    for (const s of SPECIES) {
      expect(PLAN_BONES[s.plan].length).toBeGreaterThan(3);
      expect(PLAN_BONES[s.plan].some((b) => b === "head" || b === "bell" || b.startsWith("spine"))).toBe(true);
    }
    expect(regionOf("beast", { x: 0, y: 0.9, z: -0.8 }, 1.2, 1)).toBe("head");
    expect(regionOf("flyer", { x: 0.6, y: 0.4, z: 0 }, 0.5, 0.4)).toBe("wing");
  });
});
