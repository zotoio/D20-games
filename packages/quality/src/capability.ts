import { classifyDevice, collectDeviceSignals } from "./detect.ts";
import { benchmarkWebGl, readWebGpuAdapter, resolveGpuTier, tierFromRenderer, type GpuTier } from "./gpu.ts";
import type { DeviceSignals, QualityPresetId } from "./types.ts";

export interface PowerSignals {
  batteryLevel?: number;
  charging?: boolean;
  saveData?: boolean;
  reducedMotion?: boolean;
}

export interface CapabilitySignals extends DeviceSignals {
  gpuTier: GpuTier;
  webgpuAdapter?: string;
  benchmarkMs?: number;
  batteryLevel?: number;
  charging?: boolean;
  saveData?: boolean;
  reducedMotion?: boolean;
  pixelLoad: number;
}

export interface CapabilityDecision {
  preset: QualityPresetId;
  gpuTier: GpuTier;
  reasons: string[];
}

const PRESET_RANK: Record<QualityPresetId, number> = {
  low: 0,
  mobile: 1,
  medium: 2,
  high: 3,
  ultra: 4,
};

/** Collects capability signals, including optional power and motion preferences. */
export function collectCapabilitySignals(
  gpuRenderer = "",
  extra: PowerSignals & { webgpuAdapter?: string; benchmarkMs?: number } = {},
): CapabilitySignals {
  const base = collectDeviceSignals(gpuRenderer);
  const power = { ...readPowerSignals(), ...extra };
  const gpuTier = resolveGpuTier(gpuRenderer || extra.webgpuAdapter || "", extra.benchmarkMs);
  return {
    ...base,
    gpuTier,
    webgpuAdapter: extra.webgpuAdapter,
    benchmarkMs: extra.benchmarkMs,
    batteryLevel: power.batteryLevel,
    charging: power.charging,
    saveData: power.saveData,
    reducedMotion: power.reducedMotion,
    pixelLoad: base.viewportWidth * base.viewportHeight * base.devicePixelRatio * base.devicePixelRatio,
  };
}

/** Reads Save-Data and prefers-reduced-motion synchronously. Battery is filled by `readBatterySignals`. */
export function readPowerSignals(): PowerSignals {
  if (typeof window === "undefined" || typeof navigator === "undefined") return {};
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  const reducedMotion =
    typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
  return {
    saveData: nav.connection?.saveData === true,
    reducedMotion,
  };
}

/** Battery API snapshot. Resolves empty when the API is missing or blocked. */
export async function readBatterySignals(): Promise<PowerSignals> {
  const nav = navigator as Navigator & {
    getBattery?: () => Promise<{ level: number; charging: boolean }>;
  };
  if (typeof nav.getBattery !== "function") return {};
  try {
    const battery = await nav.getBattery();
    return { batteryLevel: battery.level, charging: battery.charging };
  } catch {
    return {};
  }
}

/**
 * Maps capability signals to Mobile, Low, Medium, High, or Ultra.
 * Phones stay on Mobile. Software and very weak machines start at Low.
 * A 4090-class desktop stays Ultra unless power-saving signals demote it.
 */
export function mapCapabilityToPreset(signals: CapabilitySignals, desktopDefault: QualityPresetId = "ultra"): CapabilityDecision {
  const reasons: string[] = [];
  const profile = classifyDevice(signals, desktopDefault);
  let preset: QualityPresetId = profile.recommendedPreset;
  if (profile.isSoftwareRenderer || signals.gpuTier === "software") reasons.push("software-gpu");
  else if (profile.isMobile) reasons.push("mobile-device");
  else reasons.push(`gpu-${signals.gpuTier}`);

  if (signals.saveData || signals.reducedMotion) {
    preset = demote(preset);
    reasons.push(signals.saveData ? "save-data" : "reduced-motion");
  }
  if (signals.charging === false && signals.batteryLevel !== undefined && signals.batteryLevel <= 0.2) {
    preset = demote(preset);
    reasons.push("low-battery");
  }

  return { preset, gpuTier: signals.gpuTier, reasons };
}

function demote(preset: QualityPresetId): QualityPresetId {
  if (preset === "ultra") return "high";
  if (preset === "high") return "medium";
  if (preset === "medium") return "low";
  if (preset === "mobile") return "mobile";
  return "low";
}

/** Stable device fingerprint from GPU, screen size, and DPR. */
export function deviceFingerprint(signals: Pick<CapabilitySignals, "gpuRenderer" | "viewportWidth" | "viewportHeight" | "devicePixelRatio">): string {
  const gpu = (signals.gpuRenderer ?? "unknown").replace(/\s+/g, " ").trim().toLowerCase();
  return `${gpu}|${Math.round(signals.viewportWidth)}x${Math.round(signals.viewportHeight)}@${signals.devicePixelRatio}`;
}

/** Async startup probe: WebGL renderer, optional WebGPU label, benchmark fallback, and battery. */
export async function probeCapability(gpuRenderer = ""): Promise<CapabilitySignals> {
  const webgpuAdapter = await readWebGpuAdapter();
  const renderer = gpuRenderer || webgpuAdapter;
  const known = tierFromRenderer(renderer);
  const benchmarkMs = known == null ? (benchmarkWebGl() ?? undefined) : undefined;
  const battery = await readBatterySignals();
  return collectCapabilitySignals(renderer, { ...battery, webgpuAdapter, benchmarkMs });
}

export function presetRank(preset: QualityPresetId): number {
  return PRESET_RANK[preset];
}
