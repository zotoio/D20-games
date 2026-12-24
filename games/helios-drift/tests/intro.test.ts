import { describe, expect, it } from "vitest";
import { BEAT, CUES, CUTS, FPS, STORY, SURGE, beatAt, sectionAt } from "../src/content/intro.ts";

describe("the opening film's cue sheet", () => {
  it("has no gaps and every cut on a beat", () => {
    let at = 0;
    for (const c of CUTS) {
      expect(c.at).toBe(at);
      expect(c.at).toBe(beatAt(c.beat));
      expect(c.frames).toBeGreaterThan(0);
      at += c.frames;
    }
    expect(CUES.black).toBe(at);
  });

  it("cuts on whole frames at 30 a second too", () => {
    for (const c of CUTS) expect(c.at % 2, c.id).toBe(0);
    for (const c of Object.values(CUES)) expect(c % 2).toBe(0);
  });

  it("starts every part on a bar", () => {
    for (const { section } of STORY) expect(sectionAt(section) % (BEAT * 4), section).toBe(0);
  });

  it("gathers speed through the surge and fills it exactly", () => {
    expect(SURGE.every((n, i) => i === 0 || n <= SURGE[i - 1]!)).toBe(true);
    const beats = STORY.at(-1)!.shots.reduce((n, s) => n + s.beats, 0);
    expect(beats).toBe(SURGE.length);
  });

  it("names every shot once and stays under a minute and a half", () => {
    expect(new Set(CUTS.map((c) => c.id)).size).toBe(CUTS.length);
    expect(CUES.end / FPS).toBeLessThan(90);
    expect([CUES.fade, CUES.black, CUES.title, CUES.eyes, CUES.end]).toEqual([...Object.values(CUES)].sort((a, b) => a - b));
  });
});
