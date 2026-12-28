import { FOODS } from "../content/foods.ts";
import { RIVALS } from "../content/rivals.ts";
import { RULES } from "../content/rules.ts";
import type { BeachSim, CowState, FoodItem, RivalState, SimInput } from "./sim.ts";

function wrapAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function isThreatenedByRival(sim: BeachSim, rival: RivalState): boolean {
  if (rival.state !== "aim") return false;
  const def = RIVALS[rival.kind];
  const dx = sim.player.x - rival.x;
  const dz = sim.player.z - rival.z;
  const dist = Math.hypot(dx, dz);
  if (dist > def.blastRange + 1.2) return false;
  const diff = Math.abs(wrapAngle(Math.atan2(dx, dz) - rival.aimYaw));
  return diff <= def.coneHalfAngle + 0.35;
}

function evadeRival(sim: BeachSim, rival: RivalState): SimInput {
  const def = RIVALS[rival.kind];
  const dx = sim.player.x - rival.x;
  const dz = sim.player.z - rival.z;
  const relAngle = wrapAngle(Math.atan2(dx, dz) - rival.aimYaw);
  // Step cleanly outside the side of the cone we are already closer to, with a slight push away from the barrel.
  const side = relAngle >= 0 ? 1 : -1;
  const perpX = Math.cos(rival.aimYaw) * side + Math.sin(rival.aimYaw) * 0.25;
  const perpZ = -Math.sin(rival.aimYaw) * side + Math.cos(rival.aimYaw) * 0.25;
  const len = Math.hypot(perpX, perpZ) || 1;
  return {
    x: perpX / len,
    z: perpZ / len,
    dash: rival.aimTimer <= def.lockSeconds + 0.08,
    feed: false,
  };
}

function steerTo(px: number, pz: number, tx: number, tz: number, dash = false, feed = false): SimInput {
  const dx = tx - px;
  const dz = tz - pz;
  const d = Math.hypot(dx, dz);
  if (d < 0.1) return { x: 0, z: 0, dash, feed };
  return { x: dx / d, z: dz / d, dash, feed };
}

function hungriestCow(sim: BeachSim): CowState | null {
  let best: CowState | null = null;
  for (const cow of sim.cows) {
    if (cow.state === "departed") continue;
    if (!best || cow.hunger < best.hunger) best = cow;
  }
  return best;
}

/** Three bots required by the D20 greybox balance gate (`run_bots.mjs`). */
export const bots = {
  /** Stands still and does nothing — proves the level does not play itself. */
  idle(_sim: BeachSim): SimInput {
    return { x: 0, z: 0, dash: false, feed: false };
  },

  /** Plays safely: evades rival shotgun cones, prefers dry food, keeps the hungriest cow fed. */
  careful(sim: BeachSim): SimInput {
    const { player } = sim;

    // 1. Immediately dodge out of any active rival shotgun telegraph cone.
    for (const rival of sim.rivals) {
      if (isThreatenedByRival(sim, rival)) return evadeRival(sim, rival);
    }

    // 2. If carrying food, deliver to the hungriest cow (toss-feeding as soon as in range).
    const hungry = hungriestCow(sim);
    if (player.carrying.length > 0 && hungry) {
      const dist = Math.hypot(hungry.x - player.x, hungry.z - player.z);
      // Avoid walking right into a loaded rival farmer while delivering.
      return steerTo(player.x, player.z, hungry.x, hungry.z, false, dist <= RULES.tossFeedRadius);
    }

    // 3. Pick safe land food (hay / grass), staying clear of rivals and incoming high tide.
    let bestFood: FoodItem | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const item of sim.foods) {
      const def = FOODS[item.kind];
      // Careful player stays out of the wet tide zone (except when starving for food and tide is very low).
      if (def.washRisk) continue;
      const dist = Math.hypot(item.x - player.x, item.z - player.z);
      const minRivalDist = Math.min(...sim.rivals.map((r) => Math.hypot(r.x - item.x, r.z - item.z)));
      const score = -dist + Math.min(minRivalDist, 9) * 0.9;
      if (score > bestScore) {
        bestScore = score;
        bestFood = item;
      }
    }

    if (bestFood) {
      return steerTo(player.x, player.z, bestFood.x, bestFood.z, false, false);
    }

    // If no dry food right now, wait near the hungriest cow away from rivals.
    if (hungry) {
      return steerTo(player.x, player.z, hungry.x, hungry.z - 1.5, false, false);
    }
    return { x: 0, z: 0, dash: false, feed: false };
  },

  /** Risk-taker: aggressively chases high-value seaweed in the tide zone and races rival farmers directly. */
  greedy(sim: BeachSim): SimInput {
    const { player } = sim;
    const hungry = hungriestCow(sim);

    // Only tries a late dodge when already down to 1 heart; otherwise greedily pushes through danger for seaweed!
    if (player.hearts <= 1) {
      for (const rival of sim.rivals) {
        if (isThreatenedByRival(sim, rival) && rival.aimLocked) return evadeRival(sim, rival);
      }
    }

    // If full carry OR a cow is critically hungry while carrying, sprint straight to feed it.
    if (
      hungry &&
      (player.carrying.length >= RULES.playerCarryLimit ||
        (player.carrying.length > 0 && hungry.hunger < RULES.hungryRescueThreshold + 8))
    ) {
      const dist = Math.hypot(hungry.x - player.x, hungry.z - player.z);
      return steerTo(player.x, player.z, hungry.x, hungry.z, dist > 7 && player.dashCooldown <= 0, dist <= RULES.tossFeedRadius);
    }

    // Prioritize high-point food (seaweed in the tide zone!) aggressively, dashing toward it.
    let bestFood: FoodItem | null = null;
    let bestVal = Number.NEGATIVE_INFINITY;
    for (const item of sim.foods) {
      const def = FOODS[item.kind];
      const dist = Math.hypot(item.x - player.x, item.z - player.z);
      const val = def.points * 1.8 - dist;
      if (val > bestVal) {
        bestVal = val;
        bestFood = item;
      }
    }

    if (bestFood) {
      const dist = Math.hypot(bestFood.x - player.x, bestFood.z - player.z);
      return steerTo(player.x, player.z, bestFood.x, bestFood.z, dist > 5.5 && player.dashCooldown <= 0, false);
    }

    if (player.carrying.length > 0 && hungry) {
      const dist = Math.hypot(hungry.x - player.x, hungry.z - player.z);
      return steerTo(player.x, player.z, hungry.x, hungry.z, false, dist <= RULES.tossFeedRadius);
    }
    return { x: 0, z: 0, dash: false, feed: false };
  },
} as const;
