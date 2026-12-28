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
  const side = relAngle >= 0 ? 1 : -1;
  const perpX = Math.cos(rival.aimYaw) * side + Math.sin(rival.aimYaw) * 0.25;
  const perpZ = -Math.sin(rival.aimYaw) * side + Math.cos(rival.aimYaw) * 0.25;
  const len = Math.hypot(perpX, perpZ) || 1;
  return worldToRelative(sim, perpX / len, perpZ / len, rival.aimTimer <= def.lockSeconds + 0.08, false, false);
}

function worldToRelative(sim: BeachSim, wishX: number, wishZ: number, dash = false, feed = false, brush = false): SimInput {
  const yaw = sim.player.yaw;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const forward = wishX * fx + wishZ * fz;
  const strafe = wishX * rx + wishZ * rz;
  return { x: strafe, z: -forward, dash, feed, brush };
}

function steerTo(sim: BeachSim, tx: number, tz: number, dash = false, feed = false, brush = false): SimInput {
  const dx = tx - sim.player.x;
  const dz = tz - sim.player.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.1) return { x: 0, z: 0, dash, feed, brush };
  sim.player.yaw = Math.atan2(dx, dz);
  return worldToRelative(sim, dx / d, dz / d, dash, feed, brush);
}

function underfedCow(sim: BeachSim): CowState | null {
  let best: CowState | null = null;
  for (const cow of sim.cows) {
    if (cow.state === "departed" || cow.isCalf) continue;
    if (!best) {
      best = cow;
      continue;
    }
    if (cow.playerFeeds !== best.playerFeeds) {
      if (cow.playerFeeds < best.playerFeeds) best = cow;
      continue;
    }
    if (cow.hunger < best.hunger) best = cow;
  }
  return best;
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
  idle(_sim: BeachSim): SimInput {
    return { x: 0, z: 0, dash: false, feed: false, brush: false };
  },

  careful(sim: BeachSim): SimInput {
    const { player } = sim;

    if (sim.chapter === "gate_open" || sim.gateOpen) {
      for (const rival of sim.rivals) {
        if (isThreatenedByRival(sim, rival)) return evadeRival(sim, rival);
      }
      return steerTo(sim, RULES.gateX, RULES.gateZ, Math.hypot(player.x - RULES.gateX, player.z - RULES.gateZ) > 8 && player.dashCooldown <= 0, false, false);
    }

    for (const rival of sim.rivals) {
      if (isThreatenedByRival(sim, rival)) return evadeRival(sim, rival);
    }

    const targetCow = underfedCow(sim) ?? hungriestCow(sim);
    if (player.carrying.length > 0 && targetCow) {
      const dist = Math.hypot(targetCow.x - player.x, targetCow.z - player.z);
      return steerTo(sim, targetCow.x, targetCow.z, false, dist <= RULES.tossFeedRadius, false);
    }

    let bestFood: FoodItem | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const item of sim.foods) {
      const def = FOODS[item.kind];
      if (def.washRisk) continue;
      const dist = Math.hypot(item.x - player.x, item.z - player.z);
      const minRivalDist = Math.min(...sim.rivals.map((r) => Math.hypot(r.x - item.x, r.z - item.z)));
      const score = -dist + Math.min(minRivalDist, 9) * 0.9;
      if (score > bestScore) {
        bestScore = score;
        bestFood = item;
      }
    }

    if (bestFood) return steerTo(sim, bestFood.x, bestFood.z, false, false, false);
    if (targetCow) {
      const dist = Math.hypot(targetCow.x - player.x, targetCow.z - player.z);
      return steerTo(sim, targetCow.x, targetCow.z - 1.5, false, false, dist <= RULES.brushRadius && player.brushCooldown <= 0);
    }
    return { x: 0, z: 0, dash: false, feed: false, brush: false };
  },

  /** Risk-taker: chases high-value seaweed AND brushes cows aggressively for friendship/gloss/calf bonuses! */
  greedy(sim: BeachSim): SimInput {
    const { player } = sim;
    const targetCow = underfedCow(sim) ?? hungriestCow(sim);

    if (sim.chapter === "gate_open" || sim.gateOpen) {
      return steerTo(sim, RULES.gateX, RULES.gateZ, true, false, false);
    }

    if (player.hearts <= 1) {
      for (const rival of sim.rivals) {
        if (isThreatenedByRival(sim, rival) && rival.aimLocked) return evadeRival(sim, rival);
      }
    }

    if (
      targetCow &&
      (player.carrying.length >= RULES.playerCarryLimit ||
        (player.carrying.length > 0 && (targetCow.hunger < RULES.hungryRescueThreshold + 8 || targetCow.playerFeeds < RULES.minFeedsPerCow)))
    ) {
      const dist = Math.hypot(targetCow.x - player.x, targetCow.z - player.z);
      const doBrush = dist <= RULES.brushRadius && player.brushCooldown <= 0 && targetCow.friendship < 80;
      return steerTo(sim, targetCow.x, targetCow.z, dist > 7 && player.dashCooldown <= 0, dist <= RULES.tossFeedRadius, doBrush);
    }

    // Opportunistically brush any nearby cow for higher gloss, friendship, and calf breeding bonus!
    for (const cow of sim.cows) {
      if (cow.state === "departed" || cow.friendship >= 85) continue;
      if (Math.hypot(cow.x - player.x, cow.z - player.z) <= RULES.brushRadius && player.brushCooldown <= 0) {
        return steerTo(sim, cow.x, cow.z, false, false, true);
      }
    }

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
      return steerTo(sim, bestFood.x, bestFood.z, dist > 5.5 && player.dashCooldown <= 0, false, false);
    }

    if (player.carrying.length > 0 && targetCow) {
      const dist = Math.hypot(targetCow.x - player.x, targetCow.z - player.z);
      return steerTo(sim, targetCow.x, targetCow.z, false, dist <= RULES.tossFeedRadius, false);
    }
    return { x: 0, z: 0, dash: false, feed: false, brush: false };
  },
} as const;
