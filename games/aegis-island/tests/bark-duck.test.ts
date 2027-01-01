import { describe, expect, it } from "vitest";
import { BARK_DUCK_DB, BARK_DUCK_GAIN, barkDuckGain } from "../src/audio/bark-duck.ts";

describe("bark ducking", () => {
  it("leaves weapon SFX gain unchanged while a bark plays", () => {
    expect(barkDuckGain("weapon", false)).toBe(1);
    expect(barkDuckGain("weapon", true)).toBe(1);
  });

  it("ducks only music and ambience, and by no more than 4 dB", () => {
    expect(BARK_DUCK_DB).toBe(4);
    expect(barkDuckGain("music", true)).toBeCloseTo(BARK_DUCK_GAIN, 6);
    expect(barkDuckGain("ambience", true)).toBeCloseTo(BARK_DUCK_GAIN, 6);
    const musicDb = -20 * Math.log10(barkDuckGain("music", true));
    const ambienceDb = -20 * Math.log10(barkDuckGain("ambience", true));
    expect(musicDb).toBeLessThanOrEqual(4.01);
    expect(ambienceDb).toBeLessThanOrEqual(4.01);
    expect(musicDb).toBeGreaterThan(3.5);
    expect(barkDuckGain("music", false)).toBe(1);
    expect(barkDuckGain("ambience", false)).toBe(1);
  });
});
