import { SeededRng } from "@demos/core";
import { COW_KINDS, COWS, type CowKind } from "../content/cows.ts";
import { FOODS, LAND_FOOD_KINDS, TIDE_FOOD_KINDS, type BeachZone, type FoodKind } from "../content/foods.ts";
import { RIVAL_KINDS, RIVALS, type RivalKind } from "../content/rivals.ts";
import { RULES } from "../content/rules.ts";

export interface FoodSpawnSite {
  readonly kind: FoodKind;
  readonly x: number;
  readonly z: number;
}

export interface PropSite {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly kind: "duneBale" | "driftwood" | "duneFence";
}

export interface CowSpawnSite {
  readonly kind: CowKind;
  readonly x: number;
  readonly z: number;
}

export interface RivalSpawnSite {
  readonly kind: RivalKind;
  readonly x: number;
  readonly z: number;
}

export interface BeachLayout {
  readonly seed: number;
  readonly initialFood: readonly FoodSpawnSite[];
  readonly cows: readonly CowSpawnSite[];
  readonly rivals: readonly RivalSpawnSite[];
  readonly props: readonly PropSite[];
  /** Starting phase of the tide cycle in radians so different seeds vary tide timing slightly. */
  readonly tidePhaseOffset: number;
}

const LAND_POOL: readonly FoodKind[] = LAND_FOOD_KINDS.flatMap((k) => Array<FoodKind>(FOODS[k].spawnWeight).fill(k));

/** Picks a deterministic random point inside a named beach zone. */
export function pickZonePoint(rng: SeededRng, zone: BeachZone): { x: number; z: number } {
  const x = rng.range(-RULES.beachHalfX + 2.2, RULES.beachHalfX - 2.2);
  if (zone === "dune") return { x, z: rng.range(RULES.duneMinZ + 1.1, RULES.duneMaxZ - 0.6) };
  if (zone === "dry") return { x, z: rng.range(RULES.duneMaxZ + 1.0, RULES.dryMaxZ - 0.8) };
  return { x, z: rng.range(RULES.dryMaxZ + 1.1, RULES.shoreMaxZ - 1.6) };
}

/** Picks a deterministic land food kind from the weighted food table. */
export function pickLandFoodKind(rng: SeededRng): FoodKind {
  return rng.pick(LAND_POOL);
}

/** Picks a deterministic tide-washed food kind from the food table. */
export function pickTideFoodKind(rng: SeededRng): FoodKind {
  return rng.pick(TIDE_FOOD_KINDS);
}

/** Builds a deterministic beach layout for a given seed. Free of Three.js and DOM. */
export function buildBeach(seed: number): BeachLayout {
  const root = new SeededRng(seed);
  const foodRng = root.fork("initial-food");
  const cowRng = root.fork("cows");
  const rivalRng = root.fork("rivals");
  const propRng = root.fork("props");
  const tideRng = root.fork("tide");

  const cows: CowSpawnSite[] = COW_KINDS.map((kind) => {
    const def = COWS[kind];
    return {
      kind,
      x: def.homeX + cowRng.range(-1.4, 1.4),
      z: def.homeZ + cowRng.range(-1.0, 1.0),
    };
  });

  const rivals: RivalSpawnSite[] = RIVAL_KINDS.map((kind) => {
    const def = RIVALS[kind];
    return {
      kind,
      x: def.spawnX + rivalRng.range(-1.2, 1.2),
      z: def.spawnZ + rivalRng.range(-0.9, 0.9),
    };
  });

  const initialFood: FoodSpawnSite[] = [];
  // Guarantee an immediate nearby reward in the first 2 seconds so the player's first feed happens right away.
  const firstLandKind = pickLandFoodKind(foodRng);
  initialFood.push({
    kind: firstLandKind,
    x: foodRng.range(-3.5, 3.5),
    z: foodRng.range(-5.5, -2.5),
  });
  for (let i = 0; i < 4; i++) {
    const kind = pickLandFoodKind(foodRng);
    const pt = pickZonePoint(foodRng, FOODS[kind].zone);
    initialFood.push({ kind, x: pt.x, z: pt.z });
  }
  for (let i = 0; i < 3; i++) {
    const kind = pickTideFoodKind(foodRng);
    const pt = pickZonePoint(foodRng, FOODS[kind].zone);
    initialFood.push({ kind, x: pt.x, z: pt.z });
  }

  const props: PropSite[] = [
    // Simple grey-box hay stacks and fence posts along the back dune edge to orient the camera clearly.
    { x: -14.5, z: RULES.duneMinZ - 0.5, width: 2.2, height: 1.4, depth: 1.6, kind: "duneBale" },
    { x: 14.5, z: RULES.duneMinZ - 0.5, width: 2.2, height: 1.4, depth: 1.6, kind: "duneBale" },
    { x: 0, z: RULES.duneMinZ - 0.6, width: 6.4, height: 0.95, depth: 0.35, kind: "duneFence" },
  ];
  for (let i = 0; i < 2; i++) {
    props.push({
      x: propRng.range(-13, 13),
      z: RULES.duneMinZ + propRng.range(-0.3, 0.2),
      width: propRng.range(1.6, 2.6),
      height: 0.5,
      depth: 0.55,
      kind: "driftwood",
    });
  }

  return {
    seed,
    initialFood,
    cows,
    rivals,
    props,
    tidePhaseOffset: tideRng.range(0, Math.PI * 0.45),
  };
}
