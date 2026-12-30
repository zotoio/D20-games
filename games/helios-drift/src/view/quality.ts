import { DEFAULT_BUDGETS, type AdaptiveView, type QualityPresetId } from "@demos/quality";
import { QUALITY, type QualityDef } from "../content/settings.ts";

/** Maps the live governor view onto Helios terrain, scatter, shadows, and particles. */
export function heliosQualityDef(preset: QualityPresetId, view: AdaptiveView): QualityDef {
  const base = QUALITY[preset];
  const budget = DEFAULT_BUDGETS[preset];
  return {
    ratio: Math.max(budget.minPixelRatio, Math.min(base.ratio, view.dprCap)),
    split: Math.max(1.05, base.split * view.farScale),
    scatter: Math.max(0.18, base.scatter * view.farScale * Math.max(0.45, view.lodBias)),
    shadow: view.shadowScale < 0.5 ? 0 : Math.round(base.shadow * Math.max(0.5, view.shadowScale)),
    samples: view.postScale < 0.5 ? 0 : base.samples,
    particles: Math.max(80, Math.round(base.particles * view.particleScale)),
    lodBias: view.lodBias,
    postLite: base.postLite || view.postScale < 0.5,
  };
}
