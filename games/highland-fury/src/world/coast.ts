import { SeededRng } from "@demos/core";
import { COW_KINDS, COWS, type CowKind } from "../content/cows.ts";
import {
  FOODS,
  LAND_FOOD_KINDS,
  TIDE_FOOD_KINDS,
  type FoodKind,
  type ForageZone,
} from "../content/foods.ts";
import { RULES } from "../content/rules.ts";
import {
  OBSTACLE_KINDS,
  OBSTACLES,
  RIVAL_FARMER_KINDS,
  RIVAL_FARMERS,
  type ObstacleKind,
  type RivalFarmerKind,
} from "../content/threats.ts";

export interface WorldPoint {
  readonly x: number;
  readonly z: number;
}

export interface FoodSpawnSite {
  readonly kind: FoodKind;
  readonly x: number;
  readonly z: number;
}

export interface CowSpawnSite {
  readonly kind: CowKind;
  readonly x: number;
  readonly z: number;
}

export interface RivalFarmerSpawnSite {
  readonly kind: RivalFarmerKind;
  readonly x: number;
  readonly z: number;
}

export interface ObstacleSite {
  readonly kind: ObstacleKind;
  readonly x: number;
  readonly z: number;
}

export interface PropSite {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly rotY: number;
  readonly kind:
    | "farmBarn"
    | "farmFence"
    | "pathRock"
    | "fairSign"
    | "fairArch"
    | "gatePost"
    | "truck"
    | "driftwood"
    | "hayStack"
    | "standingStone"
    | "cairn"
    | "directionSign";
}

export interface CoastLayout {
  readonly seed: number;
  readonly farmCows: readonly CowSpawnSite[];
  readonly beachCows: readonly CowSpawnSite[];
  readonly farmFood: readonly FoodSpawnSite[];
  readonly pathFood: readonly FoodSpawnSite[];
  readonly pathSeed: WorldPoint;
  readonly initialFood: readonly FoodSpawnSite[];
  readonly initialSeeds: readonly WorldPoint[];
  readonly initialPatches: readonly WorldPoint[];
  readonly extraPatchSlots: readonly WorldPoint[];
  readonly sproutSpots: readonly WorldPoint[];
  readonly obstacles: readonly ObstacleSite[];
  readonly rivalFarmers: readonly RivalFarmerSpawnSite[];
  readonly rivalBullSpawn: WorldPoint;
  readonly props: readonly PropSite[];
  readonly tidePhaseOffset: number;
}

const LAND_POOL: readonly FoodKind[] = LAND_FOOD_KINDS.flatMap((k) =>
  Array<FoodKind>(FOODS[k].spawnWeight).fill(k),
);
const TIDE_POOL: readonly FoodKind[] = TIDE_FOOD_KINDS.flatMap((k) =>
  Array<FoodKind>(FOODS[k].spawnWeight).fill(k),
);

function farEnough(pt: WorldPoint, list: readonly WorldPoint[], minDist: number): boolean {
  const m2 = minDist * minDist;
  for (const o of list) {
    const dx = pt.x - o.x;
    const dz = pt.z - o.z;
    if (dx * dx + dz * dz < m2) return false;
  }
  return true;
}

/** Picks a deterministic random point inside a named coastal forage zone. */
export function pickForagePoint(rng: SeededRng, zone: ForageZone): WorldPoint {
  const x = rng.range(-RULES.beachHalfX + 2.4, RULES.beachHalfX - 2.4);
  if (zone === "pasture") {
    return { x, z: rng.range(RULES.pastureMinZ + 2.0, RULES.pastureMaxZ - 0.8) };
  }
  if (zone === "dry") {
    return { x, z: rng.range(RULES.pastureMaxZ + 0.8, RULES.dryMaxZ - 0.8) };
  }
  return { x, z: rng.range(RULES.dryMaxZ + 0.8, RULES.shoreMaxZ - 2.0) };
}

export function pickLandFoodKind(rng: SeededRng): FoodKind {
  return rng.pick(LAND_POOL);
}

export function pickTideFoodKind(rng: SeededRng): FoodKind {
  return rng.pick(TIDE_POOL);
}

/**
 * Generates the complete deterministic Farmyard -> Coastal Path -> Beach Pasture layout.
 * Completely free of Three.js and DOM dependencies.
 */
export function buildCoastLayout(seed: number): CoastLayout {
  const root = new SeededRng(seed);
  const cowRng = root.fork("cows");
  const foodRng = root.fork("food");
  const patchRng = root.fork("patches");
  const obsRng = root.fork("obstacles");
  const rivalRng = root.fork("rivals");
  const propRng = root.fork("props");
  const tideRng = root.fork("tide");

  const farmCows: CowSpawnSite[] = COW_KINDS.map((kind) => {
    const def = COWS[kind];
    return {
      kind,
      x: def.farmHomeX + cowRng.range(-0.45, 0.45),
      z: def.farmHomeZ + cowRng.range(-0.35, 0.35),
    };
  });

  const beachCows: CowSpawnSite[] = COW_KINDS.map((kind) => {
    const def = COWS[kind];
    return {
      kind,
      x: def.homeX + cowRng.range(-1.1, 1.1),
      z: def.homeZ + cowRng.range(-0.8, 0.8),
    };
  });

  // Farmyard breakfast hay piles right in front of the player & cows.
  const farmFood: FoodSpawnSite[] = [
    { kind: pickLandFoodKind(foodRng), x: -1.6, z: -34.2 },
    { kind: pickLandFoodKind(foodRng), x: 1.8, z: -33.6 },
    { kind: pickLandFoodKind(foodRng), x: -4.2, z: -31.8 },
    { kind: pickLandFoodKind(foodRng), x: 3.4, z: -31.2 },
  ];

  // Coastal path forage + intro golden seed pod.
  const pathFood: FoodSpawnSite[] = [
    { kind: pickTideFoodKind(foodRng), x: -1.4, z: -24.0 },
    { kind: pickTideFoodKind(foodRng), x: 1.6, z: -19.5 },
  ];
  const pathSeed: WorldPoint = { x: 0.4, z: -21.2 };

  // Initial beach pasture forage (mix of safe pasture/clover and tide-risk salt kelp).
  const initialFood: FoodSpawnSite[] = [
    { kind: pickLandFoodKind(foodRng), x: foodRng.range(-2.6, 2.6), z: -9.2 },
  ];
  for (let i = 0; i < 4; i++) {
    const kind = pickLandFoodKind(foodRng);
    const pt = pickForagePoint(foodRng, FOODS[kind].zone);
    initialFood.push({ kind, x: pt.x, z: pt.z });
  }
  for (let i = 0; i < 3; i++) {
    const kind = pickTideFoodKind(foodRng);
    const pt = pickForagePoint(foodRng, FOODS[kind].zone);
    initialFood.push({ kind, x: pt.x, z: pt.z });
  }

  // Scarred coastal meadow patches (4 visible immediately + 8 extra slots for up to 8 restorations).
  const occupied: WorldPoint[] = [
    { x: RULES.centralX, z: RULES.centralZ },
    { x: RULES.gateX, z: RULES.gateZ + 2.5 },
  ];
  const openerPatch: WorldPoint = { x: 3.8, z: -8.6 };
  const initialPatches: WorldPoint[] = [openerPatch];
  occupied.push(openerPatch);

  const presetAngles = [-2.4, -0.5, 1.15, 2.55];
  for (let i = 0; i < 3; i++) {
    const ang = presetAngles[i]! + patchRng.range(-0.25, 0.25);
    const dist = patchRng.range(5.4, 9.6);
    const pt = {
      x: Math.max(-RULES.beachHalfX + 3.2, Math.min(RULES.beachHalfX - 3.2, RULES.centralX + Math.cos(ang) * dist)),
      z: Math.max(RULES.pastureMinZ + 2.2, Math.min(RULES.pastureMaxZ - 1.0, RULES.centralZ + Math.sin(ang) * dist * 0.72)),
    };
    initialPatches.push(pt);
    occupied.push(pt);
  }

  const extraPatchSlots: WorldPoint[] = [];
  for (let attempt = 0; attempt < 80 && extraPatchSlots.length < 10; attempt++) {
    const pt = {
      x: patchRng.range(-RULES.beachHalfX + 3.2, RULES.beachHalfX - 3.2),
      z: patchRng.range(RULES.pastureMinZ + 2.4, RULES.pastureMaxZ - 0.8),
    };
    if (farEnough(pt, occupied, 3.1)) {
      extraPatchSlots.push(pt);
      occupied.push(pt);
    }
  }

  // Golden Seed Pods: guarantee an opener pod right near beach entry + 3 around pasture.
  const initialSeeds: WorldPoint[] = [
    { x: 1.9, z: -10.8 },
    { x: -5.2, z: -8.4 },
    { x: 6.2, z: -3.2 },
    { x: -7.8, z: 0.6 },
  ];

  // Deterministic seed sprout spots around the coastal pasture perimeter.
  const sproutSpots: WorldPoint[] = [];
  for (let i = 0; i < 7; i++) {
    const x = -13.5 + i * 4.5 + patchRng.range(-1.1, 1.1);
    const z = patchRng.range(RULES.pastureMinZ + 2.2, RULES.pastureMaxZ - 0.6);
    sproutSpots.push({ x, z });
  }

  // Breakable Mulch Crates & Mossy Basalt Stones (picked via table fields, never literal ids)
  const breakableKind: ObstacleKind = OBSTACLE_KINDS.find((k) => OBSTACLES[k].breakable) ?? OBSTACLE_KINDS[0]!;
  const solidKind: ObstacleKind = OBSTACLE_KINDS.find((k) => !OBSTACLES[k].breakable) ?? OBSTACLE_KINDS[0]!;
  const obstacles: ObstacleSite[] = [];
  for (let attempt = 0; attempt < 70 && obstacles.length < 6; attempt++) {
    const pt = {
      x: obsRng.range(-RULES.beachHalfX + 3.0, RULES.beachHalfX - 3.0),
      z: obsRng.range(RULES.pastureMinZ + 2.8, RULES.dryMaxZ - 2.0),
    };
    if (!farEnough(pt, occupied, 3.4)) continue;
    const kind: ObstacleKind = obstacles.length % 3 === 2 ? solidKind : breakableKind;
    obstacles.push({ kind, x: pt.x, z: pt.z });
    occupied.push(pt);
  }

  const rivalFarmers: RivalFarmerSpawnSite[] = RIVAL_FARMER_KINDS.map((kind) => {
    const def = RIVAL_FARMERS[kind];
    return {
      kind,
      x: def.spawnX + rivalRng.range(-1.0, 1.0),
      z: def.spawnZ + rivalRng.range(-0.8, 0.8),
    };
  });

  const rivalBullSpawn: WorldPoint = {
    x: rivalRng.range(-4.5, 4.5),
    z: 2.8 + rivalRng.range(-0.6, 0.8),
  };

  // Organic coastal props (weathered croft barn, driftwood fencing, mossy path boulders, standing stones, Seaside Fair sign, North Gate & Fair Truck)
  const props: PropSite[] = [
    { x: -9.8, z: RULES.farmMinZ + 2.6, width: 5.6, height: 3.8, depth: 4.4, rotY: 0.08, kind: "farmBarn" },
    { x: 9.6, z: RULES.farmMinZ + 2.2, width: 4.2, height: 2.6, depth: 3.6, rotY: -0.06, kind: "farmBarn" },
    { x: -7.6, z: RULES.farmMaxZ + 0.1, width: 5.2, height: 1.35, depth: 0.35, rotY: 0, kind: "farmFence" },
    { x: 7.6, z: RULES.farmMaxZ + 0.1, width: 5.2, height: 1.35, depth: 0.35, rotY: 0, kind: "farmFence" },
    { x: -12.0, z: (RULES.farmMinZ + RULES.farmMaxZ) * 0.5, width: 0.35, height: 1.45, depth: 11.4, rotY: 0, kind: "farmFence" },
    { x: 12.0, z: (RULES.farmMinZ + RULES.farmMaxZ) * 0.5, width: 0.35, height: 1.45, depth: 11.4, rotY: 0, kind: "farmFence" },

    // Coastal path mossy stones
    { x: -5.4, z: -25.2, width: 2.0, height: 1.1, depth: 1.6, rotY: 0.4, kind: "pathRock" },
    { x: 5.1, z: -22.6, width: 1.7, height: 0.9, depth: 1.5, rotY: -0.5, kind: "pathRock" },
    { x: -4.6, z: -18.4, width: 1.8, height: 0.95, depth: 1.4, rotY: 0.25, kind: "pathRock" },
    { x: 5.5, z: -17.0, width: 1.6, height: 0.85, depth: 1.3, rotY: -0.2, kind: "pathRock" },

    // Weird, slightly crooked ancient coastal standing stones flanking the pasture
    { x: -16.8, z: -11.4, width: 1.15, height: 3.6, depth: 0.85, rotY: 0.22, kind: "standingStone" },
    { x: 16.6, z: -10.8, width: 1.05, height: 3.3, depth: 0.9, rotY: -0.31, kind: "standingStone" },

    // Seaside Fair wooden sign near the north pasture ridge
    { x: -7.4, z: RULES.pastureMinZ - 0.3, width: 5.2, height: 2.4, depth: 0.32, rotY: 0.14, kind: "fairSign" },
    // Wool-felt timber arch and bunting framing the North Gate ceremony
    { x: RULES.gateX, z: RULES.gateZ + 0.15, width: 5.2, height: 3.5, depth: 0.4, rotY: 0, kind: "fairArch" },

    // North Exit Gate posts
    { x: RULES.gateX - RULES.gateHalfWidth, z: RULES.gateZ, width: 0.55, height: 3.3, depth: 0.55, rotY: 0, kind: "gatePost" },
    { x: RULES.gateX + RULES.gateHalfWidth, z: RULES.gateZ, width: 0.55, height: 3.3, depth: 0.55, rotY: 0, kind: "gatePost" },

    // Fair Truck waiting beyond the north gate (shown when gate opens)
    { x: RULES.gateX + 6.4, z: RULES.gateZ - 2.4, width: 3.5, height: 2.3, depth: 5.5, rotY: -0.18, kind: "truck" },

    // Coastal haystacks & driftwood logs
    { x: -15.2, z: RULES.pastureMinZ + 0.6, width: 2.4, height: 1.5, depth: 1.8, rotY: 0.2, kind: "hayStack" },
    { x: 15.0, z: RULES.pastureMinZ + 0.6, width: 2.4, height: 1.5, depth: 1.8, rotY: -0.25, kind: "hayStack" },

    // Hand-stacked coastal stone cairns & weathered driftwood signpost along path & ridge
    { x: -4.2, z: -27.4, width: 1.1, height: 1.55, depth: 1.1, rotY: 0.3, kind: "cairn" },
    { x: 4.5, z: -15.6, width: 1.25, height: 1.7, depth: 1.25, rotY: -0.4, kind: "cairn" },
    { x: -14.8, z: 3.4, width: 1.35, height: 1.8, depth: 1.35, rotY: 0.15, kind: "cairn" },
    { x: 14.4, z: 2.8, width: 1.15, height: 1.5, depth: 1.15, rotY: -0.2, kind: "cairn" },
    { x: 4.8, z: -24.4, width: 1.3, height: 2.1, depth: 0.3, rotY: -0.35, kind: "directionSign" },
    { x: 9.2, z: RULES.pastureMinZ - 0.1, width: 1.4, height: 2.2, depth: 0.3, rotY: -0.22, kind: "directionSign" },
  ];

  for (let i = 0; i < 3; i++) {
    props.push({
      x: propRng.range(-14.5, 14.5),
      z: RULES.pastureMaxZ + propRng.range(1.2, 3.6),
      width: propRng.range(1.9, 3.0),
      height: 0.45,
      depth: 0.55,
      rotY: propRng.range(-0.6, 0.6),
      kind: "driftwood",
    });
  }

  // Weathered beachside coastal croft huts framing the sandy cove flanks (matching org1.jpg panel 4!)
  props.push(
    { x: -17.6, z: 4.4, width: 4.0, height: 3.1, depth: 3.4, rotY: 0.42, kind: "farmBarn" },
    { x: 17.8, z: 5.0, width: 3.8, height: 2.9, depth: 3.2, rotY: -0.46, kind: "farmBarn" },
  );

  return {
    seed,
    farmCows,
    beachCows,
    farmFood,
    pathFood,
    pathSeed,
    initialFood,
    initialSeeds,
    initialPatches,
    extraPatchSlots,
    sproutSpots,
    obstacles,
    rivalFarmers,
    rivalBullSpawn,
    props,
    tidePhaseOffset: tideRng.range(0, Math.PI * 0.45),
  };
}
