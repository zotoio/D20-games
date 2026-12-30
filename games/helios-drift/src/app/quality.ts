import { AdaptiveSession, extractGpuRenderer, type QualityOverride } from "@demos/quality";

export const HELIOS_QUALITY_KEY = "helios-drift/quality";

/** Builds the Auto/manual quality session used by Helios Drift. */
export function createHeliosQuality(gpuRenderer: string, override: QualityOverride): AdaptiveSession {
  return new AdaptiveSession({
    storageKey: HELIOS_QUALITY_KEY,
    gpuRenderer,
    override,
    fpsPolicy: "pace",
    floorFps: 30,
  });
}

export function readHeliosGpu(gl: WebGLRenderingContext | WebGL2RenderingContext | null): string {
  return extractGpuRenderer(gl);
}
