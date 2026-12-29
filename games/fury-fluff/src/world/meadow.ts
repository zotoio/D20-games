import { SeededRng } from "@demos/core";
import type { ObstacleKind } from "../content/entities.ts";
import { TUNING } from "../content/tuning.ts";

export interface MeadowPoint {
  readonly x: number;
  readonly z: number;
}

export interface InitialPatch {
  readonly x: number;
  readonly z: number;
}

export interface InitialObstacle {
  readonly kind: ObstacleKind;
  readonly x: number;
  readonly z: number;
}

export interface MeadowLayout {
  readonly seed: number;
  readonly radius: number;
  readonly spawn: MeadowPoint;
  readonly openerSeed: MeadowPoint;
  readonly initialPatches: readonly InitialPatch[];
  readonly extraPatchSlots: readonly MeadowPoint[];
  readonly sproutSpots: readonly MeadowPoint[];
  readonly obstacles: readonly InitialObstacle[];
  readonly entryAngles: readonly number[];
}

function farEnough(pt: MeadowPoint, list: readonly MeadowPoint[], minDist: number): boolean {
  const m2 = minDist * minDist;
  for (const o of list) {
    const dx = pt.x - o.x;
    const dz = pt.z - o.z;
    if (dx * dx + dz * dz < m2) return false;
  }
  return true;
}

/** Deterministic meadow generator: guarantees the first-5s reward/patch opener and clear sightlines. */
export function generateMeadow(seed: number): MeadowLayout {
  const rng = new SeededRng(seed);
  const R = TUNING.arenaRadius;

  // Player spawns just south of the Central Garden facing the opener seed & scarred patch.
  const spawn: MeadowPoint = { x: 0, z: 4.5 };
  const openerSeed: MeadowPoint = { x: 3.1, z: 3.4 };
  const openerPatch: MeadowPoint = { x: 5.5, z: 1.4 };

  const occupied: MeadowPoint[] = [{ x: 0, z: 0 }, spawn, openerSeed, openerPatch];

  // Place 3 more initial damaged patches around the mid-ring + 12 extra candidate slots for fresh scars.
  const initialPatches: InitialPatch[] = [openerPatch];
  const extraPatchSlots: MeadowPoint[] = [];

  for (let i = 0; i < 3; i++) {
    const baseAngle = (i * Math.PI * 2) / 3 + rng.range(0.55, 1.15);
    const dist = rng.range(6.4, 11.8);
    const pt = { x: Math.cos(baseAngle) * dist, z: Math.sin(baseAngle) * dist };
    if (farEnough(pt, occupied, 3.6)) {
      initialPatches.push(pt);
      occupied.push(pt);
    } else {
      const fallback = { x: Math.cos(baseAngle + 0.6) * 8.5, z: Math.sin(baseAngle + 0.6) * 8.5 };
      initialPatches.push(fallback);
      occupied.push(fallback);
    }
  }

  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 + rng.range(-0.15, 0.15);
    const dist = rng.range(5.6, 13.6);
    const pt = { x: Math.cos(angle) * dist, z: Math.sin(angle) * dist };
    if (farEnough(pt, [{ x: 0, z: 0 }, spawn], 4.0)) extraPatchSlots.push(pt);
  }

  // Place 5 breakable mulch crates / hedgerows in the outer-mid ring, clear of spawn & patches.
  const obstacles: InitialObstacle[] = [];
  for (let attempt = 0; attempt < 60 && obstacles.length < 5; attempt++) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = rng.range(7.2, 13.4);
    const pt = { x: Math.cos(angle) * dist, z: Math.sin(angle) * dist };
    if (!farEnough(pt, occupied, 3.1)) continue;
    const kind: ObstacleKind = obstacles.length % 3 === 2 ? "hedgerow" : "crate";
    obstacles.push({ kind, x: pt.x, z: pt.z });
    occupied.push(pt);
  }

  // Place 6 deterministic seed-sprout spots around the outer meadow.
  const sproutSpots: MeadowPoint[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + rng.range(-0.22, 0.22);
    const dist = rng.range(9.2, 14.2);
    let pt = { x: Math.cos(angle) * dist, z: Math.sin(angle) * dist };
    if (!farEnough(pt, obstacles, 2.4)) {
      pt = { x: Math.cos(angle + 0.32) * 11.5, z: Math.sin(angle + 0.32) * 11.5 };
    }
    sproutSpots.push(pt);
  }

  // Rim entry angles for mowers & rivals, starting with an immediate north-east lane in view.
  const entryAngles: number[] = [-0.45];
  for (let i = 0; i < 11; i++) {
    entryAngles.push(rng.range(0, Math.PI * 2));
  }

  return {
    seed,
    radius: R,
    spawn,
    openerSeed,
    initialPatches,
    extraPatchSlots,
    sproutSpots,
    obstacles,
    entryAngles,
  };
}
