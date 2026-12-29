import { clamp, clamp01 } from "@demos/core";
import type { AimAssistOutput, TouchAimTarget } from "./types.ts";

export interface AimAssistOptions {
  /** Normalized strength in [0, 1]. Zero disables assist completely. */
  strength: number;
  /** Max target distance in world metres (default 120). */
  maxRange?: number;
  /** Slowdown cone outside target radius in radians (default 0.09). */
  slowdownCone?: number;
  /** Magnetism cone outside target radius in radians (default 0.07). */
  magnetCone?: number;
  /** Only applies magnetism while actively dragging look or firing. */
  activeInput?: boolean;
  /** Magnitude of current look drag in radians (gates magnetism to feel natural). */
  dragRad?: number;
}

/**
 * Computes light, touch-only aim slowdown and subtle magnetism near targets.
 * Designed to assist thumbs without snapping or feeling robotic.
 */
export function computeAimAssist(
  targets: readonly TouchAimTarget[],
  options: AimAssistOptions,
): AimAssistOutput {
  const k = clamp01(options.strength);
  if (k <= 0 || targets.length === 0) return { slowdown: 1, yawPull: 0, pitchPull: 0 };

  const maxRange = options.maxRange ?? 120;
  const slowdownCone = options.slowdownCone ?? 0.09;
  const magnetCone = options.magnetCone ?? 0.07;
  const active = options.activeInput ?? false;
  const drag = Math.max(0, options.dragRad ?? 0);

  let bestSlow = 0;
  let bestMagnet = 0;
  let bestYaw = 0;
  let bestPitch = 0;

  for (const t of targets) {
    if (t.distance < 1 || t.distance > maxRange) continue;
    const edgeOff = Math.max(0, t.angleOff - t.angularRadius);
    const slow = 1 - clamp01(edgeOff / slowdownCone);
    if (slow > bestSlow) bestSlow = slow;

    const mag = 1 - clamp01(edgeOff / magnetCone);
    if (mag > bestMagnet) {
      bestMagnet = mag;
      bestYaw = t.yawDelta;
      bestPitch = t.pitchDelta;
    }
  }

  // Maximum slowdown of 45% at strength=1 right on target.
  const slowdown = 1 - bestSlow * k * 0.45;

  if (!active || bestMagnet <= 0) {
    return { slowdown, yawPull: 0, pitchPull: 0 };
  }

  // Only gently tug proportionally to active thumb drag (max ~0.012 rad per call).
  const pullScale = Math.min(0.32, drag * 2.2) * bestMagnet * k;
  const yawPull = clamp(bestYaw * pullScale, -0.012, 0.012);
  const pitchPull = clamp(bestPitch * pullScale, -0.009, 0.009);
  return { slowdown, yawPull, pitchPull };
}
