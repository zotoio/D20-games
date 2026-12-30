import { resolveGpuTier } from "./gpu.ts";
import type { DeviceProfile, DeviceSignals, QualityOverride, QualityPresetId } from "./types.ts";

const SOFTWARE_GPU_RE = /swiftshader|llvmpipe|software|basic render|subzero/i;
const MOBILE_GPU_RE = /adreno|mali|apple gpu|powervr|xclipse|videocore|immortalis|vivante|tegra/i;
const MOBILE_UA_RE = /android|iphone|ipad|ipod|mobile|blackberry|iemobile|opera mini/i;

/** Reads UNMASKED_RENDERER_WEBGL without throwing if the extension is unavailable. */
export function extractGpuRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined): string {
  const fromContext = readRenderer(gl);
  if (fromContext) return fromContext;
  return readRenderer(createProbeContext());
}

function readRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined): string {
  if (!gl) return "";
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (ext) return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "");
    return String(gl.getParameter(gl.RENDERER) ?? "");
  } catch {
    return "";
  }
}

function createProbeContext(): WebGLRenderingContext | null {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    return canvas.getContext("webgl2") ?? canvas.getContext("webgl");
  } catch {
    return null;
  }
}

/** Collects browser capability signals safely (returns desktop defaults in SSR/Node). */
export function collectDeviceSignals(gpuRenderer = ""): DeviceSignals {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      coarsePointer: false,
      anyCoarsePointer: false,
      maxTouchPoints: 0,
      hasTouchStart: false,
      viewportWidth: 1280,
      viewportHeight: 720,
      devicePixelRatio: 1,
      screenWidth: 1280,
      screenHeight: 720,
      gpuRenderer,
    };
  }
  const mm = typeof window.matchMedia === "function" ? window.matchMedia.bind(window) : null;
  const nav = navigator as Navigator & {
    userAgentData?: { mobile?: boolean };
    deviceMemory?: number;
  };
  const signals: DeviceSignals = {
    coarsePointer: mm ? mm("(pointer: coarse)").matches : false,
    anyCoarsePointer: mm ? mm("(any-pointer: coarse)").matches : false,
    maxTouchPoints: typeof navigator.maxTouchPoints === "number" ? navigator.maxTouchPoints : 0,
    hasTouchStart: "ontouchstart" in window,
    userAgent: typeof navigator.userAgent === "string" ? navigator.userAgent : undefined,
    viewportWidth: window.innerWidth || 1280,
    viewportHeight: window.innerHeight || 720,
    devicePixelRatio: typeof window.devicePixelRatio === "number" && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1,
    screenWidth: window.screen?.width || window.innerWidth || 1280,
    screenHeight: window.screen?.height || window.innerHeight || 720,
    gpuRenderer,
  };
  if (typeof nav.userAgentData?.mobile === "boolean") signals.userAgentDataMobile = nav.userAgentData.mobile;
  if (typeof nav.deviceMemory === "number" && Number.isFinite(nav.deviceMemory)) signals.deviceMemoryGb = nav.deviceMemory;
  if (typeof navigator.hardwareConcurrency === "number" && Number.isFinite(navigator.hardwareConcurrency)) {
    signals.hardwareConcurrency = navigator.hardwareConcurrency;
  }
  return signals;
}

/** Classifies a device from raw capability signals and picks the recommended Auto preset. */
export function classifyDevice(signals: DeviceSignals, desktopDefault: QualityPresetId = "ultra"): DeviceProfile {
  const gpu = signals.gpuRenderer ?? "";
  const ua = signals.userAgent ?? "";
  const isSoftwareRenderer = SOFTWARE_GPU_RE.test(gpu);
  const isMobileGpu = MOBILE_GPU_RE.test(gpu);
  const minDim = Math.min(signals.viewportWidth, signals.viewportHeight);
  const maxDim = Math.max(signals.viewportWidth, signals.viewportHeight);
  const isMobileViewport = minDim > 0 && minDim <= 560 && maxDim <= 1024;
  const hasTouch = signals.maxTouchPoints > 0 || signals.hasTouchStart;
  const uaMobile = signals.userAgentDataMobile === true || (signals.userAgentDataMobile === undefined && MOBILE_UA_RE.test(ua));
  const isTouchPrimary = signals.coarsePointer || uaMobile || (hasTouch && isMobileViewport);

  // Desktop monitors with fine pointer stay desktop even if the machine has a touchscreen.
  const isMobile =
    signals.userAgentDataMobile === true ||
    (signals.coarsePointer && (hasTouch || isMobileViewport || uaMobile)) ||
    (hasTouch && isMobileViewport) ||
    (uaMobile && (hasTouch || signals.anyCoarsePointer === true || isMobileViewport));

  const mem = signals.deviceMemoryGb;
  const cores = signals.hardwareConcurrency;
  const isLowPower =
    isSoftwareRenderer ||
    (mem !== undefined && mem <= 4) ||
    (cores !== undefined && cores <= 4) ||
    (isMobile && ((mem !== undefined && mem <= 6) || (cores !== undefined && cores <= 6) || isMobileGpu));

  let recommendedPreset: QualityPresetId = desktopDefault;
  if (isSoftwareRenderer) {
    recommendedPreset = "low";
  } else if (isMobile) {
    recommendedPreset = "mobile";
  } else {
    const tier = resolveGpuTier(gpu);
    if (tier === "ultra" && (cores ?? 8) >= 8 && (mem ?? 8) >= 8) recommendedPreset = "ultra";
    else if (tier === "high") recommendedPreset = "high";
    else if (tier === "mid") recommendedPreset = "medium";
    else if (tier === "low" || tier === "software") recommendedPreset = "low";
    if ((mem !== undefined && mem <= 4) || (cores !== undefined && cores <= 2)) recommendedPreset = "low";
    // Capable discrete GPUs keep Ultra at 4K. Pixel-budget capping is applied later for integrated GPUs.
  }

  return {
    isSoftwareRenderer,
    isMobileGpu,
    isMobileViewport,
    isTouchPrimary,
    isMobile,
    isLowPower,
    recommendedPreset,
  };
}

/** Resolves an explicit user override or picks via device classification when set to "auto". */
export function resolveQualityPreset(
  override: QualityOverride,
  signals: DeviceSignals,
  desktopDefault: QualityPresetId = "ultra",
): QualityPresetId {
  if (override !== "auto") return override;
  return classifyDevice(signals, desktopDefault).recommendedPreset;
}

/** Convenience helper combining live browser signal collection and preset resolution. */
export function probeQualityPreset(
  override: QualityOverride = "auto",
  gpuRenderer = "",
  desktopDefault: QualityPresetId = "ultra",
): { preset: QualityPresetId; profile: DeviceProfile; signals: DeviceSignals } {
  const signals = collectDeviceSignals(gpuRenderer);
  const profile = classifyDevice(signals, desktopDefault);
  if (override !== "auto") return { preset: override, profile, signals };
  return { preset: profile.recommendedPreset, profile, signals };
}
