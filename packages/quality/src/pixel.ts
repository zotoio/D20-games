import type { DeviceSignals } from "./types.ts";

/** Target drawing-buffer size for weak integrated GPUs on a high-resolution display. */
export const IGPU_PIXEL_BUDGET = 1_250_000;
export const IGPU_PIXEL_BUDGET_MIN = 1_000_000;
export const IGPU_PIXEL_BUDGET_MAX = 1_500_000;

const INTEGRATED_GPU_RE = /intel(?:\s*\(r\))?.*(?:uhd|hd graphics)|uhd graphics|hd graphics|iris\s*plus/i;

/** True for Intel UHD / HD Graphics class integrated GPUs. */
export function isIntegratedGpu(renderer: string): boolean {
  return INTEGRATED_GPU_RE.test(renderer);
}

/** CSS pixels × device pixel ratio, squared, for the current viewport. */
export function viewportPixelLoad(signals: Pick<DeviceSignals, "viewportWidth" | "viewportHeight" | "devicePixelRatio">): number {
  const dpr = signals.devicePixelRatio > 0 ? signals.devicePixelRatio : 1;
  return Math.max(1, signals.viewportWidth) * Math.max(1, signals.viewportHeight) * dpr * dpr;
}

/**
 * Pixel budget for this device. Integrated GPUs on a high-resolution display
 * (for example UHD 630 at 4K) stay inside 1.0–1.5 megapixels. Other devices
 * return null and keep the preset pixel-ratio cap.
 */
export function igpuPixelBudget(
  signals: Pick<DeviceSignals, "gpuRenderer" | "viewportWidth" | "viewportHeight" | "devicePixelRatio" | "screenWidth" | "screenHeight">,
): number | null {
  if (!isIntegratedGpu(signals.gpuRenderer ?? "")) return null;
  const dpr = signals.devicePixelRatio > 0 ? signals.devicePixelRatio : 1;
  const screenW = signals.screenWidth ?? signals.viewportWidth;
  const screenH = signals.screenHeight ?? signals.viewportHeight;
  const load = Math.max(viewportPixelLoad(signals), screenW * screenH * dpr * dpr);
  if (load <= IGPU_PIXEL_BUDGET_MAX) return null;
  return IGPU_PIXEL_BUDGET;
}

/** Caps a pixel ratio so `cssWidth × cssHeight × ratio²` stays inside `budget`. */
export function capPixelRatio(cssWidth: number, cssHeight: number, pixelRatio: number, budget: number | null): number {
  const safeRatio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  if (budget == null || budget <= 0) return Math.round(safeRatio * 1000) / 1000;
  const area = Math.max(1, cssWidth) * Math.max(1, cssHeight);
  const maxRatio = Math.sqrt(budget / area);
  return Math.round(Math.min(safeRatio, Math.max(0.2, maxRatio)) * 1000) / 1000;
}

/** Drawing-buffer pixel count after the ratio is applied. */
export function drawingPixelCount(cssWidth: number, cssHeight: number, pixelRatio: number): number {
  return Math.max(1, Math.round(cssWidth * pixelRatio)) * Math.max(1, Math.round(cssHeight * pixelRatio));
}
