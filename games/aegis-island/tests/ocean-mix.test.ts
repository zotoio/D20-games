import { describe, expect, it } from "vitest";
import { OCEAN_BED, oceanMix, oceanPresence } from "../src/audio/ocean-mix.ts";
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

  it("is prominent at the beach and barely audible inland or in the city", () => {
    const beachSea = oceanPresence(0.2, BIOMES.coast.sound.sea);
    const inlandSea = oceanPresence(8, BIOMES.rainforest.sound.sea);
    const citySea = oceanPresence(6, BIOMES.city.sound.sea);
    const beach = oceanMix({ sea: beachSea, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    const inland = oceanMix({ sea: inlandSea, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    const city = oceanMix({ sea: citySea, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false });
    expect(beachSea).toBeGreaterThan(0.7);
    expect(beach.gain).toBeGreaterThan(inland.gain * 12);
    expect(beach.gain).toBeGreaterThan(city.gain * 12);
    expect(inland.gain).toBeLessThan(0.004);
    expect(city.gain).toBeLessThan(0.004);
    expect(inland.cutoffHz).toBeLessThan(beach.cutoffHz - 1500);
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
