import { FOODS } from "../content/foods.ts";
import { RULES } from "../content/rules.ts";
import { RIVAL_FARMERS } from "../content/threats.ts";
import type { HighlandFurySim, SimInput } from "./sim.ts";

export type BotName = "idle" | "careful" | "greedy";
export type BotFn = (sim: HighlandFurySim) => SimInput;

function moveToward(px: number, pz: number, tx: number, tz: number): { x: number; z: number; yaw: number; dist: number } {
  const dx = tx - px;
  const dz = tz - pz;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001) return { x: 0, z: 0, yaw: 0, dist: 0 };
  return { x: dx / dist, z: dz / dist, yaw: Math.atan2(dx, dz), dist };
}

function closestBy<T extends { x: number; z: number }>(list: readonly T[], px: number, pz: number): T | null {
  let best: T | null = null;
  let bestD2 = Number.POSITIVE_INFINITY;
  for (const item of list) {
    const dx = item.x - px;
    const dz = item.z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = item;
    }
  }
  return best;
}

/** Handles the playable farmyard -> coastal path intro cleanly for both careful and greedy bots. */
function playIntro(sim: HighlandFurySim): SimInput | null {
  const p = sim.player;
  if (sim.chapter === "farm_groom") {
    const cow = closestBy(sim.cows, p.x, p.z);
    if (sim.introBrushed < 1 && cow) {
      const m = moveToward(p.x, p.z, cow.x, cow.z);
      return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, brush: m.dist <= RULES.brushRange - 0.3 };
    }
    if (sim.introFed < 1) {
      if (p.carryingFood.length === 0) {
        const food = closestBy(sim.foods, p.x, p.z);
        if (food) {
          const m = moveToward(p.x, p.z, food.x, food.z);
          return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, calm: true };
        }
      } else if (cow) {
        const m = moveToward(p.x, p.z, cow.x, cow.z);
        return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, interact: m.dist <= RULES.feedRange - 0.3 };
      }
    }
    return { worldMoveX: 0, worldMoveZ: 1, lookYaw: 0 };
  }

  if (sim.chapter === "farm_raid" || sim.chapter === "coastal_path") {
    const m = moveToward(p.x, p.z, 0, RULES.pastureMinZ + 2.0);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, dash: sim.chapter === "coastal_path" };
  }

  return null;
}

/**
 * Careful bot: dodges shotguns & Barnacle cleanly, calms down to gather/plant seeds,
 * brushes & feeds the Highland lineage steadily, blasts mowers when Anger is ready,
 * and leads the herd through the North Gate to win consistently.
 */
function carefulBot(sim: HighlandFurySim): SimInput {
  const intro = playIntro(sim);
  if (intro) return intro;

  const p = sim.player;

  // 1. Dodge imminent shotgun cones or Barnacle charge!
  for (const r of sim.rivalFarmers) {
    if (r.state === "aim" && r.aimTimer < 0.55) {
      const def = RIVAL_FARMERS[r.kind];
      const d = Math.hypot(p.x - r.x, p.z - r.z);
      if (d <= def.shotRange + 0.5) {
        const perpX = -Math.cos(r.aimYaw);
        const perpZ = Math.sin(r.aimYaw);
        return { worldMoveX: perpX, worldMoveZ: perpZ, lookYaw: Math.atan2(perpX, perpZ), dash: true };
      }
    }
  }
  if (sim.rivalBull.state === "telegraph" || sim.rivalBull.state === "charge") {
    const b = sim.rivalBull;
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d < 7.5) {
      const perpX = -b.chargeDirZ;
      const perpZ = b.chargeDirX;
      return { worldMoveX: perpX, worldMoveZ: perpZ, lookYaw: Math.atan2(perpX, perpZ), dash: b.state === "charge" || b.timer < 0.35 };
    }
  }

  // 2. If North Gate is open, escort the herd straight to the gate!
  if (sim.gateOpen) {
    const m = moveToward(p.x, p.z, RULES.gateX, RULES.gateZ + 0.4);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, calm: true };
  }

  // 2b. Stage 4 Boss (Lord Archibald's Judge-o-Matic Carriage): dodge red tape, fire Herd Moo Shockwave & Rage Charge!
  if (sim.judgeBoss.active && !sim.judgeBoss.defeated) {
    for (const r of sim.tapeRibbons) {
      if (Math.hypot(r.x - p.x, r.z - p.z) < 3.6) {
        const perpX = -r.vz;
        const perpZ = r.vx;
        const plen = Math.hypot(perpX, perpZ) || 1;
        return { worldMoveX: perpX / plen, worldMoveZ: perpZ / plen, lookYaw: Math.atan2(perpX, perpZ), dash: true };
      }
    }
    if (sim.mooShockwaveReady) {
      return { mooShockwave: true };
    }
    const bm = moveToward(p.x, p.z, sim.judgeBoss.x, sim.judgeBoss.z);
    if (p.anger >= RULES.rageChargeCost && bm.dist <= 7.4) {
      return { worldMoveX: bm.x, worldMoveZ: bm.z, lookYaw: bm.yaw, charge: true };
    }
    if (sim.brushedCowsCount < RULES.mooShockwaveMinBrushed) {
      const cow = sim.cows.find((c) => c.state !== "lost" && c.groomed < 0.55);
      if (cow) {
        const cm = moveToward(p.x, p.z, cow.x, cow.z);
        return { worldMoveX: cm.x, worldMoveZ: cm.z, lookYaw: cm.yaw, brush: cm.dist <= RULES.brushRange - 0.3 };
      }
    }
    if (p.anger < RULES.rageChargeCost) {
      return { worldMoveX: bm.x, worldMoveZ: bm.z, lookYaw: bm.yaw, taunt: true, dash: bm.dist < 4.5 };
    }
    return { worldMoveX: bm.x, worldMoveZ: bm.z, lookYaw: bm.yaw };
  }

  // 3. Defend Central Pasture & clear mowers (especially in Final Wave or when mowers approach Central Pasture).
  const nearestMower = closestBy(sim.mowers, RULES.centralX, RULES.centralZ);
  const mowerDistCentral = nearestMower
    ? Math.hypot(nearestMower.x - RULES.centralX, nearestMower.z - RULES.centralZ)
    : 99;
  const urgentMower =
    nearestMower &&
    (sim.chapter === "final_wave" || sim.centralHp < 82 || sim.mowers.length >= 2 || mowerDistCentral < 6.5);
  if (urgentMower && nearestMower) {
    const m = moveToward(p.x, p.z, nearestMower.x, nearestMower.z);
    if (p.anger >= RULES.rageChargeCost && (p.carryingSeeds === 0 || sim.chapter === "final_wave" || sim.centralHp < 65) && m.dist <= 6.8) {
      return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, charge: true };
    }
    if (p.anger < RULES.rageChargeCost) {
      if (m.dist <= 3.3) {
        const sidestepX = -m.z;
        const sidestepZ = m.x;
        return { worldMoveX: sidestepX, worldMoveZ: sidestepZ, lookYaw: m.yaw, dash: true, taunt: true };
      }
      return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, taunt: true };
    }
    if (sim.chapter === "final_wave" || sim.centralHp < 65) {
      return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw };
    }
  }

  // 4. Plant carried seeds calmly onto damaged patches.
  const damagedPatches = sim.patches.filter((pt) => pt.state === "damaged");
  if (p.carryingSeeds > 0 && damagedPatches.length > 0 && sim.patchesRestored < RULES.patchesGoal) {
    const patch = closestBy(damagedPatches, p.x, p.z)!;
    const m = moveToward(p.x, p.z, patch.x, patch.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, calm: true, interact: m.dist <= RULES.plantRange + 0.5 };
  }

  // 5. Brush & feed Highland cows to build lineage value and prevent starvation.
  const aliveCows = sim.cows.filter((c) => c.state !== "lost" && c.state !== "departed");
  const hungryCow = aliveCows.find((c) => c.hunger < 45);
  if (hungryCow && p.carryingFood.length > 0) {
    const m = moveToward(p.x, p.z, hungryCow.x, hungryCow.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, interact: m.dist <= RULES.feedRange - 0.3 };
  }

  const unbrushedCow = aliveCows.find((c) => c.groomed < 0.72);
  if (unbrushedCow && (sim.brushedCowsCount < RULES.minBrushedCowsGoal || sim.herdFairValue <= sim.rivalScore + 25 || sim.herdFairValue < RULES.minFairValueGoal)) {
    const m = moveToward(p.x, p.z, unbrushedCow.x, unbrushedCow.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, brush: m.dist <= RULES.brushRange - 0.3 };
  }

  // 6. Gather seeds to finish meadow restoration!
  if (sim.patchesRestored < RULES.patchesGoal && p.carryingSeeds < RULES.maxCarrySeeds) {
    const seed = closestBy(sim.seeds, p.x, p.z);
    if (seed) {
      const m = moveToward(p.x, p.z, seed.x, seed.z);
      return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, calm: true };
    }
    // Smash a breakable crate if no seeds on the floor!
    const crate = closestBy(
      sim.obstacles.filter((o) => !o.broken),
      p.x,
      p.z,
    );
    if (crate && p.anger >= RULES.rageChargeCost) {
      const m = moveToward(p.x, p.z, crate.x, crate.z);
      return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, charge: m.dist <= 5.5 };
    }
  }

  // 7. Feed cows to push Fair Value comfortably ahead of rivals.
  if (p.carryingFood.length > 0 && aliveCows.length > 0) {
    const cow = closestBy(aliveCows, p.x, p.z)!;
    const m = moveToward(p.x, p.z, cow.x, cow.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, interact: m.dist <= RULES.feedRange - 0.3 };
  }
  const safeFoods = sim.foods.filter((f) => !FOODS[f.kind].washRisk);
  const food = closestBy(safeFoods.length > 0 ? safeFoods : sim.foods, p.x, p.z);
  if (food) {
    const m = moveToward(p.x, p.z, food.x, food.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, calm: true };
  }

  // Fallback: brush nearest cow to keep raising lineage value.
  if (aliveCows.length > 0) {
    const cow = closestBy(aliveCows, p.x, p.z)!;
    const m = moveToward(p.x, p.z, cow.x, cow.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, brush: m.dist <= RULES.brushRange - 0.3 };
  }
  return {};
}

/**
 * Greedy high-risk bot: chases high-value tide kelp, aggressively taunts Rival Bull Barnacle
 * into mowers, spams Rage Charges into crates/mowers without calming down first, and skips
 * cautious shotgun dodges. Wins with higher peak scores when luck/timing align, and eats more hits.
 */
function greedyBot(sim: HighlandFurySim): SimInput {
  const intro = playIntro(sim);
  if (intro) return intro;

  const p = sim.player;

  if (sim.gateOpen) {
    const m = moveToward(p.x, p.z, RULES.gateX, RULES.gateZ + 0.4);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, dash: true };
  }

  // Aggressively bait Barnacle into mowers!
  if (sim.mowers.length > 0 && sim.rivalBull.state === "prowl") {
    const mower = closestBy(sim.mowers, sim.rivalBull.x, sim.rivalBull.z);
    if (mower) {
      // Stand behind the mower relative to Barnacle and bellow!
      const dx = mower.x - sim.rivalBull.x;
      const dz = mower.z - sim.rivalBull.z;
      const len = Math.hypot(dx, dz) || 1;
      const lureX = mower.x + (dx / len) * 2.4;
      const lureZ = mower.z + (dz / len) * 2.4;
      const m = moveToward(p.x, p.z, lureX, lureZ);
      if (m.dist < 2.2) {
        return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, taunt: true };
      }
      if (p.anger >= RULES.rageChargeCost && Math.hypot(p.x - mower.x, p.z - mower.z) < 6.0) {
        const cm = moveToward(p.x, p.z, mower.x, mower.z);
        return { worldMoveX: cm.x, worldMoveZ: cm.z, lookYaw: cm.yaw, charge: true };
      }
      return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, taunt: true };
    }
  }

  // Spam Rage Charge on any mower or crate!
  const mower = closestBy(sim.mowers, p.x, p.z);
  if (mower && p.anger >= RULES.rageChargeCost) {
    const m = moveToward(p.x, p.z, mower.x, mower.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, charge: m.dist <= 6.5 };
  }

  // Prioritize high-value tide kelp!
  const kelpFoods = sim.foods.filter((f) => FOODS[f.kind].washRisk);
  if (p.carryingFood.length < RULES.maxCarryFood && kelpFoods.length > 0 && sim.totalFeeds < 14) {
    const kelp = closestBy(kelpFoods, p.x, p.z)!;
    const m = moveToward(p.x, p.z, kelp.x, kelp.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, taunt: p.anger < 50 };
  }

  // Brush ALL 4 cows to 100% for massive Gen 2 lineage multiplier!
  const aliveCows = sim.cows.filter((c) => c.state !== "lost" && c.state !== "departed");
  const unmaxedCow = aliveCows.find((c) => c.groomed < 0.98);
  if (unmaxedCow && sim.centralHp > 35) {
    const m = moveToward(p.x, p.z, unmaxedCow.x, unmaxedCow.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, brush: m.dist <= RULES.brushRange - 0.2, interact: p.carryingFood.length > 0 && m.dist <= RULES.feedRange };
  }

  // Plant & gather seeds to trigger Final Wave (without holding Shift calm, taking risks!).
  const damagedPatches = sim.patches.filter((pt) => pt.state === "damaged");
  if (p.carryingSeeds > 0 && damagedPatches.length > 0 && sim.patchesRestored < RULES.patchesGoal) {
    const patch = closestBy(damagedPatches, p.x, p.z)!;
    const m = moveToward(p.x, p.z, patch.x, patch.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, interact: m.dist <= RULES.plantRange + 0.6 };
  }

  if (sim.patchesRestored < RULES.patchesGoal) {
    const seed = closestBy(sim.seeds, p.x, p.z);
    if (seed) {
      const m = moveToward(p.x, p.z, seed.x, seed.z);
      return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw };
    }
  }

  // Feed remaining cows or rush mowers
  if (p.carryingFood.length > 0 && aliveCows.length > 0) {
    const cow = closestBy(aliveCows, p.x, p.z)!;
    const m = moveToward(p.x, p.z, cow.x, cow.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, interact: m.dist <= RULES.feedRange };
  }
  if (mower) {
    const m = moveToward(p.x, p.z, mower.x, mower.z);
    return { worldMoveX: m.x, worldMoveZ: m.z, lookYaw: m.yaw, taunt: true, dash: m.dist < 3.2 };
  }
  return {};
}

export const bots: Readonly<Record<BotName, BotFn>> = {
  idle: () => ({}),
  careful: carefulBot,
  greedy: greedyBot,
};
