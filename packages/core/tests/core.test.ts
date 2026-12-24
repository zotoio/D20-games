import { describe, expect, it } from "vitest";
import { FixedLoop, Noise2D, SeededRng, hashString, wrapAngle } from "../src/index.ts";

describe("core", () => {
  it("replays the same sequence for the same seed", () => {
    const a = new SeededRng(7);
    const b = new SeededRng(7);
    expect(Array.from({ length: 50 }, () => a.next())).toEqual(Array.from({ length: 50 }, () => b.next()));
    expect(hashString("KRAKATOA")).toBe(hashString("KRAKATOA"));
  });

  it("keeps noise bounded and deterministic", () => {
    const n = new Noise2D(3);
    for (let i = 0; i < 2000; i++) {
      const v = n.fbm(i * 0.37, i * -0.21, 5);
      expect(Math.abs(v)).toBeLessThanOrEqual(1.05);
    }
    expect(new Noise2D(3).get(1.5, 2.5)).toBe(n.get(1.5, 2.5));
  });

  it("clamps long frames so a tab switch cannot spiral", () => {
    const loop = new FixedLoop();
    let steps = 0;
    loop.advance(30, () => steps++);
    expect(steps).toBeLessThanOrEqual(6);
  });

  it("wraps angles into -pi..pi", () => {
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(-Math.PI);
    expect(wrapAngle(-0.5)).toBeCloseTo(-0.5);
  });
});
