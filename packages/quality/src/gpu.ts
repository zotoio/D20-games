/** Discrete GPU capability tier used by Auto preset selection. */
export type GpuTier = "software" | "low" | "mid" | "high" | "ultra";

const SOFTWARE_GPU_RE = /swiftshader|llvmpipe|software|basic render|subzero|microsoft basic/i;

/** Small known-GPU table. First match wins. Unknown strings fall through to the micro-benchmark. */
export const GPU_TIER_TABLE: readonly { readonly tier: GpuTier; readonly pattern: RegExp }[] = [
  { tier: "software", pattern: SOFTWARE_GPU_RE },
  { tier: "ultra", pattern: /rtx\s*40[89]0|rtx\s*4090|rtx\s*5090|rx\s*7900|apple m[2-4]\s*(max|ultra)/i },
  { tier: "high", pattern: /rtx\s*40[67]0|rtx\s*30[78]0|rtx\s*3080|rx\s*78|rx\s*6800|apple m[1-4]\s*pro|apple gpu/i },
  { tier: "mid", pattern: /rtx\s*30[56]0|rtx\s*20|gtx\s*16|rx\s*6[67]|rx\s*7600|iris\s*xe|arc\s*a[57]|adreno\s*7|mali-g7|apple m[1-4]\b/i },
  { tier: "low", pattern: /uhd|hd graphics|iris\s*plus|mali-g[3-6]|adreno\s*[1-6]|powervr|videocore|tegra/i },
];

/** Maps a renderer string onto the known-GPU table. Returns null when the string is unknown. */
export function tierFromRenderer(renderer: string): GpuTier | null {
  const text = renderer.trim();
  if (!text) return null;
  for (const row of GPU_TIER_TABLE) {
    if (row.pattern.test(text)) return row.tier;
  }
  return null;
}

/**
 * Fallback tier from a micro-benchmark duration.
 * `benchmarkMs` is the time to finish a small fixed GPU workload.
 */
export function tierFromBenchmark(benchmarkMs: number): GpuTier {
  if (!Number.isFinite(benchmarkMs) || benchmarkMs <= 0) return "mid";
  if (benchmarkMs < 4) return "ultra";
  if (benchmarkMs < 8) return "high";
  if (benchmarkMs < 16) return "mid";
  if (benchmarkMs < 32) return "low";
  return "software";
}

/** Reads a WebGPU adapter label when the browser exposes one. */
export async function readWebGpuAdapter(): Promise<string> {
  const gpu = (globalThis as { navigator?: { gpu?: { requestAdapter?: () => Promise<{ info?: { description?: string; device?: string; vendor?: string } } | null> } } }).navigator
    ?.gpu;
  if (!gpu?.requestAdapter) return "";
  try {
    const adapter = await gpu.requestAdapter();
    const info = adapter?.info;
    if (!info) return "";
    return [info.vendor, info.device, info.description].filter(Boolean).join(" ");
  } catch {
    return "";
  }
}

/**
 * Short WebGL micro-benchmark. Returns elapsed milliseconds, or null when no context is available.
 * Safe to call during startup; it does not touch the game canvas.
 */
export function benchmarkWebGl(gl?: WebGLRenderingContext | WebGL2RenderingContext | null): number | null {
  const context = gl ?? createProbeContext();
  if (!context) return null;
  const started = nowMs();
  try {
    const size = 64;
    const pixels = new Uint8Array(size * size * 4);
    for (let i = 0; i < 24; i++) {
      context.viewport(0, 0, size, size);
      context.clearColor((i % 7) / 7, 0.2, 0.4, 1);
      context.clear(context.COLOR_BUFFER_BIT);
      context.readPixels(0, 0, size, size, context.RGBA, context.UNSIGNED_BYTE, pixels);
    }
  } catch {
    return null;
  }
  return Math.max(0.1, nowMs() - started);
}

function createProbeContext(): WebGLRenderingContext | null {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    return canvas.getContext("webgl2") ?? canvas.getContext("webgl");
  } catch {
    return null;
  }
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Resolves a GPU tier from a renderer string, using the benchmark only when the table misses. */
export function resolveGpuTier(renderer: string, benchmarkMs?: number | null): GpuTier {
  const known = tierFromRenderer(renderer);
  if (known) return known;
  if (benchmarkMs != null) return tierFromBenchmark(benchmarkMs);
  // Missing renderer info must not demote a desktop Auto preset to Medium.
  if (!renderer.trim()) return "ultra";
  return "mid";
}
