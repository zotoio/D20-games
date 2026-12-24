import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LOOP_IDS, renderLoop } from "../src/audio/loops.ts";
import { SOUNDS } from "../src/audio/sounds.ts";

const root = path.resolve(import.meta.dirname, "../src");
const text = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !f.startsWith("audio")).map((f) => readFileSync(path.join(root, f), "utf8")).join("\n");
const peak = (a: Float32Array) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

describe("audio", () => {
  it("has a recipe for every sound the game asks for", () => {
    const asked = new Set([...text.matchAll(/"sound", \{ name: "([a-z-]+)"/g), ...text.matchAll(/\bsound: "([a-z-]+)"/g), ...text.matchAll(/audio\.play\("([a-z-]+)"/g)].map((m) => m[1]!));
    for (const s of ["contact", "sentry-wake", "shield-hit", "hit", "alarm", "step-deck", "step-grit", "step-rock", "step-ice"]) asked.add(s);
    expect(asked.size).toBeGreaterThan(35);
    expect([...asked].filter((n) => !(n in SOUNDS))).toEqual([]);
  });

  it("renders sounds that are finite, audible and end in silence", () => {
    for (const [name, [recipe]] of Object.entries(SOUNDS)) {
      const a = recipe(3);
      expect(a.every(Number.isFinite), name).toBe(true);
      expect(peak(a), name).toBeGreaterThan(0.12);
      expect(peak(a), name).toBeLessThanOrEqual(1);
      expect(Math.abs(a.at(-1)!), name).toBeLessThan(0.01);
    }
  });

  it("renders loops with no jump where they join", () => {
    for (const id of LOOP_IDS) {
      const a = renderLoop(id);
      expect(a.every(Number.isFinite), id).toBe(true);
      expect(peak(a), id).toBeGreaterThan(0.05);
      expect(peak(a), id).toBeLessThan(1.6);
      let usual = 0;
      for (let i = 1; i < a.length; i++) usual = Math.max(usual, Math.abs(a[i]! - a[i - 1]!));
      expect(Math.abs(a[0]! - a.at(-1)!), id).toBeLessThanOrEqual(usual);
    }
  });
});
