import { describe, expect, it } from "vitest";
import { BeachScore, beachMusicSeed } from "../src/audio/score.ts";

describe("Beach Cows adaptive soundtrack (@demos/audio)", () => {
  it("builds a deterministic coastal MusicSeed per beach seed", () => {
    const a = beachMusicSeed(42);
    const b = beachMusicSeed(42);
    expect(a).toEqual(b);
    expect(a.bpm).toBeGreaterThanOrEqual(104);
    expect(a.bpm).toBeLessThanOrEqual(114);
    expect(["mixolydian", "ionian"]).toContain(a.mode);
  });

  it("intensifies percussion, filter cutoff, and chord tension as danger rises", () => {
    const score = new BeachScore(7);
    const calm = score.at(4, { scene: "play", danger: 0.05, tideLevel: 0.1, chasing: false, aiming: false });
    const tense = score.at(4, { scene: "play", danger: 0.85, tideLevel: 0.8, chasing: true, aiming: true });

    expect(calm.snare).toBe(0);
    expect(tense.snare).toBeGreaterThan(0.5);
    expect(tense.cutoffHz).toBeGreaterThan(calm.cutoffHz + 1000);

    const calmPad = score.at(0, { scene: "play", danger: 0.05, tideLevel: 0.1, chasing: false, aiming: false }).pad;
    const tensePad = score.at(0, { scene: "play", danger: 0.85, tideLevel: 0.8, chasing: true, aiming: true }).pad;
    expect(calmPad?.length).toBe(3);
    expect(tensePad?.length).toBe(4);
  });

  it("plans scale-tuned musical responses for gameplay actions", () => {
    const score = new BeachScore(13);
    const feedPlan = score.trigger("seaweedFeed", 2.5, 1, 4);
    expect(feedPlan.notes.length).toBeGreaterThan(0);
    expect(feedPlan.delay).toBeGreaterThanOrEqual(0);
    expect(feedPlan.delay).toBeLessThanOrEqual(0.045);

    const warnPlan = score.trigger("shotgunWarn", 3.0, 0.95);
    expect(warnPlan.notes.length).toBe(2);
  });
});
