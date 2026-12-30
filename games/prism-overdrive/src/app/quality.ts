import {
  AdaptiveSession,
  extractGpuRenderer,
  loadQualityOverride,
  saveQualityOverride,
  type QualityOverride,
} from "@demos/quality";

export const PRISM_QUALITY_KEY = "prism-overdrive/quality";

export function loadPrismQualityOverride(): QualityOverride {
  return loadQualityOverride(PRISM_QUALITY_KEY);
}

export function savePrismQualityOverride(override: QualityOverride): void {
  saveQualityOverride(PRISM_QUALITY_KEY, override);
}

export function createPrismQuality(gpuRenderer: string, override: QualityOverride): AdaptiveSession {
  return new AdaptiveSession({
    storageKey: PRISM_QUALITY_KEY,
    gpuRenderer,
    override,
    fpsPolicy: "pace",
    floorFps: 30,
  });
}

export function readPrismGpu(gl: WebGLRenderingContext | WebGL2RenderingContext | null): string {
  return extractGpuRenderer(gl);
}
