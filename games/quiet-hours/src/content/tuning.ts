export const SIM_DT = 1 / 60;
export const DEFAULT_SEED = 1984;

export const STORAGE_KEYS = {
  save: "quiet-hours/save-v1",
  settings: "quiet-hours/settings-v1",
  seenHelp: "quiet-hours/help-seen-v1",
} as const;

export const AUDIO_DEFAULTS = {
  masterVolume: 0.65,
  musicVolume: 0.62,
  foleyVolume: 0.78,
  ambientIntensity: 0.75,
  crossfadeSeconds: 1.6,
} as const;

export const RENDER_TUNING = {
  atmosphereBlendRate: 2.2,
  maxParticles: 112,
  paperGrainScale: 1.0,
} as const;

export const GUIDANCE_TUNING = {
  waitingShimmerDelaySec: 4.5,
  beckonCooldownSec: 1.4,
  rippleLifetimeSec: 1.05,
  filamentLifetimeSec: 0.95,
  trailMaxPoints: 28,
} as const;

export interface AudioEnergyBands {
  readonly bass: number; // 0..1 low warmth driving lantern light & paper breath
  readonly mid: number; // 0..1 piano/cello body driving wash blooms
  readonly high: number; // 0..1 chimes/rain/glass driving sparkle & rain shimmer
  readonly shimmer: number; // 0..1 gentle smoothed spectral shimmer
  readonly energy: number; // 0..1 overall energy
}

export const SILENT_ENERGY_BANDS: AudioEnergyBands = {
  bass: 0,
  mid: 0,
  high: 0,
  shimmer: 0,
  energy: 0,
};
