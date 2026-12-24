import type * as THREE from "three";

/** Poses a two-segment leg hanging along -y so the foot reaches (ty, tz) relative to the hip. */
export function poseLeg(hip: THREE.Object3D, knee: THREE.Object3D, l1: number, l2: number, ty: number, tz: number, bend: 1 | -1): void {
  const d = Math.min(l1 + l2 - 0.001, Math.max(Math.abs(l1 - l2) + 0.01, Math.hypot(ty, tz)));
  const phi = Math.atan2(-tz, -ty);
  const a = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
  const k = Math.PI - Math.acos((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2));
  hip.rotation.x = phi + a * bend;
  knee.rotation.x = -k * bend;
}
