import { inKey } from "@demos/audio";
import { describe, expect, it } from "vitest";
import { defaultSave, loadSave, writeSave } from "../src/app/storage.ts";
import { createMeadowMusicSeed, FLUFF_ACTIONS } from "../src/audio/actions.ts";
import { FuryFluffBand } from "../src/audio/band.ts";
import { createSim } from "../src/game/sim.ts";

describe("Fury Fluff adaptive audio (@demos/audio)", () => {
  it("builds a deterministic meadow MusicSeed and keeps all planned action notes in key", () => {
    const a = createMeadowMusicSeed(1984);
    const b = createMeadowMusicSeed(1984);
    expect(a).toEqual(b);
    expect(a.bpm).toBeGreaterThanOrEqual(120);
    expect(a.bpm).toBeLessThanOrEqual(130);

    const band = new FuryFluffBand(1984, true);
    for (const actionId of Object.keys(FLUFF_ACTIONS) as Array<keyof typeof FLUFF_ACTIONS>) {
      const plan = band.actionBus.plan(actionId, 4.25, 0.9);
      expect(plan.delay).toBeLessThanOrEqual(0.045);
      for (const midi of plan.notes) {
        expect(inKey(a, midi), `${actionId} midi ${midi}`).toBe(true);
      }
    }
    band.dispose();
  });

  it("populates the live action phrase looper and triggers drop on Puff-Charge", () => {
    const sim = createSim(1984);
    const band = new FuryFluffBand(1984, true);
    band.setMode("play");

    band.update(0.25, sim, [
      { kind: "seed_pickup", x: 1, z: 1, held: 1 },
      { kind: "dodge", x: 2, z: 1, closeCall: true },
    ]);
    band.update(0.25, sim, [{ kind: "plant", x: 3, z: 1, restored: 1, goal: 16 }]);
    expect(band.snapshot().occupiedSteps).toBeGreaterThanOrEqual(2);

    sim.player.anger = 95;
    band.update(0.25, sim, [{ kind: "puff_charge", x: 3, z: 1, angerSpent: 35 }]);
    expect(band.snapshot().drop).toBeGreaterThan(0);
    band.dispose();
  });
});

describe("Fury Fluff Zod storage validation", () => {
  it("persists valid settings and rejects malformed storage data", () => {
    const map = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };

    expect(loadSave(fakeStorage, true)).toEqual(defaultSave(true));

    writeSave(fakeStorage, { version: 1, muted: true, reducedMotion: false, bestScore: 4200 });
    expect(loadSave(fakeStorage, false)).toEqual({ version: 1, muted: true, reducedMotion: false, bestScore: 4200 });

    // Tampered / unknown fields fail strict Zod schema and safely fall back
    fakeStorage.setItem("fury-fluff.save.v1", JSON.stringify({ version: 1, muted: "yes", extra: true }));
    expect(loadSave(fakeStorage, false)).toEqual(defaultSave(false));
  });
});
