import type { CollisionWorld, RayHit } from "../world/collision.ts";

export type SurfaceProbe = Pick<CollisionWorld, "raycast">;
interface V {
  x: number;
  y: number;
  z: number;
}

/** How far below a wound or wreck a stain may land. */
export const STAIN_DROP = 5;
/** How far behind a wound blood may reach a wall. */
export const STAIN_REACH = 3;

/** The fixed surface a ray meets within `reach`. Water and people take no stains. */
export function findSurface(col: SurfaceProbe, from: V, dir: V, reach: number): RayHit | null {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (!(len > 1e-6) || !Number.isFinite(from.x + from.y + from.z + len)) return null;
  const hit = col.raycast(from.x, from.y, from.z, dir.x / len, dir.y / len, dir.z / len, reach, true);
  return hit && hit.kind !== "water" && hit.mat !== "flesh" ? hit : null;
}

/** The surface right behind a point that is meant to lie on one. Null in midair. */
export function surfaceBehind(col: SurfaceProbe, p: V, n: V, slack = 0.2): RayHit | null {
  const len = Math.hypot(n.x, n.y, n.z);
  if (!(len > 1e-6)) return null;
  const nx = n.x / len;
  const ny = n.y / len;
  const nz = n.z / len;
  return findSurface(col, { x: p.x + nx * slack, y: p.y + ny * slack, z: p.z + nz * slack }, { x: -nx, y: -ny, z: -nz }, slack * 2);
}

/** Shrinks a stain until its rim rests on the same surface, so none of it hangs off an edge. 0 when nothing fits. */
export function fitStain(col: SurfaceProbe, hit: RayHit, size: number): number {
  // Two directions across the surface.
  const flat = Math.abs(hit.ny) > 0.9;
  let ux = flat ? 1 : -hit.nz;
  let uy = 0;
  let uz = flat ? 0 : hit.nx;
  const d = ux * hit.nx + uy * hit.ny + uz * hit.nz;
  ux -= hit.nx * d;
  uy -= hit.ny * d;
  uz -= hit.nz * d;
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = hit.ny * uz - hit.nz * uy;
  const vy = hit.nz * ux - hit.nx * uz;
  const vz = hit.nx * uy - hit.ny * ux;
  const n = { x: hit.nx, y: hit.ny, z: hit.nz };
  for (let s = size; s >= Math.min(size, 0.25); s *= 0.6) {
    const r = s * 0.38;
    const slack = 0.12 + r * 0.25;
    let held = true;
    for (const [a, b] of RIM) {
      const at = { x: hit.x + (ux * a + vx * b) * r, y: hit.y + (uy * a + vy * b) * r, z: hit.z + (uz * a + vz * b) * r };
      if (!surfaceBehind(col, at, n, slack)) {
        held = false;
        break;
      }
    }
    if (held) return s;
  }
  return 0;
}

const RIM = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
