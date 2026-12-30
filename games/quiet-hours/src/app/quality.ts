import {
  AdaptiveSession,
  extractGpuRenderer,
  type QualityOverride,
  type QualityPresetId,
} from "@demos/quality";
import type { GraphicsQuality } from "../world/narrative.ts";

export const QUIET_QUALITY_KEY = "quiet-hours/quality";

export function createQuietQuality(gpuRenderer: string, override: QualityOverride): AdaptiveSession {
  return new AdaptiveSession({
    storageKey: QUIET_QUALITY_KEY,
    gpuRenderer,
    override,
    fpsPolicy: "pace",
    floorFps: 30,
  });
}

export function readQuietGpu(gl: WebGLRenderingContext | WebGL2RenderingContext | null): string {
  return extractGpuRenderer(gl);
}

export function quietOverrideFromSetting(quality: GraphicsQuality): QualityOverride {
  if (quality === "standard") return "low";
  return quality;
}

export function quietOverrideNeedsReset(current: QualityOverride, quality: GraphicsQuality): boolean {
  return quietOverrideFromSetting(quality) !== current;
}

export function quietDrawQuality(preset: QualityPresetId): "ultra" | "high" | "standard" {
  if (preset === "ultra") return "ultra";
  if (preset === "high" || preset === "medium") return "high";
  return "standard";
}
