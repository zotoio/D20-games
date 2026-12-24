import { idsOf, table, type Table } from "@demos/core";
import type { CommodityId } from "./commodities.ts";
import type { WeaponId } from "./weapons.ts";

export type EnemyId = "raider" | "corvette" | "drone" | "sentry" | "walker";
export type BrainId = "flank" | "broadside" | "patrol" | "turret" | "stalk";

export interface EnemyDef {
  name: string;
  brain: BrainId;
  /** Where it fights. Ground kinds stand on the terrain. */
  realm: "space" | "ground";
  hull: number;
  shield: number;
  /** Shield regained per second after four quiet seconds. */
  regen: number;
  speed: number;
  accel: number;
  /** Radians a second. */
  turn: number;
  weapon: WeaponId;
  /** Muzzles, in its own space. Shots cycle through them. */
  muzzles: readonly (readonly [number, number, number])[];
  /** Shots in a burst and the pause after it. */
  burst: readonly [number, number];
  /** Notices the player inside `sight`, fires inside `range`, keeps about `keep` away. */
  sight: number;
  range: number;
  keep: number;
  /** Hit radius in metres. */
  radius: number;
  bounty: number;
  drops: readonly { item: CommodityId; units: readonly [number, number] }[];
}

const ROWS: Record<EnemyId, EnemyDef> = {
  raider: { name: "Raider interceptor", brain: "flank", realm: "space", hull: 46, shield: 0, regen: 0, speed: 210, accel: 95, turn: 1.7, weapon: "raiderbolt", muzzles: [[-1.9, -0.2, -3], [1.9, -0.2, -3]], burst: [6, 1.3], sight: 3600, range: 900, keep: 260, radius: 6, bounty: 260, drops: [{ item: "scrap", units: [2, 5] }] },
  corvette: { name: "Syndicate corvette", brain: "broadside", realm: "space", hull: 210, shield: 140, regen: 9, speed: 95, accel: 26, turn: 0.5, weapon: "corvettebolt", muzzles: [[-4, 1.6, -7], [4, 1.6, -7], [0, -2.2, -9]], burst: [6, 1.6], sight: 4200, range: 1300, keep: 620, radius: 15, bounty: 1150, drops: [{ item: "components", units: [2, 4] }, { item: "salvage", units: [2, 5] }] },
  drone: { name: "Perimeter drone", brain: "patrol", realm: "space", hull: 60, shield: 24, regen: 6, speed: 70, accel: 34, turn: 1.1, weapon: "dronebolt", muzzles: [[0, 0, -2.4]], burst: [4, 1.5], sight: 1500, range: 850, keep: 320, radius: 4, bounty: 180, drops: [{ item: "scrap", units: [1, 3] }, { item: "components", units: [0, 1] }] },
  sentry: { name: "Guardian turret", brain: "turret", realm: "ground", hull: 90, shield: 40, regen: 5, speed: 0, accel: 0, turn: 1.3, weapon: "sentrybolt", muzzles: [[-0.34, 1.9, -1.2], [0.34, 1.9, -1.2]], burst: [4, 1.7], sight: 75, range: 62, keep: 0, radius: 1.4, bounty: 160, drops: [{ item: "scrap", units: [2, 4] }] },
  walker: { name: "Guardian walker", brain: "stalk", realm: "ground", hull: 70, shield: 0, regen: 0, speed: 4.2, accel: 9, turn: 2.2, weapon: "walkerbolt", muzzles: [[0, 1.55, -0.9]], burst: [5, 1.5], sight: 60, range: 34, keep: 14, radius: 1.3, bounty: 140, drops: [{ item: "scrap", units: [1, 3] }] },
};

export const ENEMIES: Table<EnemyId, EnemyDef> = table<EnemyId, EnemyDef>(ROWS);
export const ENEMY_IDS = idsOf(ENEMIES);
