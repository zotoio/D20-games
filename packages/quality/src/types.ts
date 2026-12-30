export const QUALITY_PRESETS = ["mobile", "low", "medium", "high", "ultra"] as const;
export type QualityPresetId = (typeof QUALITY_PRESETS)[number];

export const QUALITY_OVERRIDES = ["auto", ...QUALITY_PRESETS] as const;
export type QualityOverride = (typeof QUALITY_OVERRIDES)[number];

export const QUALITY_OVERRIDE_LABELS: Readonly<Record<QualityOverride, string>> = {
  auto: "Auto",
  mobile: "Mobile",
  low: "Low",
  medium: "Medium",
  high: "High",
  ultra: "Ultra",
};

export interface DeviceSignals {
  coarsePointer: boolean;
  anyCoarsePointer?: boolean;
  maxTouchPoints: number;
  hasTouchStart: boolean;
  userAgentDataMobile?: boolean;
  userAgent?: string;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  screenWidth?: number;
  screenHeight?: number;
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
  gpuRenderer?: string;
}

export interface DeviceProfile {
  isSoftwareRenderer: boolean;
  isMobileGpu: boolean;
  isMobileViewport: boolean;
  isTouchPrimary: boolean;
  isMobile: boolean;
  isLowPower: boolean;
  recommendedPreset: QualityPresetId;
}

export interface QualityBudget {
  id: QualityPresetId;
  maxPixelRatio: number;
  minPixelRatio: number;
  anisotropyCap: number;
  farScale: number;
  fogDensityScale: number;
  /** Multiplier < 1 switches LODs (e.g. -lod1 / -lod2) earlier. */
  lodBias: number;
  foliageDensity: number;
  shadowMapSize: number;
  shadowDistanceScale: number;
  shadowCascades: number;
  particleScale: number;
  crowdScale: number;
  fireScale: number;
  lightBudgetScale: number;
  postEnabled: boolean;
  bloomEnabled: boolean;
  samples: number;
  targetFps: number;
  floorFps: number;
}
