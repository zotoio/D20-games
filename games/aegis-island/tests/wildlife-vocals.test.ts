import { describe, expect, it } from "vitest";
import { moodVocal, painVocal, vocalSound, VOCAL_EVENTS } from "../src/audio/wildlife-vocals.ts";
import { SPECIES } from "../src/content/species/index.ts";
import { PLAN_BONES, regionOf } from "../src/content/species/rig.ts";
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

  it("gives every species a synthesised clip for every vocal event", () => {
    for (const s of SPECIES) {
      for (const event of VOCAL_EVENTS) {
        const name = vocalSound(s.id, event);
        const def = SOUNDS[name];
        expect(def, name).toBeTruthy();
        expect(def![1]).toBeGreaterThanOrEqual(3);
        expect(def![1]).toBeLessThanOrEqual(6);
        const buf = def![0](3);
        expect(buf.length).toBeGreaterThan(1000);
        expect(buf.some((v) => Math.abs(v) > 0.01)).toBe(true);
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
