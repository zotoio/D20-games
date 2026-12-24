import { describe, expect, it } from "vitest";
import { BIOME_IDS } from "../src/content/biomes.ts";
import { SPECIES, SPECIES_BY_ID, speciesOf } from "../src/content/species/index.ts";
import { activity, breed } from "../src/world/breeding.ts";

describe("creatures", () => {
  it("gives every biome at least five species, with something out by day and by night", () => {
    for (const b of BIOME_IDS) {
      const s = speciesOf(b);
      expect(s.length, b).toBeGreaterThanOrEqual(5);
      expect(s.filter((c) => activity(c, 0, 0, true) > 0.5).length, `${b} by day`).toBeGreaterThanOrEqual(3);
      expect(s.filter((c) => activity(c, 1, 0, true) > 0.5).length, `${b} by night`).toBeGreaterThanOrEqual(3);
      expect(new Set(s.map((c) => c.plan)).size, `${b} body plans`).toBeGreaterThanOrEqual(3);
    }
    expect(SPECIES_BY_ID.size).toBe(SPECIES.length);
  });

  it("breeds the same animal every time for the same island", () => {
    for (const s of SPECIES) expect(breed(1977, s, 3)).toEqual(breed(1977, s, 3));
  });

  it("makes variants that differ in shape, colour and behaviour", () => {
    for (const s of SPECIES) {
      const kin = Array.from({ length: 6 }, (_, v) => breed(1977, s, v));
      expect(new Set(kin.map((g) => g.hide)).size, s.id).toBeGreaterThanOrEqual(5);
      expect(new Set(kin.map((g) => g.body.len)).size, s.id).toBe(6);
      expect(new Set(kin.map((g) => g.scale)).size, s.id).toBe(6);
      expect(new Set(kin.map((g) => g.name)).size, s.id).toBe(6);
      expect(new Set(kin.map((g) => g.speed)).size, s.id).toBe(6);
    }
  });

  it("breeds different variants on different islands", () => {
    for (const s of SPECIES) expect(breed(1, s, 0).hide === breed(2, s, 0).hide && breed(1, s, 0).scale === breed(2, s, 0).scale, s.id).toBe(false);
  });

  it("keeps every variant within sane bounds at full strength", () => {
    for (const s of SPECIES) for (let v = 0; v < 12; v++) for (const seed of [1, 77, 1977]) {
      const g = breed(seed, s, v, 1.6);
      expect(g.scale).toBeGreaterThan(0.4);
      expect(g.scale).toBeLessThan(3.2);
      for (const n of Object.values(g.body)) expect(Number.isFinite(n) && n >= 0).toBe(true);
      expect(g.hp).toBeGreaterThan(0);
      expect(g.name).not.toMatch(/undefined|(\b\w+\b) \1\b/i);
    }
  });

  it("returns the plain species at zero strength", () => {
    for (const s of SPECIES) {
      const g = breed(5, s, 4, 0);
      expect(g.name).toBe(s.name);
      expect(g.scale).toBe(1);
      expect(g.body).toEqual(s.body);
    }
  });
});
