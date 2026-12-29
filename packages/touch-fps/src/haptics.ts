/** Named haptic vibration patterns (milliseconds). */
export const HAPTIC_PATTERNS = {
  tap: 8,
  fire: 10,
  reload: 14,
  swap: [8, 22, 10] as const,
  radial: 14,
  interact: 12,
  heavy: 24,
} as const;

/** Safe navigator.vibrate wrapper that degrades silently on unsupported devices. */
export function triggerHaptic(pattern: number | readonly number[], enabled: boolean): boolean {
  if (!enabled) return false;
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return false;
  try {
    return navigator.vibrate(typeof pattern === "number" ? pattern : [...pattern]);
  } catch {
    return false;
  }
}
