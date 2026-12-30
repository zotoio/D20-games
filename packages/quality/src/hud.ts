import type { QualityOverride, QualityPresetId } from "./types.ts";

export interface AdaptiveHudState {
  preset: QualityPresetId;
  override: QualityOverride;
  fps: number;
  targetFps: number;
}

/** Compact settings/HUD label: `Ultra · 60 fps` or `Auto · Mobile · 40 fps`. */
export function formatAdaptiveHud(state: AdaptiveHudState): string {
  const fps = Number.isFinite(state.fps) ? Math.max(0, Math.round(state.fps)) : 0;
  const tier = state.preset[0]!.toUpperCase() + state.preset.slice(1);
  if (state.override === "auto") return `Auto · ${tier} · ${fps} fps`;
  return `${tier} · ${fps} fps`;
}
