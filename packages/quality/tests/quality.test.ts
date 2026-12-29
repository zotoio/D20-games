import { describe, expect, it } from "vitest";
import {
  AdaptiveGovernor,
  classifyDevice,
  collectCapabilitySignals,
  DEFAULT_BUDGETS,
  deviceFingerprint,
  effectivePixelRatio,
  loadQualityOverride,
  loadSettledLevel,
  mapCapabilityToPreset,
  MOBILE_PRESET,
  parseQualityOverride,
  ResolutionGovernor,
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
    const host = globalThis as typeof globalThis & { window?: { __ADAPTIVE_QUALITY__?: { frameCount?: number; frameTrace?: number[] } } };
    const previous = host.window;
    host.window = {};
    try {
      session.step(1 / 60);
      session.step(1 / 30);
      expect(session.preset).toBe("ultra");
      expect(host.window.__ADAPTIVE_QUALITY__?.frameCount).toBe(2);
      expect(host.window.__ADAPTIVE_QUALITY__?.frameTrace).toEqual([16.67, 33.33]);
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

  it("disables stepping when the player picks a manual override", () => {
    const gov = new AdaptiveGovernor({ preset: "low", override: "low", basePixelRatio: 1 });
    for (let i = 0; i < 240; i++) gov.step(0.04);
    expect(gov.currentStep).toBe(0);
    expect(gov.step(0.04).governorEnabled).toBe(false);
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
