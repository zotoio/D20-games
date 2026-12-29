import { describe, expect, it } from "vitest";
import { loadSave, recordRunInSave, writeSave } from "../src/app/storage.ts";
import { HighlandScore, resolveMusicalState } from "../src/audio/score.ts";
import { DEFAULT_OPTIONAL_ASSETS, parseOptionalAssetManifest } from "../src/content/assets.ts";

describe("adaptive 5-state organic coastal audio score", () => {
  it("resolves all 5 distinct musical states cleanly (croft, grooming, raid, rage, fanfare)", () => {
    const base = {
      scene: "play" as const,
      danger: 0.05,
      anger: 0.05,
      tideLevel: 0.2,
      calming: false,
      raging: false,
      telegraphing: false,
      grooming: false,
      victorious: false,
    };

    expect(resolveMusicalState({ ...base, scene: "intro" })).toBe("croft");
    expect(resolveMusicalState({ ...base, scene: "intro", grooming: true })).toBe("grooming");
    expect(resolveMusicalState({ ...base, danger: 0.55 })).toBe("raid");
    expect(resolveMusicalState({ ...base, raging: true, anger: 0.8 })).toBe("rage");
    expect(resolveMusicalState({ ...base, victorious: true })).toBe("fanfare");
  });

  it("generates deterministic MusicSeed and outputs tin-clatter on raid and victory fanfare on win", () => {
    const a = new HighlandScore(42);
    const b = new HighlandScore(42);
    expect(a.tune).toEqual(b.tune);

    const croftMood = {
      scene: "intro" as const,
      danger: 0.05,
      anger: 0.05,
      tideLevel: 0.2,
      calming: true,
      raging: false,
      telegraphing: false,
      grooming: false,
      victorious: false,
    };
    const raidMood = {
      scene: "play" as const,
      danger: 0.72,
      anger: 0.5,
      tideLevel: 0.45,
      calming: false,
      raging: false,
      telegraphing: true,
      grooming: false,
      victorious: false,
    };
    const rageMood = {
      scene: "play" as const,
      danger: 0.9,
      anger: 0.85,
      tideLevel: 0.7,
      calming: false,
      raging: true,
      telegraphing: true,
      grooming: false,
      victorious: false,
    };
    const winMood = {
      scene: "over" as const,
      danger: 0,
      anger: 0,
      tideLevel: 0.5,
      calming: false,
      raging: false,
      telegraphing: false,
      grooming: false,
      victorious: true,
    };

    a.update(0.25, 1.0, croftMood);
    const croftStep = a.at(2, croftMood);

    a.update(0.25, 1.5, raidMood);
    const raidStep = a.at(2, raidMood);
    expect(raidStep.state).toBe("raid");
    expect(raidStep.tinClatter).toBeGreaterThan(0);

    a.update(0.25, 2.0, rageMood);
    const rageStep = a.at(4, rageMood);
    expect(rageStep.state).toBe("rage");
    expect(rageStep.cutoffHz).toBeGreaterThan(croftStep.cutoffHz + 1000);
    expect(rageStep.snare).toBeGreaterThan(croftStep.snare);

    a.update(0.25, 3.0, winMood);
    const winStep = a.at(4, winMood);
    expect(winStep.state).toBe("fanfare");
    expect(winStep.fanfare).not.toBeNull();

    // Musical actions record into live phrase looper
    a.trigger("brush", 2.25, 1);
    a.trigger("rageCharge", 2.5, 1);
    expect(a.session.looper.shape.occupiedSteps.length).toBeGreaterThan(0);
  });
});

describe("Zod-validated save storage & optional asset manifest", () => {
  it("persists valid save data and safely falls back on corrupted JSON", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };

    writeSave({ bestFairValue: 480, bestScore: 1420, muted: true, reducedMotion: true }, storage);
    expect(loadSave(storage)).toMatchObject({ bestFairValue: 480, bestScore: 1420, muted: true, reducedMotion: true });

    mem.set("highland-fury.save.v1", '{"bestScore": -999, "extra": "bad"}');
    expect(loadSave(storage)).toMatchObject({ bestFairValue: 0, bestScore: 0, muted: false, reducedMotion: false });

    // Verify Pedigree Hall of Fame & 5-stage campaign unlock progression
    let save = loadSave(storage);
    save = recordRunInSave(
      save,
      {
        stageId: "croft_dawn",
        stageName: "Croft Dawn",
        fairValue: 520,
        score: 2100,
        wave: 1,
        mutations: ["STATIC", "KELP"],
        cowCount: 6,
        date: "2026-12-28",
      },
      0,
      true,
    );
    writeSave(save, storage);
    const loaded = loadSave(storage);
    expect(loaded.unlockedStageIndex).toBe(1);
    expect(loaded.clearedStages).toContain("croft_dawn");
    expect(loaded.hallOfFame).toHaveLength(1);
    expect(loaded.hallOfFame[0]!.fairValue).toBe(520);
  });

  it("validates optional zoto asset manifests strictly (with expressive cow moos, zero human voices) and falls back on malformed input", () => {
    const valid = parseOptionalAssetManifest({
      version: 1,
      models: { highlandCow: "../assets/models/highland-cow.glb" },
      textures: { woolFeltAlbedo: "../assets/textures/wool-felt-albedo.webp" },
      moos: {
        happy: "../assets/audio/moos/moo_happy.ogg",
        grumpy: "../assets/audio/moos/moo_grumpy.ogg",
        charge: "../assets/audio/moos/moo_charge.ogg",
        calf: "../assets/audio/moos/moo_calf.ogg",
      },
      introVideo: "../media/intro.mp4",
    });
    expect(valid.models.highlandCow).toBe("../assets/models/highland-cow.glb");
    expect(valid.moos.happy).toBe("../assets/audio/moos/moo_happy.ogg");
    expect(valid.moos.grumpy).toBe("../assets/audio/moos/moo_grumpy.ogg");
    expect(valid.moos.charge).toBe("../assets/audio/moos/moo_charge.ogg");
    expect(valid.moos.calf).toBe("../assets/audio/moos/moo_calf.ogg");
    expect(valid.introVideo).toBe("../media/intro.mp4");
    expect("voices" in valid).toBe(false);

    // Legacy manifest with empty "voices": {} parses cleanly without falling back to defaults or retaining voices
    const legacy = parseOptionalAssetManifest({ version: 1, models: {}, textures: {}, voices: {} });
    expect(legacy.models).toEqual({});
    expect(legacy.moos).toEqual({});
    expect("voices" in legacy).toBe(false);

    const invalid = parseOptionalAssetManifest({ version: 0, unknownField: true });
    expect(invalid).toEqual(DEFAULT_OPTIONAL_ASSETS);
  });
});
