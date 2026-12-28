import { TUNING } from "../content/tuning.ts";
import { EMPTY_INPUT, type FuryFluffSim, type MowerState, type RivalState, type SimInput } from "./types.ts";

function dist(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

function norm(x: number, z: number): [number, number] {
  const m = Math.hypot(x, z);
  return m > 1e-5 ? [x / m, z / m] : [0, 0];
}

function distToRivalLine(px: number, pz: number, r: RivalState): { perp: number; along: number } {
  const rx = px - r.x;
  const rz = pz - r.z;
  const along = rx * r.dirX + rz * r.dirZ;
  const perp = Math.abs(rx * -r.dirZ + rz * r.dirX);
  return { perp, along };
}

function nearestMower(sim: FuryFluffSim, fromX: number, fromZ: number): MowerState | null {
  let best: MowerState | null = null;
  let bestD = Infinity;
  for (const m of sim.mowers) {
    const d = dist(fromX, fromZ, m.x, m.z);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

/** Bot 1: Does nothing. Must lose nearly every seed so the meadow has real urgency. */
export function idleBot(_sim: FuryFluffSim): SimInput {
  return { ...EMPTY_INPUT };
}

/**
 * Bot 2: Careful gardener.
 * Steps out of telegraphed rival lanes early, keeps the Central Garden defended with timely Puff-Charges,
 * and calmly ferries seeds to scarred patches until the Final Wave is cleared.
 */
export function carefulBot(sim: FuryFluffSim): SimInput {
  const p = sim.player;
  const out: SimInput = { ...EMPTY_INPUT };

  // 1. Step perpendicular out of any telegraphed or active rival charge lane early.
  for (const r of sim.rivals) {
    if (r.state === "telegraph" || r.state === "charge") {
      const { perp, along } = distToRivalLine(p.x, p.z, r);
      if (along > -1.2 && along < 14.0 && perp < r.radius + TUNING.playerRadius + 1.8) {
        const side = (p.x - r.x) * -r.dirZ + (p.z - r.z) * r.dirX >= 0 ? 1 : -1;
        out.moveX = -r.dirZ * side;
        out.moveZ = r.dirX * side;
        if ((r.state === "charge" || r.stateTimer < 0.25) && p.dodgeCooldown <= 0) out.dodge = true;
        return out;
      }
    }
  }

  const closeMower = nearestMower(sim, p.x, p.z);
  const gardenMower = nearestMower(sim, 0, 0);
  const gardenMowerDist = gardenMower ? dist(0, 0, gardenMower.x, gardenMower.z) : Infinity;

  // 2. Defend against an immediate mower within personal space.
  const pulse = Math.floor(sim.time * 30) % 2 === 0;
  if (closeMower && p.chargeTimer <= 0) {
    const dm = dist(p.x, p.z, closeMower.x, closeMower.z);
    if (dm < closeMower.radius + TUNING.playerRadius + 2.1) {
      if (p.anger >= TUNING.chargeMinAnger && (p.seeds === 0 || sim.phase === "final_wave" || gardenMowerDist < 8.0)) {
        const [cx, cz] = norm(closeMower.x - p.x, closeMower.z - p.z);
        out.moveX = cx;
        out.moveZ = cz;
        out.charge = pulse;
        return out;
      }
      const [ax, az] = norm(p.x - closeMower.x, p.z - closeMower.z);
      out.moveX = ax;
      out.moveZ = az;
      if (p.dodgeCooldown <= 0 && dm < closeMower.radius + TUNING.playerRadius + 1.75) out.dodge = pulse;
      return out;
    }
  }

  // 3. Defend Central Garden or clear Final Wave mowers promptly.
  const urgentMower =
    sim.phase === "final_wave"
      ? gardenMower ?? closeMower
      : gardenMower && (gardenMowerDist < 9.2 || sim.gardenHp < 88)
        ? gardenMower
        : null;

  if (urgentMower) {
    const d = dist(p.x, p.z, urgentMower.x, urgentMower.z);
    const [tx, tz] = norm(urgentMower.x - p.x, urgentMower.z - p.z);
    if (p.chargeTimer <= 0 && p.anger >= TUNING.chargeMinAnger && (p.seeds === 0 || sim.phase === "final_wave" || gardenMowerDist < 7.8)) {
      out.moveX = tx;
      out.moveZ = tz;
      if (d < 7.8) out.charge = pulse;
      return out;
    }
    if (sim.phase === "final_wave" || gardenMowerDist < 6.5) {
      if (d > 4.4) {
        out.moveX = tx;
        out.moveZ = tz;
      } else {
        out.moveX = -tz;
        out.moveZ = tx;
        if (d < 3.2 && p.dodgeCooldown <= 0) out.dodge = pulse;
      }
      if (p.tauntCooldown <= 0 && p.anger < TUNING.chargeMinAnger) out.taunt = pulse;
      return out;
    }
  }

  // 4. Calmly plant carried seeds on nearest damaged patch.
  if (p.seeds > 0) {
    let bestPatch = null;
    let bestD = Infinity;
    for (const patch of sim.patches) {
      if (patch.state !== "damaged") continue;
      const d = dist(p.x, p.z, patch.x, patch.z);
      if (d < bestD) {
        bestD = d;
        bestPatch = patch;
      }
    }
    if (bestPatch) {
      const [dx, dz] = norm(bestPatch.x - p.x, bestPatch.z - p.z);
      out.moveX = dx;
      out.moveZ = dz;
      if (p.anger > 74) out.calm = true;
      return out;
    }
  }

  // 5. Gather nearest safe seed pod.
  let bestSeed = null;
  let bestScore = Infinity;
  for (const s of sim.seeds) {
    if (s.graceTimer > 0) continue;
    const d = dist(p.x, p.z, s.x, s.z);
    const threatPenalty = closeMower && dist(s.x, s.z, closeMower.x, closeMower.z) < 3.4 ? 10 : 0;
    if (d + threatPenalty < bestScore) {
      bestScore = d + threatPenalty;
      bestSeed = s;
    }
  }
  if (bestSeed) {
    const [dx, dz] = norm(bestSeed.x - p.x, bestSeed.z - p.z);
    out.moveX = dx;
    out.moveZ = dz;
    if (dist(p.x, p.z, bestSeed.x, bestSeed.z) < 2.5 || p.anger > 75) out.calm = true;
    return out;
  }

  const [gx, gz] = norm(-p.x, -p.z);
  out.moveX = gx;
  out.moveZ = gz;
  return out;
}

/**
 * Bot 3: Greedy combo-chaser.
 * Aggressively hunts high-value Rival Friendly-Fire Crashes (+340..400), smashes bonus crates,
 * and plays close to mowers with late dodges — higher winning score ceiling, real hit/loss risk.
 */
export function greedyBot(sim: FuryFluffSim): SimInput {
  const p = sim.player;
  const out: SimInput = { ...EMPTY_INPUT };

  // Late dodge against charging rivals — sometimes takes a bonk when overcommitting!
  for (const r of sim.rivals) {
    if (r.state === "charge") {
      const { perp, along } = distToRivalLine(p.x, p.z, r);
      const d = dist(p.x, p.z, r.x, r.z);
      if (along > -0.4 && along < 5.5 && perp < r.radius + TUNING.playerRadius + 0.65) {
        const side = (p.x - r.x) * -r.dirZ + (p.z - r.z) * r.dirX >= 0 ? 1 : -1;
        out.moveX = -r.dirZ * side;
        out.moveZ = r.dirX * side;
        if (d < 2.9) out.dodge = true;
        return out;
      }
    }
  }

  // Bait prowling rivals straight through mowers for massive Friendly-Fire Crash points!
  const mower = nearestMower(sim, 0, 0);
  if (mower && sim.gardenHp > 30) {
    const prowlRival = sim.rivals.find((r) => r.state === "prowl");
    if (prowlRival) {
      const [rx, rz] = norm(mower.x - prowlRival.x, mower.z - prowlRival.z);
      const baitX = mower.x + rx * 2.1;
      const baitZ = mower.z + rz * 2.1;
      const dBait = dist(p.x, p.z, baitX, baitZ);
      if (dBait < 8.0 && Math.hypot(baitX, baitZ) < TUNING.arenaRadius - 1.5) {
        const [bx, bz] = norm(baitX - p.x, baitZ - p.z);
        out.moveX = bx;
        out.moveZ = bz;
        if (dBait < 1.8 && p.tauntCooldown <= 0) out.taunt = true;
        return out;
      }
    }
  }

  // Smash intact bonus crates when angry!
  const intactCrate = sim.obstacles.find((o) => !o.broken);
  if (intactCrate && p.anger >= TUNING.chargeMinAnger && sim.gardenHp > 38 && sim.phase === "restore") {
    const d = dist(p.x, p.z, intactCrate.x, intactCrate.z);
    if (d < 8.0) {
      const [cx, cz] = norm(intactCrate.x - p.x, intactCrate.z - p.z);
      out.moveX = cx;
      out.moveZ = cz;
      if (d < 6.0) out.charge = true;
      return out;
    }
  }

  // Close-range daredevil charge / near-dodge combos
  const nearM = nearestMower(sim, p.x, p.z);
  if (nearM && p.chargeTimer <= 0) {
    const dm = dist(p.x, p.z, nearM.x, nearM.z);
    if (p.anger >= TUNING.chargeMinAnger && dm < 7.2) {
      const [cx, cz] = norm(nearM.x - p.x, nearM.z - p.z);
      out.moveX = cx;
      out.moveZ = cz;
      out.charge = true;
      return out;
    }
    if (dm < nearM.radius + TUNING.playerRadius + 0.9) {
      const [ax, az] = norm(p.x - nearM.x, p.z - nearM.z);
      out.moveX = ax;
      out.moveZ = az;
      if (p.dodgeCooldown <= 0 && dm < nearM.radius + TUNING.playerRadius + 0.6) out.dodge = true;
      return out;
    }
  }

  if (sim.phase === "final_wave" && nearM) {
    const [tx, tz] = norm(nearM.x - p.x, nearM.z - p.z);
    out.moveX = tx;
    out.moveZ = tz;
    if (p.tauntCooldown <= 0) out.taunt = true;
    return out;
  }

  if (p.seeds > 0) {
    let bestPatch = null;
    let bestD = Infinity;
    for (const patch of sim.patches) {
      if (patch.state !== "damaged") continue;
      const d = dist(p.x, p.z, patch.x, patch.z);
      if (d < bestD) {
        bestD = d;
        bestPatch = patch;
      }
    }
    if (bestPatch) {
      const [dx, dz] = norm(bestPatch.x - p.x, bestPatch.z - p.z);
      out.moveX = dx;
      out.moveZ = dz;
      return out;
    }
  }

  let bestSeed = null;
  let bestD = Infinity;
  for (const s of sim.seeds) {
    if (s.graceTimer > 0) continue;
    const d = dist(p.x, p.z, s.x, s.z);
    if (d < bestD) {
      bestD = d;
      bestSeed = s;
    }
  }
  if (bestSeed) {
    const [dx, dz] = norm(bestSeed.x - p.x, bestSeed.z - p.z);
    out.moveX = dx;
    out.moveZ = dz;
    return out;
  }

  return carefulBot(sim);
}

export const bots = {
  idle: idleBot,
  careful: carefulBot,
  greedy: greedyBot,
} as const;
