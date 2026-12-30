import { AdaptiveGovernor, type AdaptiveFrame, type AdaptiveView, type FpsPolicy } from "./adaptive.ts";
import {
  collectCapabilitySignals,
  deviceFingerprint,
  mapCapabilityToPreset,
  probeCapability,
  readBatterySignals,
  type CapabilitySignals,
} from "./capability.ts";
import { classifyDevice } from "./detect.ts";
import { drawingPixelCount, igpuPixelBudget } from "./pixel.ts";
import { loadQualityOverride, saveQualityOverride, type StorageLike } from "./persist.ts";
import { loadSettledLevel, saveSettledLevel } from "./settled.ts";
import type { QualityOverride, QualityPresetId } from "./types.ts";

const DEMOTE: Record<QualityPresetId, QualityPresetId> = {
  ultra: "high",
  high: "medium",
  medium: "low",
  low: "low",
  mobile: "mobile",
};

export interface AdaptiveBoot {
  override: QualityOverride;
  preset: QualityPresetId;
  startPreset: QualityPresetId;
  fingerprint: string;
  stepIndex: number;
  signals: CapabilitySignals;
  reasons: string[];
  pixelBudget: number | null;
}

export interface AdaptiveSessionOptions {
  storageKey: string;
  settledKey?: string;
  gpuRenderer?: string;
  override?: QualityOverride;
  basePixelRatio?: number;
  storage?: StorageLike | null;
  targetFps?: number;
  fpsPolicy?: FpsPolicy;
  floorFps?: number;
  raiseHoldSec?: number;
}

/** QA-only renderer override from `?qaGpu=`. Empty in normal play. */
export function readQaGpuOverride(): string {
  if (typeof location === "undefined") return "";
  try {
    return new URLSearchParams(location.search).get("qaGpu") ?? "";
  } catch {
    return "";
  }
}

/** Sync Auto boot: capability preset, then a settled level for this device fingerprint. */
export function bootAdaptiveQuality(options: AdaptiveSessionOptions): AdaptiveBoot {
  const gpu = readQaGpuOverride() || options.gpuRenderer || "";
  const override = options.override ?? loadQualityOverride(options.storageKey, options.storage ?? undefined);
  const signals = collectCapabilitySignals(gpu);
  const decision = mapCapabilityToPreset(signals);
  const fingerprint = deviceFingerprint(signals);
  const settledKey = options.settledKey ?? `${options.storageKey}.settled`;
  const settled = override === "auto" ? loadSettledLevel(settledKey, fingerprint, options.storage ?? undefined) : null;
  const preset = override === "auto" ? (settled?.preset ?? decision.preset) : override;
  return {
    override,
    preset,
    startPreset: decision.preset,
    fingerprint,
    stepIndex: settled?.stepIndex ?? 0,
    signals,
    reasons: decision.reasons,
    pixelBudget: igpuPixelBudget(signals),
  };
}

/** Async boot that also reads WebGPU, the benchmark fallback, and the Battery API. */
export async function bootAdaptiveQualityAsync(options: AdaptiveSessionOptions): Promise<AdaptiveBoot> {
  const gpu = readQaGpuOverride() || options.gpuRenderer || "";
  const override = options.override ?? loadQualityOverride(options.storageKey, options.storage ?? undefined);
  const signals = await probeCapability(gpu);
  const battery = signals.batteryLevel === undefined ? await readBatterySignals() : {};
  const merged = { ...signals, ...battery };
  const decision = mapCapabilityToPreset(merged);
  const fingerprint = deviceFingerprint(merged);
  const settledKey = options.settledKey ?? `${options.storageKey}.settled`;
  const settled = override === "auto" ? loadSettledLevel(settledKey, fingerprint, options.storage ?? undefined) : null;
  const preset = override === "auto" ? (settled?.preset ?? decision.preset) : override;
  return {
    override,
    preset,
    startPreset: decision.preset,
    fingerprint,
    stepIndex: settled?.stepIndex ?? 0,
    signals: merged,
    reasons: decision.reasons,
    pixelBudget: igpuPixelBudget(merged),
  };
}

export interface AdaptiveQaTrace {
  frameCount: number;
  frameTrace: number[];
}

/** QA snapshot written to `window.__ADAPTIVE_QUALITY__`. */
export function publishAdaptiveQa(
  boot: AdaptiveBoot,
  frame: AdaptiveFrame,
  trace?: AdaptiveQaTrace,
  governor?: AdaptiveGovernor,
): void {
  const host = globalThis as typeof globalThis & { window?: Window & { __ADAPTIVE_QUALITY__?: unknown } };
  if (!host.window) return;
  host.window.__ADAPTIVE_QUALITY__ = {
    startPreset: boot.startPreset,
    preset: boot.preset,
    override: boot.override,
    stepIndex: frame.stepIndex,
    p90Ms: frame.p90Ms,
    pixelRatio: frame.pixelRatio,
    settled: frame.settled,
    reasons: boot.reasons,
    view: frame.view,
    frameCount: trace?.frameCount ?? 0,
    frameTrace: trace?.frameTrace ?? [],
    targetFps: governor?.targetFps,
    fpsPolicy: governor?.fpsPolicy,
    pixelBudget: boot.pixelBudget,
    drawingPixels: drawingPixelCount(boot.signals.viewportWidth, boot.signals.viewportHeight, frame.pixelRatio),
    gpuRenderer: boot.signals.gpuRenderer ?? "",
  };
}

/** Runtime Auto session. Manual overrides disable the governor. */
export class AdaptiveSession {
  readonly storageKey: string;
  readonly settledKey: string;
  boot: AdaptiveBoot;
  governor: AdaptiveGovernor;
  private readonly storage: StorageLike | null | undefined;
  private lastPersist = -1;
  private basePixelRatio: number;
  private frameCount = 0;
  private readonly frameTrace: number[] = [];
  private readonly targetFpsOption: number | undefined;
  private readonly fpsPolicyOption: FpsPolicy | undefined;
  private readonly floorFpsOption: number | undefined;
  private readonly raiseHoldSecOption: number | undefined;

  constructor(options: AdaptiveSessionOptions, boot = bootAdaptiveQuality(options)) {
    this.storageKey = options.storageKey;
    this.settledKey = options.settledKey ?? `${options.storageKey}.settled`;
    this.storage = options.storage;
    this.boot = boot;
    this.targetFpsOption = options.targetFps;
    this.fpsPolicyOption = options.fpsPolicy;
    this.floorFpsOption = options.floorFps;
    this.raiseHoldSecOption = options.raiseHoldSec;
    this.basePixelRatio =
      options.basePixelRatio ?? (typeof window !== "undefined" && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1);
    this.governor = this.makeGovernor();
  }

  get override(): QualityOverride {
    return this.boot.override;
  }

  get preset(): QualityPresetId {
    return this.boot.preset;
  }

  get targetFps(): number {
    return this.governor.targetFps;
  }

  get fpsPolicy(): FpsPolicy {
    return this.governor.fpsPolicy;
  }

  get pixelRatio(): number {
    return this.governor.pixelRatio;
  }

  get scale(): number {
    const cap = Math.min(this.basePixelRatio, this.governor.currentView.dprCap);
    return cap > 0 ? this.governor.pixelRatio / cap : 1;
  }

  setBasePixelRatio(basePixelRatio: number): void {
    this.basePixelRatio = basePixelRatio > 0 ? basePixelRatio : 1;
    this.governor.setBasePixelRatio(this.basePixelRatio);
  }

  setViewport(width: number, height: number): void {
    this.boot = {
      ...this.boot,
      signals: { ...this.boot.signals, viewportWidth: width, viewportHeight: height },
      pixelBudget: igpuPixelBudget({ ...this.boot.signals, viewportWidth: width, viewportHeight: height }),
    };
    this.governor.setViewport(width, height);
    this.governor.setPixelBudget(this.boot.pixelBudget);
  }

  reset(): void {
    this.governor.reset();
  }

  get view(): AdaptiveView {
    return this.governor.currentView;
  }

  setOverride(override: QualityOverride, gpuRenderer = ""): AdaptiveBoot {
    saveQualityOverride(this.storageKey, override, this.storage ?? undefined);
    this.boot = bootAdaptiveQuality({
      storageKey: this.storageKey,
      settledKey: this.settledKey,
      gpuRenderer,
      override,
      storage: this.storage,
    });
    this.governor = this.makeGovernor();
    return this.boot;
  }

  step(dtSec: number): AdaptiveFrame {
    if (Number.isFinite(dtSec) && dtSec > 0 && dtSec <= 1) {
      this.frameCount += 1;
      this.frameTrace.push(Math.round(dtSec * 100000) / 100);
      if (this.frameTrace.length > 480) this.frameTrace.shift();
    }
    let frame = this.governor.step(dtSec);
    if (this.boot.override === "auto" && frame.exhausted) {
      const next = DEMOTE[this.boot.preset];
      if (next !== this.boot.preset) {
        this.boot = { ...this.boot, preset: next, stepIndex: 0 };
        this.governor = this.makeGovernor();
        frame = { ...this.governor.step(Math.min(dtSec, 0.016)), changed: true, direction: "down", exhausted: false };
      }
    }
    publishAdaptiveQa(this.boot, frame, { frameCount: this.frameCount, frameTrace: this.frameTrace.slice() }, this.governor);
    if (this.boot.override === "auto" && frame.settled && frame.stepIndex !== this.lastPersist) {
      saveSettledLevel(
        this.settledKey,
        { fingerprint: this.boot.fingerprint, preset: this.boot.preset, stepIndex: frame.stepIndex },
        this.storage ?? undefined,
      );
      this.lastPersist = frame.stepIndex;
    }
    return frame;
  }

  publish(): void {
    publishAdaptiveQa(
      this.boot,
      {
        view: this.governor.currentView,
        pixelRatio: this.governor.pixelRatio,
        p90Ms: 0,
        stepIndex: this.governor.currentStep,
        changed: false,
        direction: "hold",
        settled: true,
        governorEnabled: this.governor.governorEnabled,
        exhausted: false,
      },
      { frameCount: this.frameCount, frameTrace: this.frameTrace.slice() },
      this.governor,
    );
  }

  /** Pace 60→40→30 on a phone, including when the player locks a manual tier. */
  private paceMobile(): boolean {
    if (this.fpsPolicyOption !== "pace") return false;
    return this.boot.preset === "mobile" || classifyDevice(this.boot.signals).isMobile;
  }

  private makeGovernor(): AdaptiveGovernor {
    return new AdaptiveGovernor({
      preset: this.boot.preset,
      override: this.boot.override,
      basePixelRatio: this.basePixelRatio,
      initialStep: this.boot.override === "auto" ? this.boot.stepIndex : 0,
      targetFps: this.paceMobile() ? (this.targetFpsOption ?? 60) : undefined,
      fpsPolicy: this.paceMobile() ? "pace" : "quality",
      floorFps: this.floorFpsOption,
      raiseHoldSec: this.paceMobile() ? this.raiseHoldSecOption : undefined,
      pixelBudget: this.boot.pixelBudget,
      viewportWidth: this.boot.signals.viewportWidth,
      viewportHeight: this.boot.signals.viewportHeight,
    });
  }
}
