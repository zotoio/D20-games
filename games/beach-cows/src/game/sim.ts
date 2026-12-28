import { clamp, clamp01, SeededRng } from "@demos/core";
import { COWS, type CowKind } from "../content/cows.ts";
import { FOODS, type FoodKind } from "../content/foods.ts";
import { RIVALS, type RivalKind } from "../content/rivals.ts";
import { RULES } from "../content/rules.ts";
import { buildBeach, pickLandFoodKind, pickTideFoodKind, pickZonePoint, type BeachLayout } from "../world/beach.ts";
import type { LoseReason, SimEvent } from "./events.ts";

export interface SimInput {
  /** Desired movement direction along X (-1..1). */
  x: number;
  /** Desired movement direction along Z (-1..1). */
  z: number;
  /** Trigger dodge-dash burst. */
  dash?: boolean;
  /** Trigger toss-feed to a nearby cow. */
  feed?: boolean;
}

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hearts: number;
  carrying: FoodKind[];
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;
  invulnTimer: number;
  knockVx: number;
  knockVz: number;
  hopPhase: number;
}

export interface FoodItem {
  id: number;
  kind: FoodKind;
  x: number;
  z: number;
  age: number;
  targetedByGullId: number | null;
}

export interface CowState {
  kind: CowKind;
  x: number;
  z: number;
  yaw: number;
  hunger: number;
  state: "graze" | "chasing" | "departed";
  grazeTargetX: number;
  grazeTargetZ: number;
  grazeWait: number;
  chasingGullId: number | null;
  happyTimer: number;
  bobPhase: number;
}

export interface SeagullState {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: "patrol" | "swoop" | "grab" | "flee";
  targetFoodId: number | null;
  grabTimer: number;
  cooldown: number;
  patrolAngle: number;
  patrolRadius: number;
  carriedFood: FoodKind | null;
  wingPhase: number;
}

export interface RivalState {
  kind: RivalKind;
  x: number;
  z: number;
  yaw: number;
  state: "forage" | "deliver" | "aim";
  carrying: FoodKind | null;
  targetFoodId: number | null;
  reloadTimer: number;
  aimTimer: number;
  aimYaw: number;
  aimLocked: boolean;
  blastFlashTimer: number;
  blastYaw: number;
  bobPhase: number;
}

export interface BeachSim {
  readonly layout: BeachLayout;
  readonly seed: number;
  readonly player: PlayerState;
  readonly cows: CowState[];
  readonly foods: FoodItem[];
  readonly seagulls: SeagullState[];
  readonly rivals: RivalState[];
  readonly events: SimEvent[];
  over: "" | "win" | "lose";
  loseReason: LoseReason;
  score: number;
  rivalScore: number;
  hits: number;
  elapsed: number;
  timeLeft: number;
  playerFeeds: number;
  rivalFeeds: number;
  gullSteals: number;
  cowChases: number;
  tideWashes: number;
  tidePhase: number;
  tideLevel: number;
  tideZ: number;
  tideRising: boolean;
  danger: number;
  step(dt: number, input: SimInput): void;
  drainEvents(): SimEvent[];
}

function wrapAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function moveTowardAngle(current: number, target: number, maxDelta: number): number {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return wrapAngle(current + Math.sign(diff) * maxDelta);
}

/** Creates one deterministic, pure simulation of Beach Cows for a given seed. */
export function createSim(seed: number): BeachSim {
  const layout = buildBeach(seed);
  const rng = new SeededRng(seed).fork("sim");
  let nextFoodId = 1;

  const foods: FoodItem[] = layout.initialFood.map((f) => ({
    id: nextFoodId++,
    kind: f.kind,
    x: f.x,
    z: f.z,
    age: 0,
    targetedByGullId: null,
  }));

  const cows: CowState[] = layout.cows.map((c) => {
    const def = COWS[c.kind];
    return {
      kind: c.kind,
      x: c.x,
      z: c.z,
      yaw: rng.range(-Math.PI, Math.PI),
      hunger: def.startHunger,
      state: "graze",
      grazeTargetX: c.x,
      grazeTargetZ: c.z,
      grazeWait: rng.range(0.8, 2.5),
      chasingGullId: null,
      happyTimer: 0,
      bobPhase: rng.range(0, Math.PI * 2),
    };
  });

  const seagulls: SeagullState[] = Array.from({ length: RULES.seagullCount }, (_, idx) => {
    const angle = (idx / RULES.seagullCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const radius = rng.range(7.5, 13.5);
    return {
      id: idx + 1,
      x: Math.cos(angle) * radius,
      y: 4.2,
      z: Math.sin(angle) * 6 - 1.5,
      yaw: angle + Math.PI * 0.5,
      state: "patrol",
      targetFoodId: null,
      grabTimer: 0,
      cooldown: 1.6 + idx * 1.4,
      patrolAngle: angle,
      patrolRadius: radius,
      carriedFood: null,
      wingPhase: idx * 2.1,
    };
  });

  const rivals: RivalState[] = layout.rivals.map((r, idx) => ({
    kind: r.kind,
    x: r.x,
    z: r.z,
    yaw: r.x < 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
    state: "forage",
    carrying: null,
    targetFoodId: null,
    reloadTimer: RULES.firstShotgunGraceSeconds + idx * 1.2,
    aimTimer: 0,
    aimYaw: 0,
    aimLocked: false,
    blastFlashTimer: 0,
    blastYaw: 0,
    bobPhase: idx * 1.7,
  }));

  const player: PlayerState = {
    x: 0,
    z: -1.2,
    vx: 0,
    vz: 0,
    yaw: 0,
    hearts: RULES.playerMaxHearts,
    carrying: [],
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 0,
    dashDirZ: 1,
    invulnTimer: 0,
    knockVx: 0,
    knockVz: 0,
    hopPhase: 0,
  };

  let landSpawnTimer = RULES.dryFoodSpawnSeconds * 0.7;
  let lastTideRising = Math.sin(layout.tidePhaseOffset) > 0;

  const sim: BeachSim = {
    layout,
    seed,
    player,
    cows,
    foods,
    seagulls,
    rivals,
    events: [],
    over: "",
    loseReason: "",
    score: 0,
    rivalScore: 0,
    hits: 0,
    elapsed: 0,
    timeLeft: RULES.roundSeconds,
    playerFeeds: 0,
    rivalFeeds: 0,
    gullSteals: 0,
    cowChases: 0,
    tideWashes: 0,
    tidePhase: layout.tidePhaseOffset,
    tideLevel: 0.5 - 0.5 * Math.cos(layout.tidePhaseOffset),
    tideZ: RULES.tideLowZ + (RULES.tideHighZ - RULES.tideLowZ) * (0.5 - 0.5 * Math.cos(layout.tidePhaseOffset)),
    tideRising: lastTideRising,
    danger: 0,

    drainEvents(): SimEvent[] {
      if (sim.events.length === 0) return [];
      const copy = sim.events.slice();
      sim.events.length = 0;
      return copy;
    },

    step(dt: number, input: SimInput): void {
      if (sim.over) return;
      const stepDt = Math.min(Math.max(dt, 0), 0.1);
      sim.elapsed += stepDt;
      sim.timeLeft = Math.max(0, RULES.roundSeconds - sim.elapsed);

      // 1. Update cyclic tide and wash away uncollected shoreline food.
      sim.tidePhase += (stepDt * Math.PI * 2) / RULES.tideCycleSeconds;
      sim.tideLevel = 0.5 - 0.5 * Math.cos(sim.tidePhase);
      sim.tideZ = RULES.tideLowZ + (RULES.tideHighZ - RULES.tideLowZ) * sim.tideLevel;
      sim.tideRising = Math.sin(sim.tidePhase) > 0;

      // Receding tide washes fresh seaweed onto the wet zone once per cycle when passing peak.
      if (lastTideRising && !sim.tideRising) {
        spawnTideBatch();
      }
      lastTideRising = sim.tideRising;

      for (let i = sim.foods.length - 1; i >= 0; i--) {
        const item = sim.foods[i]!;
        item.age += stepDt;
        const def = FOODS[item.kind];
        if (def.washRisk && item.z >= sim.tideZ - RULES.tideWashMargin) {
          releaseGullTarget(item.id);
          sim.foods.splice(i, 1);
          sim.tideWashes++;
          sim.events.push({ type: "tideWash", food: item.kind, x: item.x, z: item.z });
        }
      }

      // Periodic normal food (hay & grass) spawns on dry sand / dunes.
      landSpawnTimer -= stepDt;
      if (landSpawnTimer <= 0) {
        landSpawnTimer = RULES.dryFoodSpawnSeconds;
        if (sim.foods.length < RULES.maxFoodOnBeach) {
          const kind = pickLandFoodKind(rng);
          const pt = pickZonePoint(rng, FOODS[kind].zone);
          sim.foods.push({ id: nextFoodId++, kind, x: pt.x, z: pt.z, age: 0, targetedByGullId: null });
        }
      }

      // 2. Update player movement, dodge-dash, pickup, and feeding.
      updatePlayer(stepDt, input);

      // 3. Update seagulls (patrol -> swoop -> grab -> flee).
      updateSeagulls(stepDt);

      // 4. Update three cows (hunger drain, defensive gull chases, wandering off).
      updateCows(stepDt);

      // 5. Update competing farmers with telegraphed non-graphic shotguns.
      updateRivals(stepDt);

      // 6. Compute danger intensity (0..1) for adaptive music and UI cues.
      const aimingCount = sim.rivals.filter((r) => r.state === "aim").length;
      const swoopingCount = sim.seagulls.filter((g) => g.state === "swoop" || g.state === "grab").length;
      const activeCows = sim.cows.filter((c) => c.state !== "departed");
      const lowestHunger = activeCows.length > 0 ? Math.min(...activeCows.map((c) => c.hunger)) : 0;
      const hungerStress = clamp01((52 - lowestHunger) / 42);
      const tideStress = sim.tideRising && sim.tideLevel > 0.55 ? (sim.tideLevel - 0.55) * 0.9 : 0;
      sim.danger = clamp01(aimingCount * 0.48 + swoopingCount * 0.16 + hungerStress * 0.55 + tideStress * 0.35);

      // 7. Check immediate loss or round timer completion.
      const departedCount = sim.cows.filter((c) => c.state === "departed").length;
      if (player.hearts <= 0) {
        endRound("lose", "shotgun-knockout");
      } else if (departedCount >= RULES.maxCowsLostBeforeLose) {
        endRound("lose", "cows-wandered");
      } else if (sim.timeLeft <= 0) {
        if (sim.playerFeeds >= RULES.minFeedsToWin && departedCount < RULES.maxCowsLostBeforeLose) {
          const keptBonus = activeCows.length * RULES.cowKeptEndBonus;
          const heartBonus = player.hearts * RULES.heartEndBonus;
          sim.score += keptBonus + heartBonus;
          endRound("win", "");
        } else {
          endRound("lose", "outfed-by-rivals");
        }
      }
    },
  };

  function endRound(result: "win" | "lose", reason: LoseReason): void {
    if (sim.over) return;
    sim.over = result;
    sim.loseReason = reason;
    sim.events.push({ type: "roundEnd", result, score: sim.score, reason });
  }

  function releaseGullTarget(foodId: number): void {
    for (const gull of sim.seagulls) {
      if (gull.targetFoodId === foodId) {
        gull.targetFoodId = null;
        if (gull.state === "swoop" || gull.state === "grab") {
          gull.state = "patrol";
          gull.cooldown = 1.2;
        }
      }
    }
    for (const rival of sim.rivals) {
      if (rival.targetFoodId === foodId) rival.targetFoodId = null;
    }
  }

  function spawnTideBatch(): void {
    for (let i = 0; i < RULES.seaweedBatchCount; i++) {
      if (sim.foods.length >= RULES.maxFoodOnBeach) break;
      const kind = pickTideFoodKind(rng);
      const pt = pickZonePoint(rng, FOODS[kind].zone);
      // Place fresh seaweed safely inland of the current water edge so players have time to grab it.
      const z = clamp(pt.z, RULES.dryMaxZ + 1.0, Math.min(RULES.shoreMaxZ - 1.5, sim.tideZ - 1.0));
      sim.foods.push({ id: nextFoodId++, kind, x: pt.x, z, age: 0, targetedByGullId: null });
    }
  }

  function updatePlayer(dt: number, input: SimInput): void {
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);

    const len = Math.hypot(input.x, input.z);
    const ix = len > 1e-4 ? input.x / Math.max(1, len) : 0;
    const iz = len > 1e-4 ? input.z / Math.max(1, len) : 0;

    if (input.dash && player.dashCooldown <= 0 && player.dashTimer <= 0) {
      player.dashTimer = RULES.dashSeconds;
      player.dashCooldown = RULES.dashCooldownSeconds;
      if (len > 1e-4) {
        player.dashDirX = ix;
        player.dashDirZ = iz;
      } else {
        player.dashDirX = Math.sin(player.yaw);
        player.dashDirZ = Math.cos(player.yaw);
      }
      sim.events.push({ type: "dash", x: player.x, z: player.z });
    }

    if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - dt);
      player.vx = player.dashDirX * RULES.dashSpeed;
      player.vz = player.dashDirZ * RULES.dashSpeed;
    } else {
      player.vx = ix * RULES.playerSpeed;
      player.vz = iz * RULES.playerSpeed;
    }

    // Apply decaying shotgun knockback velocity.
    const decay = Math.exp(-RULES.knockbackDecay * dt);
    player.knockVx *= decay;
    player.knockVz *= decay;

    player.x += (player.vx + player.knockVx) * dt;
    player.z += (player.vz + player.knockVz) * dt;

    // Keep player inside playable beach bounds (cannot walk deep into the sea).
    const maxZ = Math.min(RULES.shoreMaxZ, sim.tideZ + 0.5);
    player.x = clamp(player.x, -RULES.beachHalfX + RULES.playerRadius, RULES.beachHalfX - RULES.playerRadius);
    player.z = clamp(player.z, RULES.duneMinZ + RULES.playerRadius, maxZ - RULES.playerRadius);

    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 0.25) {
      player.yaw = Math.atan2(player.vx, player.vz);
      player.hopPhase += dt * (player.dashTimer > 0 ? 18 : 11);
    }

    // Auto-pickup food items within reach up to carry limit.
    if (player.carrying.length < RULES.playerCarryLimit) {
      for (let i = sim.foods.length - 1; i >= 0; i--) {
        if (player.carrying.length >= RULES.playerCarryLimit) break;
        const item = sim.foods[i]!;
        if (Math.hypot(item.x - player.x, item.z - player.z) <= RULES.pickupRadius) {
          releaseGullTarget(item.id);
          sim.foods.splice(i, 1);
          player.carrying.push(item.kind);
          sim.events.push({ type: "pickup", food: item.kind, x: item.x, z: item.z });
        }
      }
    }

    // Feed cows automatically on close approach, or toss-feed when pressing E.
    if (player.carrying.length > 0) {
      const reach = input.feed ? RULES.tossFeedRadius : RULES.autoFeedRadius;
      let targetCow: CowState | null = null;
      let bestScore = Number.POSITIVE_INFINITY;
      for (const cow of sim.cows) {
        if (cow.state === "departed") continue;
        const d = Math.hypot(cow.x - player.x, cow.z - player.z);
        if (d <= reach) {
          // Prefer hungrier cow when multiple are within reach.
          const priority = cow.hunger + d * 4;
          if (priority < bestScore) {
            bestScore = priority;
            targetCow = cow;
          }
        }
      }
      if (targetCow) {
        const foodKind = player.carrying.shift()!;
        const food = FOODS[foodKind];
        const rescue = targetCow.hunger < RULES.hungryRescueThreshold;
        targetCow.hunger = Math.min(100, targetCow.hunger + food.nutrition);
        targetCow.happyTimer = 1.1;
        const points = food.points + (rescue ? RULES.hungryRescueBonus : 0);
        sim.score += points;
        sim.playerFeeds++;
        sim.events.push({
          type: "feed",
          cow: targetCow.kind,
          food: foodKind,
          points,
          rescue,
          x: targetCow.x,
          z: targetCow.z,
        });
      }
    }
  }

  function updateSeagulls(dt: number): void {
    for (const gull of sim.seagulls) {
      gull.wingPhase += dt * (gull.state === "flee" ? 18 : 11);

      if (gull.state === "flee") {
        const dx = gull.x;
        const dz = gull.z - 22;
        const d = Math.hypot(dx, dz) || 1;
        gull.x += (dx / d) * RULES.seagullFleeSpeed * dt;
        gull.z += (dz / d) * RULES.seagullFleeSpeed * dt;
        gull.y = Math.min(6.2, gull.y + dt * 4.5);
        gull.yaw = Math.atan2(dx, dz);
        if (gull.z > RULES.waterOuterZ - 2 || Math.abs(gull.x) > RULES.beachHalfX + 6) {
          gull.state = "patrol";
          gull.carriedFood = null;
          gull.cooldown = RULES.seagullCooldownSeconds + rng.range(0, 1.5);
          gull.patrolAngle = rng.range(0, Math.PI * 2);
          gull.x = Math.cos(gull.patrolAngle) * gull.patrolRadius;
          gull.z = Math.sin(gull.patrolAngle) * 6 - 1;
          gull.y = 4.4;
        }
        continue;
      }

      if (gull.state === "patrol") {
        gull.cooldown = Math.max(0, gull.cooldown - dt);
        gull.patrolAngle += dt * 0.55;
        const tx = Math.cos(gull.patrolAngle) * gull.patrolRadius;
        const tz = Math.sin(gull.patrolAngle) * 6.5 - 1.2;
        const dx = tx - gull.x;
        const dz = tz - gull.z;
        const d = Math.hypot(dx, dz) || 1;
        gull.x += (dx / d) * Math.min(d, RULES.seagullCruiseSpeed * dt);
        gull.z += (dz / d) * Math.min(d, RULES.seagullCruiseSpeed * dt);
        gull.y += (4.3 - gull.y) * Math.min(1, dt * 3);
        if (d > 0.2) gull.yaw = Math.atan2(dx, dz);

        if (gull.cooldown <= 0 && sim.foods.length > 0) {
          // Pick an untargeted food item on the beach.
          const open = sim.foods.filter((f) => f.targetedByGullId === null);
          if (open.length > 0) {
            const pick = rng.pick(open);
            pick.targetedByGullId = gull.id;
            gull.targetFoodId = pick.id;
            gull.state = "swoop";
          }
        }
        continue;
      }

      // Swoop or grab state.
      const food = sim.foods.find((f) => f.id === gull.targetFoodId);
      if (!food) {
        gull.targetFoodId = null;
        gull.state = "patrol";
        gull.cooldown = 1.4;
        continue;
      }

      const dx = food.x - gull.x;
      const dz = food.z - gull.z;
      const d = Math.hypot(dx, dz);

      if (gull.state === "swoop") {
        if (d > 0.35) {
          const step = Math.min(d, RULES.seagullSwoopSpeed * dt);
          gull.x += (dx / d) * step;
          gull.z += (dz / d) * step;
          gull.yaw = Math.atan2(dx, dz);
        }
        const targetY = clamp(0.65 + d * 0.28, 0.65, 4.2);
        gull.y += (targetY - gull.y) * Math.min(1, dt * 5);
        if (d <= 0.45 && gull.y <= 1.2) {
          gull.state = "grab";
          gull.grabTimer = RULES.seagullGrabSeconds;
        }
      } else if (gull.state === "grab") {
        gull.x = food.x;
        gull.z = food.z;
        gull.y = 0.6 + Math.abs(Math.sin(gull.wingPhase)) * 0.22;
        gull.grabTimer -= dt;
        if (gull.grabTimer <= 0) {
          const idx = sim.foods.findIndex((f) => f.id === food.id);
          if (idx >= 0) {
            sim.foods.splice(idx, 1);
            sim.gullSteals++;
            gull.carriedFood = food.kind;
            sim.events.push({ type: "gullSteal", food: food.kind, x: food.x, z: food.z });
          }
          gull.targetFoodId = null;
          gull.state = "flee";
        }
      }
    }
  }

  function updateCows(dt: number): void {
    for (const cow of sim.cows) {
      const def = COWS[cow.kind];
      if (cow.happyTimer > 0) cow.happyTimer = Math.max(0, cow.happyTimer - dt);

      if (cow.state === "departed") {
        // Walk calmly away off the north dune edge once too hungry.
        cow.z -= 3.2 * dt;
        cow.yaw = Math.PI;
        cow.bobPhase += dt * 7;
        continue;
      }

      cow.hunger = Math.max(0, cow.hunger - def.drainPerSecond * dt);
      if (cow.hunger <= 0) {
        cow.state = "departed";
        cow.chasingGullId = null;
        sim.events.push({ type: "cowLost", cow: cow.kind, x: cow.x, z: cow.z });
        continue;
      }

      // Defensive behavior: spot any gull swooping or grabbing nearby and chase it away!
      let targetGull: SeagullState | null = null;
      if (cow.chasingGullId !== null) {
        const current = sim.seagulls.find((g) => g.id === cow.chasingGullId);
        if (current && (current.state === "swoop" || current.state === "grab")) {
          targetGull = current;
        } else {
          cow.chasingGullId = null;
        }
      }
      if (!targetGull) {
        let bestDist: number = def.gullDetectRadius;
        for (const gull of sim.seagulls) {
          if (gull.state !== "swoop" && gull.state !== "grab") continue;
          const d = Math.hypot(gull.x - cow.x, gull.z - cow.z);
          if (d < bestDist) {
            bestDist = d;
            targetGull = gull;
          }
        }
        if (targetGull) cow.chasingGullId = targetGull.id;
      }

      if (targetGull) {
        cow.state = "chasing";
        const dx = targetGull.x - cow.x;
        const dz = targetGull.z - cow.z;
        const d = Math.hypot(dx, dz) || 1;
        cow.x += (dx / d) * def.chaseSpeed * dt;
        cow.z += (dz / d) * def.chaseSpeed * dt;
        cow.x = clamp(cow.x, -RULES.beachHalfX + 1.4, RULES.beachHalfX - 1.4);
        cow.z = clamp(cow.z, RULES.duneMinZ + 1.5, Math.min(RULES.shoreMaxZ - 1.5, sim.tideZ - 0.8));
        cow.yaw = Math.atan2(dx, dz);
        cow.bobPhase += dt * 15;

        if (d <= RULES.cowScareRadius) {
          // Cow scared the seagull off!
          if (targetGull.targetFoodId !== null) {
            const food = sim.foods.find((f) => f.id === targetGull.targetFoodId);
            if (food) food.targetedByGullId = null;
          }
          targetGull.targetFoodId = null;
          targetGull.state = "flee";
          cow.chasingGullId = null;
          cow.state = "graze";
          cow.happyTimer = 0.8;
          sim.cowChases++;
          sim.score += RULES.cowChaseBonus;
          sim.events.push({ type: "cowChase", cow: cow.kind, x: cow.x, z: cow.z });
        }
        continue;
      }

      // Calm grazing wander near home spot.
      cow.state = "graze";
      cow.grazeWait -= dt;
      const dx = cow.grazeTargetX - cow.x;
      const dz = cow.grazeTargetZ - cow.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        const step = Math.min(d, def.grazeSpeed * dt);
        cow.x += (dx / d) * step;
        cow.z += (dz / d) * step;
        cow.yaw = moveTowardAngle(cow.yaw, Math.atan2(dx, dz), dt * 4.5);
        cow.bobPhase += dt * 6;
      } else if (cow.grazeWait <= 0) {
        cow.grazeTargetX = clamp(def.homeX + rng.range(-4.5, 4.5), -RULES.beachHalfX + 2.5, RULES.beachHalfX - 2.5);
        cow.grazeTargetZ = clamp(def.homeZ + rng.range(-3.0, 3.2), RULES.duneMaxZ + 0.8, RULES.dryMaxZ - 0.8);
        cow.grazeWait = rng.range(1.6, 3.8);
      }
    }
  }

  function updateRivals(dt: number): void {
    for (const rival of sim.rivals) {
      const def = RIVALS[rival.kind];
      if (rival.reloadTimer > 0) rival.reloadTimer = Math.max(0, rival.reloadTimer - dt);
      if (rival.blastFlashTimer > 0) rival.blastFlashTimer = Math.max(0, rival.blastFlashTimer - dt);

      const distToPlayer = Math.hypot(player.x - rival.x, player.z - rival.z);

      if (rival.state === "aim") {
        rival.aimTimer -= dt;
        const playerAngle = Math.atan2(player.x - rival.x, player.z - rival.z);
        if (rival.aimTimer > def.lockSeconds) {
          rival.aimLocked = false;
          // Track player smoothly during early warning, slow enough to read and evade.
          rival.aimYaw = moveTowardAngle(rival.aimYaw, playerAngle, dt * 0.95);
        } else {
          rival.aimLocked = true;
        }
        rival.yaw = rival.aimYaw;

        if (rival.aimTimer <= 0) {
          // Fire stylized non-graphic knockback blast puff!
          rival.blastFlashTimer = 0.28;
          rival.blastYaw = rival.aimYaw;
          rival.reloadTimer = def.reloadSeconds;
          rival.state = rival.carrying ? "deliver" : "forage";
          rival.aimLocked = false;
          sim.events.push({ type: "shotgunBlast", rival: rival.kind, x: rival.x, z: rival.z, yaw: rival.aimYaw });

          // Check whether player is caught inside the blast cone.
          const pdx = player.x - rival.x;
          const pdz = player.z - rival.z;
          const pDist = Math.hypot(pdx, pdz);
          const angleDiff = Math.abs(wrapAngle(Math.atan2(pdx, pdz) - rival.aimYaw));
          if (pDist <= def.blastRange && angleDiff <= def.coneHalfAngle && player.dashTimer <= 0 && player.invulnTimer <= 0) {
            sim.hits++;
            player.hearts = Math.max(0, player.hearts - 1);
            player.invulnTimer = RULES.playerInvulnSeconds;
            const nx = pDist > 0.01 ? pdx / pDist : Math.sin(rival.aimYaw);
            const nz = pDist > 0.01 ? pdz / pDist : Math.cos(rival.aimYaw);
            player.knockVx = nx * RULES.knockbackSpeed;
            player.knockVz = nz * RULES.knockbackSpeed;

            // Playfully pop 1 carried food item onto the sand if the player was carrying any.
            if (player.carrying.length > 0 && sim.foods.length < RULES.maxFoodOnBeach + 2) {
              const dropped = player.carrying.pop()!;
              sim.foods.push({
                id: nextFoodId++,
                kind: dropped,
                x: clamp(player.x + nx * 1.4, -RULES.beachHalfX + 1.5, RULES.beachHalfX - 1.5),
                z: clamp(player.z + nz * 1.4, RULES.duneMinZ + 1.5, RULES.dryMaxZ - 0.5),
                age: 0,
                targetedByGullId: null,
              });
            }

            sim.events.push({
              type: "playerHit",
              rival: rival.kind,
              heartsLeft: player.hearts,
              x: player.x,
              z: player.z,
            });
          }
        }
        continue;
      }

      // Trigger telegraphed shotgun aim when player gets close and rival is reloaded.
      const anotherRivalAiming = sim.rivals.some((o) => o !== rival && o.state === "aim");
      if (
        sim.elapsed >= RULES.firstShotgunGraceSeconds &&
        rival.reloadTimer <= 0 &&
        !anotherRivalAiming &&
        distToPlayer <= def.aimRange &&
        player.invulnTimer <= 0
      ) {
        rival.state = "aim";
        rival.aimTimer = def.telegraphSeconds;
        rival.aimYaw = Math.atan2(player.x - rival.x, player.z - rival.z);
        rival.aimLocked = false;
        sim.events.push({ type: "shotgunWarn", rival: rival.kind, x: rival.x, z: rival.z });
        continue;
      }

      // Deliver carried food to the nearest active cow.
      if (rival.carrying) {
        rival.state = "deliver";
        const activeCows = sim.cows.filter((c) => c.state !== "departed");
        if (activeCows.length === 0) continue;
        let nearest = activeCows[0]!;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const cow of activeCows) {
          const d = Math.hypot(cow.x - rival.x, cow.z - rival.z);
          if (d < bestDist) {
            bestDist = d;
            nearest = cow;
          }
        }
        moveRivalToward(rival, def.speed, nearest.x, nearest.z, dt);
        if (Math.hypot(nearest.x - rival.x, nearest.z - rival.z) <= RULES.autoFeedRadius) {
          const foodKind = rival.carrying;
          const food = FOODS[foodKind];
          rival.carrying = null;
          rival.state = "forage";
          nearest.hunger = Math.min(100, nearest.hunger + food.nutrition * RULES.rivalFeedHungerFactor);
          nearest.happyTimer = 0.6;
          sim.rivalFeeds++;
          sim.rivalScore += food.points;
          sim.events.push({
            type: "rivalFeed",
            rival: rival.kind,
            cow: nearest.kind,
            food: foodKind,
            x: nearest.x,
            z: nearest.z,
          });
        }
        continue;
      }

      // Forage: pick the best uncollected food item (weighted by greed for high-point food).
      rival.state = "forage";
      let target = sim.foods.find((f) => f.id === rival.targetFoodId) ?? null;
      if (!target && sim.foods.length > 0) {
        let bestVal = Number.NEGATIVE_INFINITY;
        for (const item of sim.foods) {
          const fd = FOODS[item.kind];
          // Avoid wading into an incoming high tide.
          if (fd.washRisk && sim.tideRising && sim.tideLevel > 0.62) continue;
          const dist = Math.hypot(item.x - rival.x, item.z - rival.z);
          const val = fd.points * def.greed - dist * 1.1;
          if (val > bestVal) {
            bestVal = val;
            target = item;
          }
        }
        rival.targetFoodId = target ? target.id : null;
      }

      if (target) {
        moveRivalToward(rival, def.speed, target.x, target.z, dt);
        if (Math.hypot(target.x - rival.x, target.z - rival.z) <= RULES.pickupRadius) {
          const idx = sim.foods.findIndex((f) => f.id === target!.id);
          if (idx >= 0) {
            releaseGullTarget(target.id);
            sim.foods.splice(idx, 1);
            rival.carrying = target.kind;
            rival.targetFoodId = null;
            rival.state = "deliver";
          }
        }
      } else {
        // Patrol toward beach centre when waiting for food spawns.
        moveRivalToward(rival, def.speed * 0.65, def.spawnX * 0.35, -1.0, dt);
      }
    }
  }

  function moveRivalToward(rival: RivalState, speed: number, tx: number, tz: number, dt: number): void {
    const dx = tx - rival.x;
    const dz = tz - rival.z;
    const d = Math.hypot(dx, dz);
    if (d <= 0.15) return;
    const step = Math.min(d, speed * dt);
    rival.x = clamp(rival.x + (dx / d) * step, -RULES.beachHalfX + 1.0, RULES.beachHalfX - 1.0);
    rival.z = clamp(rival.z + (dz / d) * step, RULES.duneMinZ + 1.0, Math.min(RULES.shoreMaxZ - 1.2, sim.tideZ - 0.7));
    rival.yaw = Math.atan2(dx, dz);
    rival.bobPhase += dt * 10;
  }

  return sim;
}
