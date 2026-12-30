import { AdaptiveGovernor, classifyDevice } from "@demos/quality";
import { describe, expect, it } from "vitest";
import { createQuietQuality, quietDrawQuality, quietOverrideFromSetting, quietOverrideNeedsReset } from "../src/app/quality.ts";
import { defaultSettings } from "../src/world/narrative.ts";

describe("Quiet Hours quality", () => {
  it("defaults to Auto and maps Mobile onto the standard sketch budget", () => {
    expect(defaultSettings().graphicsQuality).toBe("auto");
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
    const phone = createQuietQuality("Apple GPU", "mobile");
    expect(phone.preset).toBe("mobile");
    expect(phone.fpsPolicy).toBe("pace");
    expect(phone.targetFps).toBe(60);
    expect(quietDrawQuality("mobile")).toBe("standard");
    expect(quietDrawQuality("ultra")).toBe("ultra");
  });

  it("steps the governor down after sustained slow frames and keeps a manual override locked", () => {
    const gov = new AdaptiveGovernor({ preset: "high", override: "auto", basePixelRatio: 1, warmupSec: 0, cooldownSec: 0 });
    for (let i = 0; i < 180; i++) gov.step(0.03);
    expect(gov.currentStep).toBeGreaterThan(0);
    const locked = new AdaptiveGovernor({ preset: "ultra", override: "ultra", basePixelRatio: 1, warmupSec: 0 });
    for (let i = 0; i < 180; i++) locked.step(0.03);
    expect(locked.currentStep).toBe(0);
  });

  it("resets the governor only when the graphics override actually changes", () => {
    expect(quietOverrideNeedsReset("auto", "auto")).toBe(false);
    expect(quietOverrideNeedsReset("auto", "high")).toBe(true);
    expect(quietOverrideFromSetting("standard")).toBe("low");
    const session = createQuietQuality("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)", "high");
    expect(session.pixelRatio).toBeGreaterThan(0);
  });
});
