import { VIEWMODEL_FOV } from "./limits.ts";

export interface ViewmodelFraming {
  fov: number;
  hip: readonly [number, number, number];
  adsPull: number;
  portraitScale: number;
  portraitDrop: number;
}

/** Lower-right hip framing that keeps the centre of the screen clear. */
export const DEFAULT_FRAMING: ViewmodelFraming = {
  fov: VIEWMODEL_FOV,
  hip: [0.22, -0.16, -0.64],
  adsPull: 0.72,
  portraitScale: 0.78,
  portraitDrop: 0.04,
};

export function viewmodelFov(aspect: number, base = VIEWMODEL_FOV): number {
  if (aspect >= 1) return base;
  const portraitBoost = Math.min(14, (1 / Math.max(aspect, 0.42) - 1) * 12);
  return Math.min(72, base + portraitBoost);
}

export function portraitBlend(aspect: number): number {
  return Math.max(0, Math.min(0.58, 1 - aspect));
}
