import { describe, expect, it } from "vitest";
import { loadSave, writeSave } from "../src/app/storage.ts";
import { HighlandScore } from "../src/audio/score.ts";

describe("adaptive organic coastal audio score", () => {
  it("generates deterministic MusicSeed and shifts cutoff/groove between calm brushing and Highland rage", () => {
    const a = new HighlandScore(42);
    const b = new HighlandScore(42);
    expect(a.tune).toEqual(b.tune);

    const calmMood = {
      scene: "play" as const,
      danger: 0.05,
      anger: 0.05,
      tideLevel: 0.2,
      calming: true,
      raging: false,
      telegraphing: false,
    };
    const rageMood = {
      scene: "play" as const,
      danger: 0.9,
      anger: 0.85,
      tideLevel: 0.7,
      calming: false,
      raging: true,
      telegraphing: true,
    };

    a.update(0.25, 1.0, calmMood);
    const calmStep = a.at(4, calmMood);

    a.update(0.25, 2.0, rageMood);
    const rageStep = a.at(4, rageMood);

    expect(rageStep.cutoffHz).toBeGreaterThan(calmStep.cutoffHz + 1000);
    expect(rageStep.snare).toBeGreaterThan(calmStep.snare);

    // Musical actions record into live phrase looper
    a.trigger("brush", 2.25, 1);
    a.trigger("rageCharge", 2.5, 1);
    expect(a.session.looper.shape.occupiedSteps.length).toBeGreaterThan(0);
  });
});

describe("Zod-validated save storage", () => {
  it("persists valid save data and safely falls back on corrupted JSON", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };

    writeSave({ bestFairValue: 480, bestScore: 1420, muted: true, reducedMotion: true }, storage);
    expect(loadSave(storage)).toEqual({ bestFairValue: 480, bestScore: 1420, muted: true, reducedMotion: true });

    mem.set("highland-fury.save.v1", '{"bestScore": -999, "extra": "bad"}');
    expect(loadSave(storage)).toEqual({ bestFairValue: 0, bestScore: 0, muted: false, reducedMotion: false });
  });
});
