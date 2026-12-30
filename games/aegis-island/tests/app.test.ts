import { describe, expect, it } from "vitest";
import { aegisGovernedRenderScale } from "../src/app/quality.ts";

describe("Aegis resolution", () => {
  it("scales canvas resolution from the user slider and AdaptiveSession only", () => {
    expect(aegisGovernedRenderScale(1, 1, 1, 2)).toBe(1);
    expect(aegisGovernedRenderScale(0.8, 1.5, 2, 2)).toBeCloseTo(0.6);
    expect(aegisGovernedRenderScale(1, 1, 3, 1)).toBe(1);
  });
});
