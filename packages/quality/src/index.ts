export { classifyDevice, collectDeviceSignals, extractGpuRenderer, probeQualityPreset, resolveQualityPreset } from "./detect.ts";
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
