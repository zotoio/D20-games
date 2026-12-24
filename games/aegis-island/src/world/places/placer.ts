import type { SeededRng } from "@demos/core";
import type { BiomeId } from "../../content/biomes.ts";
import type { EnemyKind } from "../../content/enemies.ts";
import { terrainHeight } from "../sample.ts";
import type { World } from "../types.ts";

/** Where the island generator decided the big things go. */
export interface Sites {
  camp: { x: number; z: number };
  ruins: { x: number; z: number };
  lookout: { x: number; z: number };
  angles: { city: number; forest: number; caves: number; camp: number };
  topY: number;
}

/** Yaw whose forward (-sin, -cos) points along dx,dz. */
export const yawToward = (dx: number, dz: number): number => Math.atan2(-dx, -dz);

export type Placer = ReturnType<typeof placer>;

/**
 * What a place needs to put things on the island. Crates and canisters are numbered in the order
 * they are placed, and saves refer to them by number, so add new places after the existing ones.
 */
export function placer(world: World, rng: SeededRng, sites: Sites) {
  let crates = 0;
  let canisters = 0;
  const ground = (x: number, z: number): number => terrainHeight(world.height, x, z);
  return {
    world,
    rng,
    sites,
    ground,
    crate(x: number, z: number, tier: 1 | 2 | 3, y = ground(x, z), yaw = rng.range(0, 6.28)): void {
      world.crates.push({ id: `crate-${crates++}`, x, y, z, yaw, tier });
    },
    canister(x: number, z: number, y = ground(x, z)): void {
      world.canisters.push({ id: `cell-${canisters++}`, x, y, z });
    },
    garrison(id: string, x: number, z: number, y: number, radius: number, units: EnemyKind[]): void {
      world.garrisons.push({ id, x, z, y, radius, units });
    },
    terminal(id: string, x: number, z: number, y: number, yaw: number): void {
      world.terminals.push({ id, x, y, z, yaw });
    },
    landmark(id: string, name: string, biome: BiomeId, x: number, z: number, radius: number, y = ground(x, z)): void {
      world.landmarks.push({ id, name, biome, x, z, y, radius });
    },
  };
}
