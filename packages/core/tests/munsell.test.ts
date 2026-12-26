import { describe, expect, it } from "vitest";
import { contrastRatio, isMunsell, mixMunsell, munsell, toHex, toRgba, turnMunsell } from "../src/index.ts";

describe("munsell", () => {
  it("parses chromatic and neutral notations", () => {
    expect(munsell("5R 5/10")).toEqual({ h: 5, v: 5, c: 10 });
    expect(munsell("10YR 7.4/10")).toEqual({ h: 20, v: 7.4, c: 10 });
    expect(munsell("5PB 1.6/1.4")).toEqual({ h: 75, v: 1.6, c: 1.4 });
    expect(munsell("N 1.5/")).toEqual({ h: 0, v: 1.5, c: 0 });
    expect(isMunsell("2.5BG 7.0/7")).toBe(true);
    expect(isMunsell("#ff00aa")).toBe(false);
    expect(() => munsell("5PB 12/4")).toThrow();
  });

  it("converts to deterministic sRGB hex and rgba", () => {
    const gold = munsell("10YR 7.4/10");
    expect(toHex(gold)).toMatch(/^#[0-9a-f]{6}$/);
    expect(toRgba(gold, 0.5)).toMatch(/^rgba\(\d+, \d+, \d+, 0\.5\)$/);
    expect(toHex(munsell("N 0/"))).toBe("#000000");
    expect(toHex(munsell("N 10/"))).toBe("#ffffff");
  });

  it("mixes along the short hue arc and wraps rotations cleanly", () => {
    const a = munsell("8RP 6/8"); // h = 98
    const b = munsell("2R 6/8"); // h = 2
    const mid = mixMunsell(a, b, 0.5);
    expect(mid.h).toBeCloseTo(0, 5);
    expect(turnMunsell(munsell("5PB 5/8"), 50).h).toBe(25);
  });

  it("computes WCAG contrast ratios accurately", () => {
    expect(contrastRatio(munsell("N 10/"), munsell("N 0/"))).toBeCloseTo(21, 1);
    const ratio = contrastRatio(munsell("5Y 9.3/0.4"), munsell("5PB 1.0/1.2"));
    expect(ratio).toBeGreaterThan(12);
  });
});
