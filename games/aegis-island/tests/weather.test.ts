import { describe, expect, it } from "vitest";
import { WEATHER_KINDS } from "../src/content/weather.ts";
import { Climate, DEFAULT_CLIMATE, SPELL, carry, describe as nameOf, inBiome, kindAt, moonLit, traction, visibility, weatherAt } from "../src/world/weather.ts";

describe("weather", () => {
  it("repeats for the same seed and clock, and differs between islands", () => {
    for (const t of [0, 500, 4321, 98765]) expect(weatherAt(1977, t, 1)).toEqual(weatherAt(1977, t, 1));
    const run = (seed: number) => Array.from({ length: 40 }, (_, i) => kindAt(seed, i, 1)).join();
    expect(run(1977)).not.toBe(run(2024));
  });

  it("reaches every kind of weather, and stays fair when bad weather is turned off", () => {
    const kinds = new Set(Array.from({ length: 400 }, (_, i) => kindAt(5, i, 1)));
    expect(kinds.size).toBe(WEATHER_KINDS.length);
    const fair = new Set(Array.from({ length: 400 }, (_, i) => kindAt(5, i, 0)));
    expect([...fair].sort()).toEqual(["clear", "cloudy", "overcast"]);
  });

  it("changes without jumps", () => {
    let last = weatherAt(9, 0, 1);
    for (let t = 1; t < SPELL * 12; t++) {
      const w = weatherAt(9, t, 1);
      for (const k of Object.keys(w) as (keyof typeof w)[]) expect(Math.abs(w[k] - last[k])).toBeLessThan(0.06);
      last = w;
    }
  });

  it("turns rain into ash over the volcano and thickens it over the rainforest", () => {
    const c = new Climate(1);
    c.rules = { ...DEFAULT_CLIMATE, mode: "rain" };
    c.update(0.1, "city");
    const base = { ...c.now };
    expect(inBiome(base, "volcano").ash).toBeGreaterThan(0.3);
    expect(inBiome(base, "volcano").rain).toBeLessThan(base.rain);
    expect(inBiome(base, "rainforest").rain).toBeGreaterThan(base.rain);
  });

  it("wets the ground in rain and dries it slowly", () => {
    const c = new Climate(1);
    c.rules = { ...DEFAULT_CLIMATE, mode: "clear" };
    c.update(1, "coast");
    expect(c.wet).toBe(0);
    c.rules = { ...DEFAULT_CLIMATE, mode: "storm" };
    for (let i = 0; i < 60; i++) c.update(1, "coast");
    expect(nameOf(c.now)).toBe("storm");
    expect(c.wet).toBeGreaterThan(0.8);
    c.rules = { ...DEFAULT_CLIMATE, mode: "clear" };
    for (let i = 0; i < 20; i++) c.update(1, "coast");
    expect(c.wet).toBeGreaterThan(0.4);
    for (let i = 0; i < 600; i++) c.update(1, "coast");
    expect(c.wet).toBe(0);
  });

  it("strikes only in storms and at most once a second", () => {
    const hits = (mode: "storm" | "rain", lightning: number) => {
      const c = new Climate(3);
      c.rules = { ...DEFAULT_CLIMATE, mode, lightning };
      let n = 0;
      for (let i = 0; i < 3000; i++) {
        c.update(0.1, "city");
        if (c.strike()) n++;
      }
      return n;
    };
    expect(hits("storm", 1)).toBeGreaterThan(20);
    expect(hits("storm", 1)).toBeLessThan(100);
    expect(hits("storm", 0)).toBe(0);
    expect(hits("rain", 3)).toBe(0);
  });

  it("forecasts the change that then happens", () => {
    const c = new Climate(77);
    c.clock = SPELL * 3 + 10;
    c.update(0, "city");
    const f = c.forecast()!;
    const spell = Math.floor((c.clock + f.seconds + 1) / SPELL);
    expect(kindAt(77, spell, 1)).toBe(f.kind);
    expect(kindAt(77, spell - 1, 1)).not.toBe(f.kind);
  });

  it("only ever makes sight, sound and grip worse", () => {
    const c = new Climate(1);
    for (const mode of WEATHER_KINDS) {
      c.rules = { ...DEFAULT_CLIMATE, mode };
      c.settle();
      c.update(1, "coast");
      for (const v of [visibility(c.now), carry(c.now), traction(c.wet)]) {
        expect(v).toBeGreaterThan(0.2);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    expect(moonLit(0)).toBeCloseTo(0);
    expect(moonLit(0.5)).toBeCloseTo(1);
  });
});
