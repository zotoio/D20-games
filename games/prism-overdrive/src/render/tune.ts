import type { QualityPresetId } from "@demos/quality";

export function prismLite(preset: QualityPresetId): boolean {
  return preset === "mobile" || preset === "low";
}

export function prismFar(preset: QualityPresetId, farScale: number): number {
  const base = preset === "mobile" || preset === "low" ? 2600 : preset === "medium" ? 5500 : preset === "high" ? 7500 : 9000;
  return Math.max(1800, base * farScale);
}

export function prismHaze(preset: QualityPresetId, fogScale: number): number {
  const base = preset === "mobile" || preset === "low" ? 1.85 : preset === "medium" ? 1.3 : 1;
  return base * fogScale;
}
