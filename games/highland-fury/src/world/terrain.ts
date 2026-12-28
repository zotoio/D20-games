import { RULES } from "../content/rules.ts";

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Smooth deterministic multi-octave wave noise (pure math, zero allocations). */
function coastalNoise(x: number, z: number): number {
  return (
    Math.sin(x * 0.17 + z * 0.13) * 0.45 +
    Math.cos(x * 0.31 - z * 0.23 + 1.4) * 0.3 +
    Math.sin(x * 0.58 + z * 0.47 - 0.8) * 0.15 +
    Math.cos(x * 0.11 + z * 0.09 + 2.2) * 0.1
  );
}

export interface TerrainZoneWeights {
  readonly turf: number;
  readonly heather: number;
  readonly sand: number;
  readonly wetSand: number;
  readonly soil: number;
}

/**
 * Continuous sculpted miniature coastal diorama elevation profile (in metres):
 * - Croft farmyard (`z <= -28`): gentle elevated mossy/earthy highland terrace
 * - Coastal lane (`-28 < z < -14`): organic descending path flanked by grassy coastal banks
 * - Coastal pasture (`-14 <= z <= 3.5`): softly rolling mossy pasture framed by cove knolls
 * - Sandy beach & dunes (`3.5 < z <= 9.5`): gentle warm sand dunes sloping to the surf edge
 * - Shoreline & seabed (`z > 9.5`): smooth slope into shallow turquoise coastal water
 */
export function terrainHeight(x: number, z: number): number {
  const n = coastalNoise(x, z);
  const fine = Math.sin(x * 0.42 - z * 0.36) * 0.045 + Math.cos(x * 0.72 + z * 0.61) * 0.025;

  // Base north-to-south slope: croft plateau (0.56) -> coastal pasture (0.20) -> beach (0.04) -> seabed (-1.9)
  const croftToPasture = smoothstep(-29.5, -14.0, z);
  const pastureToBeach = smoothstep(2.0, 9.8, z);
  const beachToSea = smoothstep(9.6, 32.0, z);

  let y = 0.56 * (1 - croftToPasture) + 0.22 * croftToPasture;
  y = y * (1 - pastureToBeach) + 0.03 * pastureToBeach;
  y -= beachToSea * 2.05;

  // Gentle playable rolling mounds (kept low on walkable surfaces so movement & sightlines stay crisp)
  const landFactor = 1 - smoothstep(8.2, 13.5, z);
  y += (n * 0.14 + fine) * landFactor;

  // Slight organic dome under the Central Coastal Pasture Heart
  const distHeart = Math.hypot(x - RULES.centralX, z - RULES.centralZ);
  y += (1 - smoothstep(0.6, RULES.centralRadius + 2.6, distHeart)) * 0.11;

  // Low sandy dune hummocks along the pasture-to-beach transition (`z ~ 3.5..7.5`)
  const duneBand = Math.exp(-((z - 5.2) * (z - 5.2)) / 6.5);
  y += duneBand * (0.08 + Math.max(0, Math.sin(x * 0.26 + 0.7) * 0.12));

  // Flanking mossy banks along the coastal path (`-27 < z < -14`, `|x| > 6.5`)
  const pathZone = smoothstep(-31.0, -25.5, z) * (1 - smoothstep(-16.5, -12.5, z));
  const pathBank = smoothstep(6.2, 16.0, Math.abs(x));
  y += pathZone * pathBank * (1.55 + n * 0.35);

  // Outer cove shoulders & coastal headland slopes beyond playable bounds (`|x| > 18.5`)
  const outerShoulder = smoothstep(18.0, 38.0, Math.abs(x)) * (1 - smoothstep(14.0, 28.0, z));
  y += outerShoulder * (3.6 + n * 1.15);

  // Rear highland rise behind the croft farmyard (`z < -39`)
  const northRidge = smoothstep(-39.5, -56.0, z);
  y += northRidge * (3.2 + Math.cos(x * 0.14) * 0.9);

  return y;
}

/**
 * Multi-zone organic PBR material blend weights for the coastal diorama terrain.
 * Uses warped organic transitions so mossy turf, dry coastal heather/straw, warm sand,
 * wet surf edge, and croft peat soil blend naturally with zero sharp seams.
 */
export function terrainZoneWeights(x: number, z: number): TerrainZoneWeights {
  const warp = coastalNoise(x * 0.7, z * 0.7) * 1.45;
  const wz = z + warp;

  // Croft farmyard peat/dirt center with mossy turf fringe
  const inCroftZ = 1 - smoothstep(-30.5, -26.5, wz);
  const inCroftCenter = 1 - smoothstep(7.5, 13.5, Math.abs(x + warp * 0.5));
  const soilCroft = inCroftZ * inCroftCenter * 0.78;

  // Winding worn dirt/gravel coastal lane from croft to pasture
  const inLaneZ = smoothstep(-30.0, -26.5, z) * (1 - smoothstep(-16.0, -12.0, z));
  const laneCenterX = Math.sin(z * 0.22) * 1.1;
  const inLaneX = 1 - smoothstep(1.9, 4.4, Math.abs(x - laneCenterX));
  const soilLane = inLaneZ * inLaneX * 0.72;

  const soil = clamp01(Math.max(soilCroft, soilLane));

  // Dry golden beach sand & wet dark surf band
  const sandFactor = smoothstep(2.4, 6.2, wz);
  const wetFactor = smoothstep(8.6, 12.2, wz);
  const wetSand = wetFactor;
  const sand = sandFactor * (1 - wetFactor);

  // Dry coastal heather / golden straw patches along dune edge & outer slopes (`org1.jpg`!)
  const land = Math.max(0, 1 - sandFactor - soil);
  const duneHeather = Math.exp(-((wz - 1.6) * (wz - 1.6)) / 9.5) * 0.65;
  const slopeHeather = smoothstep(11.5, 22.0, Math.abs(x)) * 0.45;
  const patchHeather = smoothstep(0.05, 0.55, coastalNoise(x * 1.15 + 4, z * 1.15 - 3)) * 0.55;
  const heather = land * clamp01(Math.max(duneHeather, slopeHeather, patchHeather));
  const turf = Math.max(0, land - heather);

  const total = turf + heather + sand + wetSand + soil || 1;
  return {
    turf: turf / total,
    heather: heather / total,
    sand: sand / total,
    wetSand: wetSand / total,
    soil: soil / total,
  };
}
