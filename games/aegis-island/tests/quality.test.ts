import { AdaptiveGovernor, classifyDevice } from "@demos/quality";
import { describe, expect, it } from "vitest";
import { aegisDrawQuality, aegisGovernorDt, createAegisQuality } from "../src/app/quality.ts";
import { defaultSettings } from "../src/game/settings.ts";

describe("Aegis Island quality", () => {
  it("defaults to Auto and maps Mobile onto a lighter island preset locked at 30 fps", () => {
    expect(defaultSettings().quality).toBe("auto");
    expect(
      classifyDevice({
        coarsePointer: false,
        maxTouchPoints: 0,
        hasTouchStart: false,
        viewportWidth: 3840,
        viewportHeight: 2160,
        devicePixelRatio: 1,
        hardwareConcurrency: 16,
        deviceMemoryGb: 16,
        gpuRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)",
      }).recommendedPreset,
    ).toBe("ultra");
    const phone = createAegisQuality("Adreno (TM) 740", "mobile");
    expect(phone.preset).toBe("mobile");
    expect(phone.fpsPolicy).toBe("pace");
    expect(phone.targetFps).toBe(30);
    expect(aegisDrawQuality("mobile")).toBe("mobile");
    expect(aegisDrawQuality("low")).toBe("low");
    expect(aegisDrawQuality("ultra")).toBe("ultra");
    expect(aegisGovernorDt(1 / 30, "30")).toBeCloseTo(1 / 60, 5);
    expect(aegisGovernorDt(1 / 60, "none")).toBeCloseTo(1 / 60, 5);
  });

  it("keeps the Aegis mobile fps lock when the phone player picks Low", () => {
    const previousWindow = globalThis.window;
    const previousNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, "window", {
      value: {
        innerWidth: 390,
        innerHeight: 844,
        devicePixelRatio: 3,
        matchMedia: (query: string) => ({ matches: query.includes("coarse") }),
        screen: { width: 390, height: 844 },
        ontouchstart: null,
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, "navigator", {
      value: {
        userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
        maxTouchPoints: 5,
        userAgentData: { mobile: true },
        hardwareConcurrency: 6,
        deviceMemory: 6,
      },
      configurable: true,
    });
    try {
      const phone = createAegisQuality("Adreno (TM) 740", "low");
      expect(phone.preset).toBe("low");
      expect(phone.fpsPolicy).toBe("pace");
      expect(phone.targetFps).toBe(30);
    } finally {
      Object.defineProperty(globalThis, "window", { value: previousWindow, configurable: true });
      Object.defineProperty(globalThis, "navigator", { value: previousNavigator, configurable: true });
    }
  });

  it("steps the governor down after sustained slow frames and keeps a manual override locked", () => {
    const gov = new AdaptiveGovernor({ preset: "ultra", override: "auto", basePixelRatio: 1, warmupSec: 0, cooldownSec: 0 });
    for (let i = 0; i < 180; i++) gov.step(0.03);
    expect(gov.currentStep).toBeGreaterThan(0);
    const locked = new AdaptiveGovernor({ preset: "ultra", override: "ultra", basePixelRatio: 1, warmupSec: 0 });
    for (let i = 0; i < 180; i++) locked.step(0.03);
    expect(locked.currentStep).toBe(0);
  });
});
