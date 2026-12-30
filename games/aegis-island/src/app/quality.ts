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
    targetFps: 30,
  });
}

/** Scale a capped frame so an intentional 30 fps limit is not treated as overload. */
export function aegisGovernorDt(dt: number, frameCap: string): number {
  const hz = Number(frameCap);
  if (!Number.isFinite(hz) || hz <= 0 || hz >= 60) return dt;
  return dt * (hz / 60);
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
  if (preset === "mobile") return "mobile";
  if (preset === "low") return "low";
  if (preset === "medium") return "medium";
  if (preset === "high") return "high";
  return "ultra";
}

/** User render scale times the AdaptiveSession pixel ratio. No second scaler. */
export function aegisGovernedRenderScale(
  userScale: number,
  sessionPixelRatio: number,
  devicePixelRatio: number,
  maxRatio: number,
): number {
  const dpr = Math.min(devicePixelRatio || 1, maxRatio);
  const governed = dpr > 0 ? sessionPixelRatio / dpr : 1;
  return userScale * governed;
}
