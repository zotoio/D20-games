export const SIM_DT = 1 / 60;
export const DEFAULT_SEED = 1984;

export const STORAGE_KEYS = {
  save: "quiet-hours/save-v1",
  settings: "quiet-hours/settings-v1",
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
  maxParticles: 96,
  paperGrainScale: 1.0,
} as const;
