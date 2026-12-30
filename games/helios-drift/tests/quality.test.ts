import { AdaptiveGovernor, classifyDevice } from "@demos/quality";
import { describe, expect, it } from "vitest";
import { createHeliosQuality } from "../src/app/quality.ts";
import { DEFAULTS } from "../src/content/settings.ts";
import { heliosQualityDef } from "../src/view/quality.ts";

describe("Helios Drift quality", () => {
  it("starts Auto on Ultra for an RTX 4090 and Mobile for a phone override", () => {
    expect(DEFAULTS.quality).toBe("auto");
    expect(
      classifyDevice({
        coarsePointer: false,
        maxTouchPoints: 0,
        hasTouchStart: false,
        viewportWidth: 1920,
        viewportHeight: 1080,
        devicePixelRatio: 1,
        hardwareConcurrency: 16,
        deviceMemoryGb: 16,
        gpuRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)",
      }).recommendedPreset,
    ).toBe("ultra");
    const phone = createHeliosQuality("Apple GPU", "mobile");
    expect(phone.preset).toBe("mobile");
    expect(phone.fpsPolicy).toBe("pace");
    expect(phone.targetFps).toBe(60);
  });

  it("steps the governor down after sustained slow frames and keeps a manual override locked", () => {
    const gov = new AdaptiveGovernor({ preset: "ultra", override: "auto", basePixelRatio: 1, warmupSec: 0, cooldownSec: 0 });
    for (let i = 0; i < 180; i++) gov.step(0.03);
    expect(gov.currentStep).toBeGreaterThan(0);
    const locked = new AdaptiveGovernor({ preset: "ultra", override: "ultra", basePixelRatio: 1, warmupSec: 0 });
    for (let i = 0; i < 180; i++) locked.step(0.03);
    expect(locked.currentStep).toBe(0);
    expect(
      heliosQualityDef("mobile", {
        resolutionScale: 1,
        dprCap: 1.25,
        postScale: 0,
        particleScale: 0.45,
        shadowScale: 1,
        farScale: 0.42,
        fogScale: 1.65,
        lodBias: 0.5,
      }).postLite,
    ).toBe(true);
  });

  it("uses the reduced air raymarch budget on the Mobile and Low lite path", () => {
    expect(heliosQualityDef("mobile", {
      resolutionScale: 1,
      dprCap: 1.25,
      postScale: 0,
      particleScale: 0.45,
      shadowScale: 1,
      farScale: 0.42,
      fogScale: 1.65,
      lodBias: 0.5,
    }).postLite).toBe(true);
    expect(heliosQualityDef("ultra", {
      resolutionScale: 1,
      dprCap: 2,
      postScale: 1,
      particleScale: 1,
      shadowScale: 1,
      farScale: 1,
      fogScale: 1,
      lodBias: 1,
    }).postLite).toBe(false);
  });
});
