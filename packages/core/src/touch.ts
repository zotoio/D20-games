import { clamp } from "./math.ts";

/** Capability flags inspected to decide whether touch controls should activate automatically. */
export interface TouchProbe {
  coarsePointer: boolean;
  anyCoarsePointer?: boolean;
  maxTouchPoints: number;
  hasTouchStart: boolean;
}

/** Normalized virtual thumbstick vector in [-1, 1] with circular magnitude in [0, 1]. */
export interface StickVector {
  /** -1 left .. +1 right. */
  x: number;
  /** -1 up/forward .. +1 down/back in screen space. */
  y: number;
  /** Deadzone-adjusted radial magnitude in [0, 1]. */
  mag: number;
}

/** Returns true when the environment reports touch / coarse-pointer capability. */
export function detectTouchCapable(probe: TouchProbe): boolean {
  return probe.coarsePointer || Boolean(probe.anyCoarsePointer) || probe.maxTouchPoints > 0 || probe.hasTouchStart;
}

/** Safely inspects browser globals for touch capability; returns false in non-DOM environments. */
export function probeTouchEnvironment(): boolean {
  const win = typeof window !== "undefined" ? window : null;
  if (!win) return false;
  const match = typeof win.matchMedia === "function" ? (q: string) => win.matchMedia(q).matches : () => false;
  const nav = typeof navigator !== "undefined" ? navigator : null;
  return detectTouchCapable({
    coarsePointer: match("(pointer: coarse)"),
    anyCoarsePointer: match("(any-pointer: coarse)"),
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    hasTouchStart: "ontouchstart" in win,
  });
}

/**
 * Maps a pointer offset (dx, dy) in pixels from a thumbstick's center to a circular,
 * deadzone-compensated vector in [-1, 1].
 */
export function mapThumbstick(dx: number, dy: number, radius: number, deadzone = 0.14, curve = 1.2): StickVector {
  if (radius <= 0 || !Number.isFinite(dx) || !Number.isFinite(dy)) return { x: 0, y: 0, mag: 0 };
  const dist = Math.hypot(dx, dy);
  if (dist <= 1e-6) return { x: 0, y: 0, mag: 0 };
  const raw = Math.min(1, dist / radius);
  const dz = clamp(deadzone, 0, 0.95);
  if (raw <= dz) return { x: 0, y: 0, mag: 0 };
  const scaled = (raw - dz) / (1 - dz);
  const mag = curve === 1 ? scaled : scaled ** curve;
  return { x: (dx / dist) * mag, y: (dy / dist) * mag, mag };
}

/**
 * Maps a single touch-drag delta into clamped look pixels, guarding against sudden multi-touch jumps.
 */
export function mapTouchLook(dx: number, dy: number, sensitivity = 1, maxStep = 140): { x: number; y: number } {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { x: 0, y: 0 };
  return {
    x: clamp(dx, -maxStep, maxStep) * sensitivity,
    y: clamp(dy, -maxStep, maxStep) * sensitivity,
  };
}

/** Splits screen X into left movement zone vs right look/action zone. */
export function splitTouchZone(clientX: number, viewportWidth: number, split = 0.48): "left" | "right" {
  if (viewportWidth <= 0) return "right";
  return clientX < viewportWidth * split ? "left" : "right";
}
