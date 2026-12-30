import type { AdaptiveView } from "@demos/quality";

/** Renderer knobs Highland Fury copies from the adaptive governor. */
export interface AppliedQualityView {
  readonly pixelRatio: number;
  readonly farScale: number;
  readonly fogScale: number;
  readonly shadowScale: number;
  readonly postScale: number;
  readonly particleScale: number;
}

export function appliedQualityFromGovernor(pixelRatio: number, view: AdaptiveView): AppliedQualityView {
  return {
    pixelRatio,
    farScale: view.farScale,
    fogScale: view.fogScale,
    shadowScale: view.shadowScale,
    postScale: view.postScale,
    particleScale: view.particleScale,
  };
}

/** True when the governor's ramped view has moved since the last renderer apply. */
export function qualityValuesMoved(prev: AppliedQualityView | null, next: AppliedQualityView): boolean {
  if (prev === null) return true;
  return (
    prev.pixelRatio !== next.pixelRatio ||
    prev.farScale !== next.farScale ||
    prev.fogScale !== next.fogScale ||
    prev.shadowScale !== next.shadowScale ||
    prev.postScale !== next.postScale ||
    prev.particleScale !== next.particleScale
  );
}
