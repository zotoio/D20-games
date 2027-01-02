import { describe, expect, it } from "vitest";
import { OCEAN_BED, OCEAN_FULL_M, OCEAN_SILENT_M, oceanCliffGain, oceanDistanceGain, oceanMix, oceanPresence } from "../src/audio/ocean-mix.ts";
import { BIOMES } from "../src/content/biomes.ts";

const OLD_WATERLINE_GAIN = 0.5;

describe("ocean mix", () => {
  it("keeps the waterline bed about 12 dB under the old gain", () => {
    const beach = oceanMix({ sea: 1, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    const db = 20 * Math.log10(beach.gain / OLD_WATERLINE_GAIN);
    expect(beach.gain).toBeCloseTo(OCEAN_BED, 5);
    expect(db).toBeGreaterThan(-14);
    expect(db).toBeLessThan(-10);
  });

  it("holds full gain within 15 m of the waterline and fades with an equal-power curve", () => {
    expect(oceanDistanceGain(0)).toBe(1);
    expect(oceanDistanceGain(OCEAN_FULL_M)).toBe(1);
    expect(oceanDistanceGain(OCEAN_SILENT_M)).toBe(0);
    expect(oceanDistanceGain(OCEAN_SILENT_M + 20)).toBe(0);

    const mid = (OCEAN_FULL_M + OCEAN_SILENT_M) / 2;
    expect(oceanDistanceGain(mid)).toBeCloseTo(Math.SQRT1_2, 5);

    const beach = oceanMix({ sea: oceanPresence(8, 0.4, BIOMES.coast.sound.sea), under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    const inland40 = oceanMix({ sea: oceanPresence(40, 3, BIOMES.coast.sound.sea), under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    const inland150 = oceanMix({ sea: oceanPresence(150, 8, BIOMES.rainforest.sound.sea), under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    expect(beach.gain).toBeCloseTo(OCEAN_BED, 5);
    expect(inland40.gain).toBeGreaterThan(0);
    expect(inland40.gain).toBeLessThan(beach.gain * 0.85);
    expect(inland150.gain).toBe(0);
    expect(oceanDistanceGain(20)).toBeGreaterThan(oceanDistanceGain(40));
    expect(oceanDistanceGain(40)).toBeGreaterThan(oceanDistanceGain(60));
  });

  it("is prominent at the beach and silent inland or in the city", () => {
    const beachSea = oceanPresence(6, 0.2, BIOMES.coast.sound.sea);
    const inlandSea = oceanPresence(150, 8, BIOMES.rainforest.sound.sea);
    const citySea = oceanPresence(180, 6, BIOMES.city.sound.sea, 0.8);
    const beach = oceanMix({ sea: beachSea, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    const inland = oceanMix({ sea: inlandSea, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    const city = oceanMix({ sea: citySea, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false, occlusion: 0.8 });
    expect(beachSea).toBeGreaterThan(0.7);
    expect(beach.gain).toBeGreaterThan(inland.gain * 12);
    expect(inland.gain).toBe(0);
    expect(city.gain).toBe(0);
    expect(inland.cutoffHz).toBeLessThan(beach.cutoffHz - 1500);
    expect(city.cutoffHz).toBeLessThan(beach.cutoffHz);
  });

  it("reduces surf on cliffs and behind city fabric", () => {
    expect(oceanCliffGain(1)).toBe(1);
    expect(oceanCliffGain(16)).toBeLessThan(0.55);
    const open = oceanPresence(10, 1, 1, 0);
    const cliff = oceanPresence(10, 18, 1, 0);
    const blocked = oceanPresence(10, 1, 1, 0.9);
    expect(cliff).toBeLessThan(open * 0.6);
    expect(blocked).toBeLessThan(open * 0.45);
    const muffled = oceanMix({ sea: blocked, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false, occlusion: 0.9 });
    const clear = oceanMix({ sea: open, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    expect(muffled.cutoffHz).toBeLessThan(clear.cutoffHz - 800);
  });

  it("ducks the ocean under vehicles and gunfire, and leaves speech to the ambience bus", () => {
    const open = oceanMix({ sea: 1, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    const driving = oceanMix({ sea: 1, under: 0, engineEnergy: 0.8, transientDuck: 0, voiceActive: false });
    const gunfire = oceanMix({ sea: 1, under: 0, engineEnergy: 0, transientDuck: 0.9, voiceActive: false });
    const speech = oceanMix({ sea: 1, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: true });
    expect(driving.gain).toBeLessThan(open.gain * 0.55);
    expect(gunfire.gain).toBeLessThan(open.gain * 0.45);
    expect(speech.gain).toBeCloseTo(open.gain, 6);
  });
});
