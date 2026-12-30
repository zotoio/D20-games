import {
  AdaptiveSession,
  extractGpuRenderer,
  type QualityOverride,
  type QualityPresetId,
} from "@demos/quality";
import type { Quality } from "../render/stage.ts";

export const AEGIS_QUALITY_KEY = "aegis-island/quality";

export function createAegisQuality(gpuRenderer: string, override: QualityOverride): AdaptiveSession {
  return new AdaptiveSession({
    storageKey: AEGIS_QUALITY_KEY,
    gpuRenderer,
    override,
    fpsPolicy: "pace",
    floorFps: 30,
  });
}

export function readAegisGpu(gl: WebGLRenderingContext | WebGL2RenderingContext | null): string {
  return extractGpuRenderer(gl);
}

export function aegisOverrideFromSetting(quality: string): QualityOverride {
  if (quality === "auto" || quality === "mobile" || quality === "low" || quality === "medium" || quality === "high" || quality === "ultra") {
    return quality;
  }
  return "auto";
}

export function aegisDrawQuality(preset: QualityPresetId): Quality {
  if (preset === "mobile" || preset === "low") return "low";
  if (preset === "medium") return "medium";
  if (preset === "high") return "high";
  return "ultra";
}
