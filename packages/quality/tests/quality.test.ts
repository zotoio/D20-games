import { describe, expect, it } from "vitest";
import {
  AdaptiveGovernor,
  AdaptiveSession,
  capPixelRatio,
  classifyDevice,
  collectCapabilitySignals,
  DEFAULT_BUDGETS,
  deviceFingerprint,
  drawingPixelCount,
  effectivePixelRatio,
  FramePacer,
  igpuPixelBudget,
  loadQualityOverride,
  loadSettledLevel,
  mapCapabilityToPreset,
  MOBILE_PRESET,
  parseQualityOverride,
  resolveGpuTier,
  resolveQualityPreset,
  saveQualityOverride,
  saveSettledLevel,
  tierFromBenchmark,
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

  it("keeps an RTX 4090 on Ultra at 4K", () => {
    const profile = classifyDevice(
      desktopSignals({
        viewportWidth: 3840,
        viewportHeight: 2160,
        screenWidth: 3840,
        screenHeight: 2160,
        devicePixelRatio: 1,
      }),
    );
    expect(profile.recommendedPreset).toBe("ultra");
  });
});

describe("capability tier mapping", () => {
  it("maps known GPUs and the benchmark fallback onto Auto presets", () => {
    expect(resolveGpuTier("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)")).toBe("ultra");
    expect(resolveGpuTier("Google SwiftShader")).toBe("software");
    expect(resolveGpuTier("Intel UHD Graphics 620")).toBe("low");
    expect(resolveGpuTier("")).toBe("ultra");
    expect(resolveGpuTier("ANGLE (NVIDIA, Vulkan 1.4.312 (NVIDIA NVIDIA GeForce RTX 4090 (0x00002684)), NVIDIA)")).toBe("ultra");
    expect(tierFromBenchmark(3)).toBe("ultra");
    expect(tierFromBenchmark(20)).toBe("low");
    expect(mapCapabilityToPreset(collectCapabilitySignals("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)")).preset).toBe("ultra");
    expect(
      mapCapabilityToPreset({
        ...collectCapabilitySignals("Intel UHD Graphics 620"),
        coarsePointer: false,
        userAgentDataMobile: false,
        viewportWidth: 1920,
        viewportHeight: 1080,
        devicePixelRatio: 1,
        hardwareConcurrency: 8,
        deviceMemoryGb: 8,
        gpuTier: "low",
      }).preset,
    ).toBe("low");
    expect(classifyDevice(phoneSignals()).recommendedPreset).toBe("mobile");
  });

  it("demotes Auto when Save-Data or a low unplugged battery is present", () => {
    const base = collectCapabilitySignals("ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)");
    expect(mapCapabilityToPreset({ ...base, gpuTier: "ultra", saveData: true }).preset).toBe("high");
    expect(mapCapabilityToPreset({ ...base, gpuTier: "ultra", charging: false, batteryLevel: 0.1 }).preset).toBe("high");
  });

  it("stores a settled level only for the matching device fingerprint", () => {
    const map = new Map<string, string>();
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    const fingerprint = deviceFingerprint({
      gpuRenderer: "RTX 4090",
      viewportWidth: 1920,
      viewportHeight: 1080,
      devicePixelRatio: 1,
    });
    expect(saveSettledLevel("settled", { fingerprint, preset: "high", stepIndex: 2 }, store)).toBe(true);
    expect(loadSettledLevel("settled", fingerprint, store)).toEqual({ fingerprint, preset: "high", stepIndex: 2 });
    expect(loadSettledLevel("settled", "other", store)).toBeNull();
  });
});

describe("AdaptiveGovernor hysteresis", () => {
  it("holds through a short hitch, drops after 2s below target, and raises only after 8s of headroom", () => {
    const gov = new AdaptiveGovernor({
      preset: "ultra",
      override: "auto",
      basePixelRatio: 1,
      cooldownSec: 0,
      warmupSec: 0,
    });
    for (let i = 0; i < 90; i++) gov.step(1 / 60);
    expect(gov.currentStep).toBe(0);

    for (let i = 0; i < 60; i++) gov.step(0.028);
    expect(gov.currentStep).toBe(0);

    let dropped = 0;
    for (let i = 0; i < 180; i++) {
      gov.step(0.028);
      if (gov.currentStep > 0) {
        dropped = gov.currentStep;
        break;
      }
    }
    expect(dropped).toBeGreaterThanOrEqual(1);

    // Flush the p90 window at the 60 fps hold band before measuring raise hysteresis.
    for (let i = 0; i < 180; i++) gov.step(1 / 60);
    expect(gov.currentStep).toBe(dropped);

    for (let i = 0; i < 300; i++) gov.step(1 / 60);
    expect(gov.currentStep).toBe(dropped);

    for (let i = 0; i < 700; i++) gov.step(1 / 60);
    expect(gov.currentStep).toBeLessThan(dropped);
  });

  it("holds Ultra through vsynced 60 fps frames", () => {
    const gov = new AdaptiveGovernor({ preset: "ultra", override: "auto", basePixelRatio: 1, warmupSec: 0 });
    for (let i = 0; i < 600; i++) gov.step(1 / 60);
    expect(gov.currentStep).toBe(0);
  });

  it("demotes the Auto preset after every governor step is exhausted", async () => {
    const { AdaptiveSession } = await import("../src/index.ts");
    const session = new AdaptiveSession({
      storageKey: "test.demote",
      override: "auto",
      gpuRenderer: "Intel Iris Xe Graphics",
      basePixelRatio: 1,
      storage: { getItem: () => null, setItem: () => {} },
    });
    expect(session.preset).toBe("medium");
    for (let i = 0; i < 2400; i++) session.step(0.04);
    expect(["low", "medium"]).toContain(session.preset);
    expect(session.preset).toBe("low");
  });

  it("still drops when gameplay frames are slower than 250 ms", () => {
    const gov = new AdaptiveGovernor({
      preset: "medium",
      override: "auto",
      basePixelRatio: 1,
      cooldownSec: 0,
      warmupSec: 0,
    });
    for (let i = 0; i < 180; i++) gov.step(0.4);
    expect(gov.currentStep).toBeGreaterThanOrEqual(1);
  });

  it("records game-loop frame intervals for QA", async () => {
    const { AdaptiveSession } = await import("../src/index.ts");
    const session = new AdaptiveSession({
      storageKey: "test.trace",
      override: "auto",
      gpuRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)",
      basePixelRatio: 1,
      storage: { getItem: () => null, setItem: () => {} },
    });
    const host = globalThis as typeof globalThis & {
      window?: { __ADAPTIVE_QUALITY__?: { frameCount?: number; frameTrace?: number[] } };
    };
    const previous = host.window;
    const stub: { __ADAPTIVE_QUALITY__?: { frameCount?: number; frameTrace?: number[] } } = {};
    host.window = stub as typeof host.window;
    try {
      session.step(1 / 60);
      session.step(1 / 30);
      expect(session.preset).toBe("ultra");
      expect(stub.__ADAPTIVE_QUALITY__?.frameCount).toBe(2);
      expect(stub.__ADAPTIVE_QUALITY__?.frameTrace).toEqual([16.67, 33.33]);
    } finally {
      host.window = previous;
    }
  });

  it("keeps a non-mobile session on its budget frame rate when pace is requested", async () => {
    const { AdaptiveSession } = await import("../src/index.ts");
    const session = new AdaptiveSession({
      storageKey: "test.pace-desktop",
      override: "ultra",
      gpuRenderer: "NVIDIA GeForce RTX 4090",
      basePixelRatio: 1,
      storage: { getItem: () => null, setItem: () => {} },
      fpsPolicy: "pace",
      targetFps: 40,
      floorFps: 30,
    });
    expect(session.preset).toBe("ultra");
    expect(session.fpsPolicy).toBe("quality");
    expect(session.targetFps).toBe(60);
  });

  it("locks a paced frame rate before dropping quality", () => {
    const gov = new AdaptiveGovernor({
      preset: "mobile",
      override: "auto",
      basePixelRatio: 1,
      targetFps: 40,
      floorFps: 30,
      fpsPolicy: "pace",
      cooldownSec: 0,
      warmupSec: 0,
    });
    for (let i = 0; i < 180; i++) gov.step(0.034);
    expect(gov.currentStep).toBe(0);
    expect(gov.targetFps).toBe(30);
  });

  it("paces mobile from 60 to 40 to 30 before any quality step", () => {
    const gov = new AdaptiveGovernor({
      preset: "mobile",
      override: "auto",
      basePixelRatio: 1,
      targetFps: 60,
      floorFps: 30,
      fpsPolicy: "pace",
      cooldownSec: 0,
      warmupSec: 0,
    });
    for (let i = 0; i < 180; i++) gov.step(0.022);
    expect(gov.currentStep).toBe(0);
    expect(gov.targetFps).toBe(40);
    for (let i = 0; i < 180; i++) gov.step(0.03);
    expect(gov.currentStep).toBe(0);
    expect(gov.targetFps).toBe(30);
  });

  it("drops sooner when p99 shows repeated hitches even if p90 is only slightly slow", () => {
    const gov = new AdaptiveGovernor({
      preset: "ultra",
      override: "auto",
      basePixelRatio: 1,
      cooldownSec: 0,
      warmupSec: 0,
    });
    for (let i = 0; i < 80; i++) gov.step(i % 10 === 0 ? 0.09 : 0.018);
    expect(gov.currentStep).toBeGreaterThanOrEqual(1);
  });

  it("holds the frame rate through isolated p99 hitches while p90 stays on target", () => {
    const gov = new AdaptiveGovernor({
      preset: "mobile",
      override: "auto",
      basePixelRatio: 1,
      cooldownSec: 0,
      warmupSec: 0,
      fpsPolicy: "pace",
      targetFps: 60,
      floorFps: 30,
    });
    for (let i = 0; i < 180; i++) gov.step(i % 30 === 0 ? 0.1 : 1 / 60);
    expect(gov.targetFps).toBe(60);
    expect(gov.currentStep).toBe(0);
  });

  it("disables stepping when the player picks a manual override", () => {
    const gov = new AdaptiveGovernor({ preset: "low", override: "low", basePixelRatio: 1 });
    for (let i = 0; i < 240; i++) gov.step(0.04);
    expect(gov.currentStep).toBe(0);
    expect(gov.step(0.04).governorEnabled).toBe(false);
  });

  it("still paces fps on a manual mobile override without dropping quality steps", () => {
    const gov = new AdaptiveGovernor({
      preset: "low",
      override: "low",
      basePixelRatio: 1,
      targetFps: 60,
      floorFps: 30,
      fpsPolicy: "pace",
      cooldownSec: 0,
      warmupSec: 0,
    });
    for (let i = 0; i < 180; i++) gov.step(0.022);
    expect(gov.currentStep).toBe(0);
    expect(gov.targetFps).toBe(40);
    for (let i = 0; i < 180; i++) gov.step(0.03);
    expect(gov.currentStep).toBe(0);
    expect(gov.targetFps).toBe(30);
    expect(gov.step(0.03).governorEnabled).toBe(false);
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

describe("integrated GPU pixel budget", () => {
  it("caps UHD 630 at 4K to 1.0–1.5 megapixels and leaves an RTX 4090 uncapped", () => {
    const uhd = {
      gpuRenderer: "Intel UHD Graphics 630",
      viewportWidth: 3840,
      viewportHeight: 2160,
      devicePixelRatio: 1,
      screenWidth: 3840,
      screenHeight: 2160,
    };
    const budget = igpuPixelBudget(uhd);
    expect(budget).toBeGreaterThanOrEqual(1_000_000);
    expect(budget).toBeLessThanOrEqual(1_500_000);
    const ratio = capPixelRatio(3840, 2160, 1, budget);
    const pixels = drawingPixelCount(3840, 2160, ratio);
    expect(pixels).toBeGreaterThanOrEqual(1_000_000);
    expect(pixels).toBeLessThanOrEqual(1_500_000);
    expect(
      igpuPixelBudget({
        gpuRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)",
        viewportWidth: 3840,
        viewportHeight: 2160,
        devicePixelRatio: 1,
      }),
    ).toBeNull();
  });

  it("starts a paced mobile session at 60 fps", () => {
    const session = new AdaptiveSession({
      storageKey: "test.mobile-pace",
      override: "mobile",
      gpuRenderer: "Apple GPU",
      basePixelRatio: 3,
      storage: { getItem: () => null, setItem: () => {} },
      fpsPolicy: "pace",
    });
    expect(session.preset).toBe("mobile");
    expect(session.fpsPolicy).toBe("pace");
    expect(session.targetFps).toBe(60);
  });

  it("keeps the mobile fps lock when a phone player picks a manual Low tier", () => {
    const previousWindow = globalThis.window;
    const previousNavigator = globalThis.navigator;
    const stubWindow = {
      innerWidth: 390,
      innerHeight: 844,
      devicePixelRatio: 3,
      matchMedia: (query: string) => ({ matches: query.includes("coarse") }),
      screen: { width: 390, height: 844 },
      ontouchstart: null,
    };
    const stubNavigator = {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      maxTouchPoints: 5,
      userAgentData: { mobile: true },
      hardwareConcurrency: 6,
      deviceMemory: 6,
    };
    Object.defineProperty(globalThis, "window", { value: stubWindow, configurable: true });
    Object.defineProperty(globalThis, "navigator", { value: stubNavigator, configurable: true });
    try {
      const session = new AdaptiveSession({
        storageKey: "test.mobile-manual-low",
        override: "low",
        gpuRenderer: "Apple GPU",
        basePixelRatio: 3,
        storage: { getItem: () => null, setItem: () => {} },
        fpsPolicy: "pace",
        floorFps: 30,
      });
      expect(session.preset).toBe("low");
      expect(session.override).toBe("low");
      expect(session.fpsPolicy).toBe("pace");
      expect(session.targetFps).toBe(60);
      for (let i = 0; i < 360; i++) session.step(0.022);
      expect(session.preset).toBe("low");
      expect(session.governor.currentStep).toBe(0);
      expect(session.targetFps).toBe(40);
    } finally {
      Object.defineProperty(globalThis, "window", { value: previousWindow, configurable: true });
      Object.defineProperty(globalThis, "navigator", { value: previousNavigator, configurable: true });
    }
  });

  it("paces 40 fps frames without dropping presents on a 60 fps target", () => {
    const pacer = new FramePacer();
    expect(pacer.step(1 / 60, 60)).toBe(true);
    let drawn = 0;
    for (let i = 0; i < 60; i++) if (pacer.step(1 / 60, 40)) drawn++;
    expect(drawn).toBeGreaterThan(35);
    expect(drawn).toBeLessThan(45);
  });
});
