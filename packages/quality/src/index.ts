export {
  ADAPTIVE_STEPS,
  AdaptiveGovernor,
  viewForStep,
  type AdaptiveFrame,
  type AdaptiveGovernorOptions,
  type AdaptiveStepId,
  type AdaptiveView,
  type FpsPolicy,
} from "./adaptive.ts";
export {
  collectCapabilitySignals,
  deviceFingerprint,
  mapCapabilityToPreset,
  probeCapability,
  readBatterySignals,
  readPowerSignals,
  type CapabilityDecision,
  type CapabilitySignals,
  type PowerSignals,
} from "./capability.ts";
export { classifyDevice, collectDeviceSignals, extractGpuRenderer, probeQualityPreset, resolveQualityPreset } from "./detect.ts";
export { formatAdaptiveHud, type AdaptiveHudState } from "./hud.ts";
export { FramePacer, fpsLadderForRefresh } from "./pacer.ts";
export {
  capPixelRatio,
  drawingPixelCount,
  igpuPixelBudget,
  IGPU_PIXEL_BUDGET,
  IGPU_PIXEL_BUDGET_MAX,
  IGPU_PIXEL_BUDGET_MIN,
  isIntegratedGpu,
  viewportPixelLoad,
} from "./pixel.ts";
export {
  benchmarkWebGl,
  GPU_TIER_TABLE,
  readWebGpuAdapter,
  resolveGpuTier,
  tierFromBenchmark,
  tierFromRenderer,
  type GpuTier,
} from "./gpu.ts";
export { ResolutionGovernor, type GovernorOptions, type GovernorStep } from "./governor.ts";
export {
  loadQualityOverride,
  normalizePresetId,
  parseQualityOverride,
  QualityOverrideSchema,
  QualityPresetSchema,
  saveQualityOverride,
  type StorageLike,
} from "./persist.ts";
export { loadSettledLevel, saveSettledLevel, type SettledLevel } from "./settled.ts";
export {
  AdaptiveSession,
  bootAdaptiveQuality,
  bootAdaptiveQualityAsync,
  publishAdaptiveQa,
  readQaGpuOverride,
  type AdaptiveBoot,
  type AdaptiveQaTrace,
  type AdaptiveSessionOptions,
} from "./session.ts";
export { DEFAULT_BUDGETS, effectivePixelRatio, MOBILE_PRESET } from "./preset.ts";
export {
  QUALITY_OVERRIDE_LABELS,
  QUALITY_OVERRIDES,
  QUALITY_PRESETS,
  type DeviceProfile,
  type DeviceSignals,
  type QualityBudget,
  type QualityOverride,
  type QualityPresetId,
} from "./types.ts";
