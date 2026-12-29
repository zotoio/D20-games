/**
 * Picks a radial menu slice index [0, count - 1] clockwise starting from top (12 o'clock).
 * Returns -1 when the pointer is inside the cancel deadzone or `count <= 0`.
 */
export function pickRadialSlice(dx: number, dy: number, count: number, minRadius = 22): number {
  if (count <= 0 || !Number.isFinite(dx) || !Number.isFinite(dy)) return -1;
  if (Math.hypot(dx, dy) < minRadius) return -1;
  // Screen Y increases downward, so (0, -1) is 12 o'clock -> angle 0.
  const raw = Math.atan2(dx, -dy);
  const normalized = raw < 0 ? raw + Math.PI * 2 : raw;
  const step = (Math.PI * 2) / count;
  return Math.floor(((normalized + step * 0.5) % (Math.PI * 2)) / step);
}

/** Computes unit center position (x, y) for slice `index` on a radial of `count` items. */
export function radialSliceOffset(index: number, count: number, radius: number): { x: number; y: number } {
  if (count <= 0) return { x: 0, y: 0 };
  const angle = (index / count) * Math.PI * 2;
  return { x: Math.sin(angle) * radius, y: -Math.cos(angle) * radius };
}
