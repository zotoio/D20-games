import { describe, expect, it } from "vitest";
import {
  classifyDevice,
  DEFAULT_BUDGETS,
  effectivePixelRatio,
  loadQualityOverride,
  MOBILE_PRESET,
  parseQualityOverride,
  ResolutionGovernor,
  resolveQualityPreset,
  saveQualityOverride,
  type DeviceSignals,
} from "../src/index.ts";

const desktopSignals = (over: Partial<DeviceSignals> = {}): DeviceSignals => ({
  coarsePointer: false,
  anyCoarsePointer: false,
  maxTouchPoints: 0,
  hasTouchStart: false,
  userAgentDataMobile: false,
  viewportWidth: 1920,
  viewportHeight: 1080,
  devicePixelRatio: 1,
  deviceMemoryGb: 16,
  hardwareConcurrency: 16,
  gpuRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)",
  ...over,
});

const phoneSignals = (over: Partial<DeviceSignals> = {}): DeviceSignals => ({
  coarsePointer: true,
  anyCoarsePointer: true,
  maxTouchPoints: 5,
  hasTouchStart: true,
  userAgentDataMobile: true,
  viewportWidth: 390,
  viewportHeight: 844,
  devicePixelRatio: 3,
  deviceMemoryGb: 6,
  hardwareConcurrency: 6,
  gpuRenderer: "Apple GPU",
  ...over,
});

describe("@demos/quality detection & preset selection", () => {
  it("keeps desktop RTX GPUs on Ultra even with touch screen present", () => {
    const profile = classifyDevice(desktopSignals({ maxTouchPoints: 10, hasTouchStart: true }));
    expect(profile.isMobile).toBe(false);
    expect(profile.isSoftwareRenderer).toBe(false);
    expect(profile.recommendedPreset).toBe("ultra");
  });

  it("detects phones via UA-CH, coarse pointer, touch, and small viewport", () => {
    expect(classifyDevice(phoneSignals()).recommendedPreset).toBe("mobile");
    expect(
      classifyDevice(
        desktopSignals({
          userAgentDataMobile: undefined,
          coarsePointer: true,
          maxTouchPoints: 5,
          viewportWidth: 390,
          viewportHeight: 844,
          gpuRenderer: "Adreno (TM) 740",
        }),
      ),
    ).toMatchObject({ isMobile: true, isMobileGpu: true, isLowPower: true, recommendedPreset: "mobile" });
    expect(
      classifyDevice(
        desktopSignals({
          userAgentDataMobile: undefined,
          coarsePointer: false,
          maxTouchPoints: 5,
          hasTouchStart: true,
          viewportWidth: 844,
          viewportHeight: 390,
          gpuRenderer: "Mali-G78",
        }),
      ).recommendedPreset,
    ).toBe("mobile");
  });

  it("sends software renderers to low and honors explicit overrides", () => {
    const sw = desktopSignals({ gpuRenderer: "Google SwiftShader" });
    expect(classifyDevice(sw)).toMatchObject({ isSoftwareRenderer: true, isLowPower: true, recommendedPreset: "low" });
    expect(resolveQualityPreset("auto", sw)).toBe("low");
    expect(resolveQualityPreset("auto", phoneSignals())).toBe("mobile");
    expect(resolveQualityPreset("ultra", phoneSignals())).toBe("ultra");
    expect(resolveQualityPreset("mobile", desktopSignals())).toBe("mobile");
  });

  it("detects low-power desktops via memory/concurrency hints", () => {
    const weak = desktopSignals({ deviceMemoryGb: 4, hardwareConcurrency: 2 });
    expect(classifyDevice(weak)).toMatchObject({ isLowPower: true, recommendedPreset: "low" });
  });

  it("caps mobile pixel ratio at 1.5 and scales desktop cleanly", () => {
    expect(MOBILE_PRESET.maxPixelRatio).toBe(1.5);
    expect(effectivePixelRatio(3, MOBILE_PRESET)).toBe(1.5);
    expect(effectivePixelRatio(3, MOBILE_PRESET, 0.7)).toBe(1.05);
    expect(effectivePixelRatio(3, DEFAULT_BUDGETS.ultra)).toBe(2.0);
  });
});

describe("@demos/quality persistence", () => {
  it("persists valid overrides and falls back to auto on invalid storage payloads", () => {
    const map = new Map<string, string>();
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    expect(loadQualityOverride("test.q", store)).toBe("auto");
    expect(saveQualityOverride("test.q", "mobile", store)).toBe(true);
    expect(loadQualityOverride("test.q", store)).toBe("mobile");
    expect(parseQualityOverride("standard")).toBe("medium");
    expect(parseQualityOverride('{"version":1,"override":"high"}')).toBe("high");
    expect(parseQualityOverride('{"version":1,"override":"bogus"}')).toBe("auto");
    expect(parseQualityOverride('{"version":1,"override":"low","extra":1}')).toBe("auto");
    expect(parseQualityOverride("{broken")).toBe("auto");
  });
});

describe("ResolutionGovernor", () => {
  it("caps mobile pixel ratio, downscales with hysteresis, and ignores outlier frames", () => {
    const gov = new ResolutionGovernor({
      basePixelRatio: 3,
      maxPixelRatio: 1.5,
      minPixelRatio: 0.75,
      slowMs: 21,
      fastMs: 14.5,
      downStep: 0.1,
      upStep: 0.05,
      downHoldSec: 0.4,
      upHoldSec: 1.0,
      cooldownSec: 0.5,
      warmupSec: 0,
    });
    expect(gov.pixelRatio).toBe(1.5);
    // Outlier frames (tab switch) must never trigger scaling
    expect(gov.step(1.2).changed).toBe(false);
    expect(gov.pixelRatio).toBe(1.5);

    // Sustained slow frames (~33ms = 30fps) step down once after hold window
    let dropped = 0;
    for (let i = 0; i < 40; i++) {
      if (gov.step(0.033).direction === "down") dropped++;
    }
    expect(dropped).toBeGreaterThanOrEqual(1);
    expect(gov.pixelRatio).toBeLessThan(1.5);
    expect(gov.pixelRatio).toBeGreaterThanOrEqual(0.75);

    const low = gov.pixelRatio;
    // Brief fast frames below upHoldSec must NOT immediately upscale (hysteresis)
    for (let i = 0; i < 10; i++) gov.step(0.012);
    expect(gov.pixelRatio).toBe(low);

    // Sustained fast frames upscale smoothly back toward cap
    for (let i = 0; i < 400; i++) gov.step(0.01);
    expect(gov.pixelRatio).toBe(1.5);
  });

  it("ignores initial warmup hitches and recovers gently on vsynced 60Hz displays", () => {
    const gov = new ResolutionGovernor({
      basePixelRatio: 1,
      maxPixelRatio: 2,
      minPixelRatio: 0.65,
      warmupSec: 2.0,
      downHoldSec: 0.4,
      upHoldSec: 1.0,
      cooldownSec: 0.5,
    });
    for (let i = 0; i < 30; i++) gov.step(0.05);
    expect(gov.pixelRatio).toBe(1);

    // Drop once after sustained slow post-warmup frames
    for (let i = 0; i < 40; i++) gov.step(0.033);
    expect(gov.pixelRatio).toBeLessThan(1);

    // Steady vsynced 60fps (16.67ms) recovers back up to ceiling instead of ratcheting down forever
    for (let i = 0; i < 500; i++) gov.step(1 / 60);
    expect(gov.pixelRatio).toBe(1);
  });
});
