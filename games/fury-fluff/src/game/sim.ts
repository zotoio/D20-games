import { clamp, SeededRng } from "@demos/core";
import { MOWERS, type MowerKind, OBSTACLES, RIVALS, type RivalKind } from "../content/entities.ts";
import { TUNING } from "../content/tuning.ts";
import { WAVES } from "../content/waves.ts";
import { generateMeadow } from "../world/meadow.ts";
import { bots } from "./bots.ts";
import {
  EMPTY_INPUT,
  type FuryFluffSim,
  type GameOverState,
  type LoseReason,
  type MowerState,
  type ObstacleState,
  type PatchState,
  type PlayerState,
  type RivalState,
  type RoundPhase,
  type SeedPodState,
  type SimEvent,
  type SimInput,
  type SimStats,
} from "./types.ts";

export { bots };
export type { FuryFluffSim, SimEvent, SimInput };

function clampToArena(x: number, z: number, margin: number): [number, number] {
  const maxR = TUNING.arenaRadius - margin;
  const r = Math.hypot(x, z);
  if (r > maxR && r > 1e-6) {
    const s = maxR / r;
    return [x * s, z * s];
  }
  return [x, z];
}

function pushOutOfCircle(
  x: number,
  z: number,
  cx: number,
  cz: number,
  minDist: number,
): [number, number, boolean] {
  const dx = x - cx;
  const dz = z - cz;
  const d = Math.hypot(dx, dz);
  if (d >= minDist) return [x, z, false];
  if (d < 1e-5) return [cx + minDist, cz, true];
  const s = minDist / d;
  return [cx + dx * s, cz + dz * s, true];
}

/**
 * Pure deterministic 60 Hz simulation for Fury Fluff.
 * Imports zero Three.js, zero DOM, and zero Math.random so D20's run_bots.mjs can execute it directly.
 */
export function createSim(seed = 1984): FuryFluffSim {
  const rng = new SeededRng(seed).fork("sim");
  const layout = generateMeadow(seed);

  let nextId = 1;
  const uid = (): number => nextId++;

  const player: PlayerState = {
    x: layout.spawn.x,
    z: layout.spawn.z,
    vx: 0,
    vz: 0,
    facingX: 0.78,
    facingZ: -0.62,
    hp: TUNING.playerMaxHp,
    maxHp: TUNING.playerMaxHp,
    invulnTimer: 0,
    anger: 14,
    seeds: 0,
    puffScale: 1,
    dodgeTimer: 0,
    dodgeCooldown: 0,
    dodgeDirX: 0,
    dodgeDirZ: -1,
    nearDodgeAwarded: false,
    chargeTimer: 0,
    chargeDirX: 0,
    chargeDirZ: -1,
    chargeHits: 0,
    tauntCooldown: 0,
    tauntPulseTimer: 0,
    calmFocus: false,
    plantingPatchId: null,
  };

  const patches: PatchState[] = layout.initialPatches.map((pt) => ({
    id: uid(),
    x: pt.x,
    z: pt.z,
    radius: TUNING.patchRadius,
    state: "damaged",
    plantProgress: 0,
    shredProgress: 0,
  }));

  const obstacles: ObstacleState[] = layout.obstacles.map((o) => {
    const def = OBSTACLES[o.kind];
    return {
      id: uid(),
      kind: o.kind,
      x: o.x,
      z: o.z,
      radius: def.radius,
      height: def.height,
      broken: false,
    };
  });

  const seeds: SeedPodState[] = [
    { id: uid(), x: layout.openerSeed.x, z: layout.openerSeed.z, graceTimer: 0, sproutIndex: -1, bobPhase: 0 },
  ];
  for (let i = 0; i < 2 && i < layout.sproutSpots.length; i++) {
    const spot = layout.sproutSpots[i]!;
    seeds.push({
      id: uid(),
      x: spot.x,
      z: spot.z,
      graceTimer: 0,
      sproutIndex: i,
      bobPhase: rng.range(0, Math.PI * 2),
    });
  }

  const mowers: MowerState[] = [];
  const tumbledMowers: MowerState[] = [];
  const rivals: RivalState[] = [];
  const events: SimEvent[] = [];

  const stats: SimStats = {
    mowersBonked: 0,
    rivalCrashes: 0,
    cratesBroken: 0,
    closeDodges: 0,
    seedsScattered: 0,
  };

  let mowerSpawnTimer = 1.6;
  let mowerSpawnCount = 0;
  let rivalSpawnTimer = 4.2;
  let rivalSpawnCount = 0;
  let seedRegrowTimer = 4.0;
  let entryCursor = 0;
  let extraPatchCursor = 0;
  let gardenHitEmitCooldown = 0;

  let finalWaveElapsed = 0;
  let finalWaveBurstCursor = 0;

  let prevDodge = false;
  let prevCharge = false;
  let prevTaunt = false;

  const sim: FuryFluffSim = {
    seed,
    time: 0,
    over: "" as GameOverState,
    loseReason: "" as LoseReason,
    phase: "restore" as RoundPhase,
    score: 0,
    hits: 0,
    gardenHp: TUNING.gardenMaxHp,
    gardenMaxHp: TUNING.gardenMaxHp,
    restoredCount: 0,
    restoredGoal: TUNING.restoredGoal,
    tutorialStep: 0,
    player,
    patches,
    seeds,
    obstacles,
    mowers,
    tumbledMowers,
    rivals,
    stats,
    step,
    drainEvents() {
      return events.splice(0, events.length);
    },
  };

  function addAnger(amount: number): void {
    player.anger = clamp(player.anger + amount, 0, TUNING.angerMax);
  }

  function spawnSeed(x: number, z: number, graceTimer: number, sproutIndex = -1): void {
    if (seeds.length >= TUNING.maxLooseSeeds) return;
    const [cx, cz] = clampToArena(x, z, 1.5);
    seeds.push({
      id: uid(),
      x: cx,
      z: cz,
      graceTimer,
      sproutIndex,
      bobPhase: rng.range(0, Math.PI * 2),
    });
  }

  function scatterHeldSeeds(): void {
    if (player.seeds <= 0) return;
    const count = player.seeds;
    player.seeds = 0;
    stats.seedsScattered += count;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + rng.range(0, 0.8);
      const dist = rng.range(1.6, 2.8);
      spawnSeed(player.x + Math.cos(angle) * dist, player.z + Math.sin(angle) * dist, TUNING.seedDropGraceSec);
    }
    events.push({ kind: "seed_scatter", x: player.x, z: player.z, count });
  }

  function nextRimPoint(margin = 1.2): [number, number] {
    const angle = layout.entryAngles[entryCursor % layout.entryAngles.length]! + rng.range(-0.18, 0.18);
    entryCursor++;
    const r = TUNING.arenaRadius - margin;
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  }

  function spawnMower(kind: MowerKind): void {
    const def = MOWERS[kind];
    const [x, z] = nextRimPoint(1.1);
    mowers.push({
      id: uid(),
      kind,
      x,
      z,
      vx: 0,
      vz: 0,
      facing: Math.atan2(-x, -z),
      radius: def.radius,
      hp: def.hp,
      maxHp: def.hp,
      stunTimer: 0,
      hitFlash: 0,
      tumbleTimer: 0,
      tumbleVx: 0,
      tumbleVz: 0,
      chewingGarden: false,
    });
  }

  function spawnRival(kind: RivalKind): void {
    const def = RIVALS[kind];
    const [x, z] = nextRimPoint(1.5);
    const angle = rng.range(0, Math.PI * 2);
    const targetDist = rng.range(6.0, 12.5);
    rivals.push({
      id: uid(),
      kind,
      x,
      z,
      vx: 0,
      vz: 0,
      radius: def.radius,
      state: "prowl",
      stateTimer: rng.range(1.2, 2.5),
      dirX: 0,
      dirZ: 1,
      startX: x,
      startZ: z,
      chargeLeft: 0,
      hitPlayerThisCharge: false,
      prowlTargetX: Math.cos(angle) * targetDist,
      prowlTargetZ: Math.sin(angle) * targetDist,
    });
  }

  function ensureDamagedPatches(): void {
    if (sim.phase !== "restore") return;
    let damagedCount = 0;
    for (const patch of patches) if (patch.state === "damaged") damagedCount++;
    const remainingNeeded = sim.restoredGoal - sim.restoredCount;
    const want = Math.min(TUNING.minActiveDamagedPatches, remainingNeeded);
    let safety = 0;
    while (damagedCount < want && layout.extraPatchSlots.length > 0 && safety < 20) {
      safety++;
      const slot = layout.extraPatchSlots[extraPatchCursor % layout.extraPatchSlots.length]!;
      extraPatchCursor++;
      const tooClose = patches.some((p) => p.state === "damaged" && Math.hypot(p.x - slot.x, p.z - slot.z) < 3.2);
      const jitterX = tooClose ? rng.range(-2.4, 2.4) : 0;
      const jitterZ = tooClose ? rng.range(-2.4, 2.4) : 0;
      const [px, pz] = clampToArena(slot.x + jitterX, slot.z + jitterZ, 3.0);
      if (Math.hypot(px, pz) < TUNING.gardenRadius + 2.4) continue;
      patches.push({
        id: uid(),
        x: px,
        z: pz,
        radius: TUNING.patchRadius,
        state: "damaged",
        plantProgress: 0,
        shredProgress: 0,
      });
      damagedCount++;
    }
  }

  function breakObstacle(obs: ObstacleState): void {
    if (obs.broken) return;
    obs.broken = true;
    const def = OBSTACLES[obs.kind];
    stats.cratesBroken++;
    sim.score += def.score;
    for (let i = 0; i < def.seedDrop; i++) {
      const a = (i / def.seedDrop) * Math.PI * 2 + rng.range(0, 0.7);
      spawnSeed(obs.x + Math.cos(a) * 1.15, obs.z + Math.sin(a) * 1.15, 0.25);
    }
    events.push({ kind: "crate_break", x: obs.x, z: obs.z, seedsDropped: def.seedDrop });
  }

  function damageMower(
    index: number,
    dmg: number,
    knockDirX: number,
    knockDirZ: number,
    fromRival: boolean,
    rivalBonusScore = 0,
  ): void {
    const m = mowers[index]!;
    const def = MOWERS[m.kind];
    m.hp -= dmg;
    m.hitFlash = 0.28;
    const destroyed = m.hp <= 0;

    if (destroyed) {
      mowers.splice(index, 1);
      m.tumbleTimer = TUNING.tumbleDurationSec;
      m.tumbleVx = knockDirX * 13.5;
      m.tumbleVz = knockDirZ * 13.5;
      tumbledMowers.push(m);
      stats.mowersBonked++;
      sim.score += fromRival ? def.score + rivalBonusScore : def.score;
      for (let i = 0; i < def.seedDrop; i++) {
        const a = rng.range(0, Math.PI * 2);
        spawnSeed(m.x + Math.cos(a) * 0.9, m.z + Math.sin(a) * 0.9, 0.25);
      }
    } else {
      m.stunTimer = 1.1;
      m.vx = knockDirX * 10.5;
      m.vz = knockDirZ * 10.5;
      sim.score += fromRival ? Math.round(rivalBonusScore * 0.6) : 70;
    }

    if (fromRival) {
      stats.rivalCrashes++;
      addAnger(TUNING.angerFromRivalCrash);
      if (sim.tutorialStep === 2) sim.tutorialStep = 3;
      events.push({ kind: "rival_crash", x: m.x, z: m.z, mowerDestroyed: destroyed });
    } else {
      if (sim.tutorialStep === 1) sim.tutorialStep = 2;
      events.push({ kind: "mower_bonk", x: m.x, z: m.z, destroyed, mowerKind: m.kind });
    }
  }

  function hurtPlayer(fromX: number, fromZ: number, dmg: number): void {
    if (player.invulnTimer > 0 || player.chargeTimer > 0 || sim.over) return;
    player.hp = Math.max(0, player.hp - dmg);
    player.invulnTimer = TUNING.invulnHurtSec;
    sim.hits++;
    addAnger(TUNING.angerFromHurt);
    const dx = player.x - fromX;
    const dz = player.z - fromZ;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4) {
      player.vx = (dx / d) * 11;
      player.vz = (dz / d) * 11;
    }
    events.push({ kind: "player_hurt", x: player.x, z: player.z, hp: player.hp });
    if (player.hp <= 0) {
      sim.over = "lose";
      sim.loseReason = "player_knocked_out";
      events.push({ kind: "lose", reason: sim.loseReason, score: sim.score, time: sim.time });
    }
  }

  function triggerFinalWave(): void {
    if (sim.phase === "final_wave") return;
    sim.phase = "final_wave";
    finalWaveElapsed = 0;
    finalWaveBurstCursor = 0;
    if (sim.tutorialStep < 3) sim.tutorialStep = 3;
    events.push({ kind: "final_wave" });
    spawnDueFinalWaveBursts();
  }

  function spawnDueFinalWaveBursts(): void {
    while (finalWaveBurstCursor < WAVES.finalWaveBursts.length) {
      const burst = WAVES.finalWaveBursts[finalWaveBurstCursor]!;
      // Spawn next burst either on schedule OR immediately once the meadow is cleared of mowers
      if (finalWaveElapsed < burst.delaySec && !(finalWaveBurstCursor > 0 && mowers.length === 0)) break;
      finalWaveBurstCursor++;
      for (const mk of burst.mowers) spawnMower(mk);
      for (const rk of burst.rivals) {
        if (rivals.length < 3) spawnRival(rk);
      }
    }
  }

  function step(dt: number, partialInput: Partial<SimInput> = EMPTY_INPUT): void {
    if (sim.over) return;
    const stepDt = clamp(dt, 0, 0.05);
    if (stepDt <= 0) return;

    const input: SimInput = {
      moveX: clamp(partialInput.moveX ?? 0, -1, 1),
      moveZ: clamp(partialInput.moveZ ?? 0, -1, 1),
      dodge: Boolean(partialInput.dodge),
      charge: Boolean(partialInput.charge),
      taunt: Boolean(partialInput.taunt),
      calm: Boolean(partialInput.calm),
    };

    const dodgePressed = input.dodge && !prevDodge;
    const chargePressed = input.charge && !prevCharge;
    const tauntPressed = input.taunt && !prevTaunt;
    prevDodge = input.dodge;
    prevCharge = input.charge;
    prevTaunt = input.taunt;

    sim.time += stepDt;

    // 1. Update cooldowns & timers
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - stepDt);
    if (player.dodgeCooldown > 0) player.dodgeCooldown = Math.max(0, player.dodgeCooldown - stepDt);
    if (player.tauntCooldown > 0) player.tauntCooldown = Math.max(0, player.tauntCooldown - stepDt);
    if (player.tauntPulseTimer > 0) player.tauntPulseTimer = Math.max(0, player.tauntPulseTimer - stepDt);
    if (gardenHitEmitCooldown > 0) gardenHitEmitCooldown = Math.max(0, gardenHitEmitCooldown - stepDt);

    let inX = input.moveX;
    let inZ = input.moveZ;
    const inMag = Math.hypot(inX, inZ);
    if (inMag > 1) {
      inX /= inMag;
      inZ /= inMag;
    }
    if (inMag > 0.1) {
      player.facingX = inX / (inMag > 1 ? 1 : inMag);
      player.facingZ = inZ / (inMag > 1 ? 1 : inMag);
    }

    player.calmFocus = input.calm && player.chargeTimer <= 0 && player.dodgeTimer <= 0;

    // 2. Angry Squeak Taunt (Q)
    if (tauntPressed && player.tauntCooldown <= 0 && player.chargeTimer <= 0) {
      player.tauntCooldown = TUNING.tauntCooldownSec;
      player.tauntPulseTimer = 0.45;
      let provoked = 0;
      for (const r of rivals) {
        if (r.state !== "prowl") continue;
        const d = Math.hypot(r.x - player.x, r.z - player.z);
        if (d <= TUNING.tauntRange) {
          const def = RIVALS[r.kind];
          const nx = d > 1e-4 ? (player.x - r.x) / d : 0;
          const nz = d > 1e-4 ? (player.z - r.z) / d : 1;
          r.state = "telegraph";
          r.stateTimer = def.telegraphSec;
          r.dirX = nx;
          r.dirZ = nz;
          r.startX = r.x;
          r.startZ = r.z;
          provoked++;
        }
      }
      addAnger(TUNING.angerFromTaunt);
      events.push({ kind: "taunt", x: player.x, z: player.z, provoked });
    }

    // 3. Unleash Puff-Charge (F / Click)
    if (chargePressed && player.chargeTimer <= 0 && player.anger >= TUNING.chargeMinAnger) {
      player.anger = Math.max(0, player.anger - TUNING.chargeAngerCost);
      player.chargeTimer = TUNING.chargeDurationSec;
      player.dodgeTimer = 0;
      player.chargeHits = 0;
      player.chargeDirX = player.facingX;
      player.chargeDirZ = player.facingZ;
      player.invulnTimer = Math.max(player.invulnTimer, TUNING.chargeDurationSec + 0.35);
      scatterHeldSeeds();
      events.push({ kind: "puff_charge", x: player.x, z: player.z, angerSpent: TUNING.chargeAngerCost });
    }

    // 4. Hop-Dodge (Space)
    if (dodgePressed && player.dodgeCooldown <= 0 && player.chargeTimer <= 0 && player.dodgeTimer <= 0) {
      player.dodgeTimer = TUNING.dodgeDurationSec;
      player.dodgeCooldown = TUNING.dodgeCooldownSec;
      player.invulnTimer = Math.max(player.invulnTimer, TUNING.dodgeIframeSec);
      player.dodgeDirX = inMag > 0.1 ? inX / inMag : player.facingX;
      player.dodgeDirZ = inMag > 0.1 ? inZ / inMag : player.facingZ;
      player.nearDodgeAwarded = false;

      let closeCall = false;
      for (const m of mowers) {
        if (Math.hypot(m.x - player.x, m.z - player.z) <= TUNING.nearDodgeRadius + m.radius) {
          closeCall = true;
          break;
        }
      }
      if (!closeCall) {
        for (const r of rivals) {
          if (
            (r.state === "charge" || r.state === "telegraph") &&
            Math.hypot(r.x - player.x, r.z - player.z) <= TUNING.nearDodgeRadius + r.radius + 1.1
          ) {
            closeCall = true;
            break;
          }
        }
      }
      if (closeCall) {
        player.nearDodgeAwarded = true;
        stats.closeDodges++;
        addAnger(TUNING.nearDodgeAnger);
        sim.score += TUNING.nearDodgeScore;
      }
      events.push({ kind: "dodge", x: player.x, z: player.z, closeCall });
    }

    // 5. Player movement & anger dynamics
    if (player.chargeTimer > 0) {
      player.chargeTimer = Math.max(0, player.chargeTimer - stepDt);
      player.vx = player.chargeDirX * TUNING.chargeSpeed;
      player.vz = player.chargeDirZ * TUNING.chargeSpeed;
    } else if (player.dodgeTimer > 0) {
      player.dodgeTimer = Math.max(0, player.dodgeTimer - stepDt);
      player.vx = player.dodgeDirX * TUNING.dodgeSpeed;
      player.vz = player.dodgeDirZ * TUNING.dodgeSpeed;
      if (!player.nearDodgeAwarded) {
        const nearThreat =
          mowers.some((m) => Math.hypot(m.x - player.x, m.z - player.z) <= TUNING.nearDodgeRadius + m.radius) ||
          rivals.some(
            (r) =>
              r.state === "charge" && Math.hypot(r.x - player.x, r.z - player.z) <= TUNING.nearDodgeRadius + r.radius,
          );
        if (nearThreat) {
          player.nearDodgeAwarded = true;
          stats.closeDodges++;
          addAnger(TUNING.nearDodgeAnger);
          sim.score += TUNING.nearDodgeScore;
        }
      }
    } else {
      const targetSpeed = player.calmFocus ? TUNING.calmSpeed : TUNING.walkSpeed;
      const tvx = inX * targetSpeed;
      const tvz = inZ * targetSpeed;
      const blend = Math.min(1, TUNING.accel * stepDt);
      player.vx += (tvx - player.vx) * blend;
      player.vz += (tvz - player.vz) * blend;

      if (player.calmFocus) {
        player.anger = Math.max(0, player.anger - TUNING.calmCoolPerSec * stepDt);
      } else {
        const nearNoisyMower = mowers.some((m) => Math.hypot(m.x - player.x, m.z - player.z) < 8.0);
        if (nearNoisyMower || sim.phase === "final_wave") {
          addAnger((sim.phase === "final_wave" ? 7.5 : 4.8) * stepDt);
        } else {
          player.anger = Math.max(0, player.anger - TUNING.angerDecayPerSec * stepDt);
        }
      }
    }

    player.x += player.vx * stepDt;
    player.z += player.vz * stepDt;
    [player.x, player.z] = clampToArena(player.x, player.z, TUNING.playerRadius + 0.2);

    const desiredPuff =
      player.chargeTimer > 0 ? TUNING.chargePuffScale : 1 + (player.anger / TUNING.angerMax) * 0.55;
    player.puffScale += (desiredPuff - player.puffScale) * Math.min(1, 14 * stepDt);

    // 6. Obstacles: solid when calm, smashed on Puff-Charge!
    for (const obs of obstacles) {
      if (obs.broken) continue;
      const minD = obs.radius + (player.chargeTimer > 0 ? TUNING.chargeHitRadius : TUNING.playerRadius);
      if (Math.hypot(player.x - obs.x, player.z - obs.z) < minD) {
        if (player.chargeTimer > 0) {
          breakObstacle(obs);
        } else {
          const [nx, nz] = pushOutOfCircle(player.x, player.z, obs.x, obs.z, obs.radius + TUNING.playerRadius);
          player.x = nx;
          player.z = nz;
        }
      }
    }

    // 7. Seed Pods: regrow on sprouts & calm pickup
    seedRegrowTimer -= stepDt;
    if (seedRegrowTimer <= 0) {
      seedRegrowTimer = TUNING.seedRegrowSec;
      for (let i = 0; i < layout.sproutSpots.length; i++) {
        if (seeds.some((s) => s.sproutIndex === i)) continue;
        const spot = layout.sproutSpots[i]!;
        spawnSeed(spot.x, spot.z, 0, i);
        break;
      }
    }

    const pickupRadius = player.calmFocus ? TUNING.calmPickupRadius : TUNING.seedPickupRadius;
    const canCarryCalmly = player.chargeTimer <= 0 && (player.anger < TUNING.angerHighThreshold || player.calmFocus);
    for (let i = seeds.length - 1; i >= 0; i--) {
      const s = seeds[i]!;
      s.bobPhase += stepDt * 3.4;
      if (s.graceTimer > 0) {
        s.graceTimer = Math.max(0, s.graceTimer - stepDt);
        continue;
      }
      if (!canCarryCalmly || player.seeds >= TUNING.seedMaxCarry) continue;
      const d = Math.hypot(player.x - s.x, player.z - s.z);
      if (d <= pickupRadius) {
        seeds.splice(i, 1);
        player.seeds++;
        events.push({ kind: "seed_pickup", x: s.x, z: s.z, held: player.seeds });
      }
    }

    // 8. Planting on Damaged Patches
    player.plantingPatchId = null;
    if (player.seeds > 0 && player.chargeTimer <= 0 && player.dodgeTimer <= 0) {
      for (const patch of patches) {
        if (patch.state !== "damaged") continue;
        const d = Math.hypot(player.x - patch.x, player.z - patch.z);
        if (d <= patch.radius + TUNING.playerRadius * 0.65) {
          player.plantingPatchId = patch.id;
          patch.plantProgress += stepDt / TUNING.plantDurationSec;
          if (patch.plantProgress >= 1) {
            patch.state = "restored";
            patch.plantProgress = 1;
            player.seeds--;
            sim.restoredCount = Math.min(sim.restoredGoal, sim.restoredCount + 1);
            sim.gardenHp = Math.min(sim.gardenMaxHp, sim.gardenHp + TUNING.gardenHealOnPlant);
            sim.score += TUNING.plantScore;
            if (sim.tutorialStep === 0) sim.tutorialStep = 1;
            events.push({ kind: "plant", x: patch.x, z: patch.z, restored: sim.restoredCount, goal: sim.restoredGoal });
            if (sim.restoredCount >= sim.restoredGoal) {
              triggerFinalWave();
            } else {
              ensureDamagedPatches();
            }
          }
          break;
        } else if (patch.plantProgress > 0) {
          patch.plantProgress = Math.max(0, patch.plantProgress - stepDt * 0.6);
        }
      }
    }

    // 9. Spawn Robotic Mowers & Rival Fluffies
    if (sim.phase === "restore") {
      mowerSpawnTimer -= stepDt;
      if (mowerSpawnTimer <= 0) {
        const progress = sim.restoredCount / sim.restoredGoal;
        mowerSpawnTimer = Math.max(TUNING.mowerSpawnMinSec, TUNING.mowerSpawnBaseSec - progress * 2.6);
        if (mowers.length < TUNING.maxPhase1Mowers) {
          const kind = WAVES.phase1MowerOrder[mowerSpawnCount % WAVES.phase1MowerOrder.length]!;
          mowerSpawnCount++;
          spawnMower(kind);
        }
      }
      rivalSpawnTimer -= stepDt;
      if (rivalSpawnTimer <= 0) {
        rivalSpawnTimer = TUNING.rivalRespawnSec;
        if (rivals.length < TUNING.maxPhase1Rivals) {
          const kind = WAVES.phase1RivalOrder[rivalSpawnCount % WAVES.phase1RivalOrder.length]!;
          rivalSpawnCount++;
          spawnRival(kind);
        }
      }
    } else {
      finalWaveElapsed += stepDt;
      spawnDueFinalWaveBursts();
    }

    // 10. Update Robotic Mowers
    for (let i = mowers.length - 1; i >= 0; i--) {
      const m = mowers[i]!;
      const def = MOWERS[m.kind];
      m.chewingGarden = false;
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - stepDt);

      if (player.chargeTimer > 0) {
        const d = Math.hypot(player.x - m.x, player.z - m.z);
        if (d < TUNING.chargeHitRadius + m.radius) {
          player.chargeHits++;
          damageMower(i, 1, player.chargeDirX, player.chargeDirZ, false);
          continue;
        }
      }

      if (m.stunTimer > 0) {
        m.stunTimer = Math.max(0, m.stunTimer - stepDt);
        m.x += m.vx * stepDt;
        m.z += m.vz * stepDt;
        m.vx *= Math.max(0, 1 - 6 * stepDt);
        m.vz *= Math.max(0, 1 - 6 * stepDt);
      } else {
        let targetX = 0;
        let targetZ = 0;
        let targetPatch: PatchState | null = null;
        let nearestRestored = 5.5;
        for (const patch of patches) {
          if (patch.state !== "restored") continue;
          const dp = Math.hypot(patch.x - m.x, patch.z - m.z);
          if (dp < nearestRestored) {
            nearestRestored = dp;
            targetPatch = patch;
            targetX = patch.x;
            targetZ = patch.z;
          }
        }

        const dx = targetX - m.x;
        const dz = targetZ - m.z;
        const d = Math.hypot(dx, dz);

        if (targetPatch && d < targetPatch.radius + m.radius * 0.4) {
          targetPatch.shredProgress += stepDt / 2.2;
          m.vx *= 0.7;
          m.vz *= 0.7;
          if (targetPatch.shredProgress >= 1) {
            targetPatch.state = "damaged";
            targetPatch.plantProgress = 0;
            targetPatch.shredProgress = 0;
            addAnger(TUNING.angerFromShred);
            events.push({ kind: "patch_shred", x: targetPatch.x, z: targetPatch.z });
          }
        } else if (!targetPatch && d <= TUNING.gardenRadius + m.radius + 0.15) {
          m.chewingGarden = true;
          m.vx = 0;
          m.vz = 0;
          sim.gardenHp = Math.max(0, sim.gardenHp - def.gardenDps * stepDt);
          addAnger(TUNING.angerFromGardenHit * stepDt);
          if (gardenHitEmitCooldown <= 0) {
            gardenHitEmitCooldown = 0.65;
            events.push({ kind: "garden_hit", x: m.x, z: m.z, gardenHp: sim.gardenHp });
          }
          if (sim.gardenHp <= 0) {
            sim.over = "lose";
            sim.loseReason = "garden_destroyed";
            events.push({ kind: "lose", reason: sim.loseReason, score: sim.score, time: sim.time });
            return;
          }
        } else if (d > 1e-4) {
          m.vx = (dx / d) * def.speed;
          m.vz = (dz / d) * def.speed;
          m.facing = Math.atan2(m.vx, m.vz);
          m.x += m.vx * stepDt;
          m.z += m.vz * stepDt;
        }
      }

      for (const obs of obstacles) {
        if (obs.broken) continue;
        const [nx, nz] = pushOutOfCircle(m.x, m.z, obs.x, obs.z, obs.radius + m.radius);
        m.x = nx;
        m.z = nz;
      }
      [m.x, m.z] = clampToArena(m.x, m.z, m.radius + 0.1);

      if (player.chargeTimer <= 0 && m.stunTimer <= 0 && player.invulnTimer <= 0) {
        const dp = Math.hypot(player.x - m.x, player.z - m.z);
        if (dp < TUNING.playerRadius + m.radius) {
          hurtPlayer(m.x, m.z, def.playerDamage);
          if (sim.over) return;
        }
      }
    }

    for (let i = tumbledMowers.length - 1; i >= 0; i--) {
      const tm = tumbledMowers[i]!;
      tm.tumbleTimer -= stepDt;
      tm.x += tm.tumbleVx * stepDt;
      tm.z += tm.tumbleVz * stepDt;
      tm.facing += 11 * stepDt;
      if (tm.tumbleTimer <= 0) tumbledMowers.splice(i, 1);
    }

    // 11. Update Rival Furious Fluffies
    for (const r of rivals) {
      const def = RIVALS[r.kind];
      r.stateTimer = Math.max(0, r.stateTimer - stepDt);

      if (player.chargeTimer > 0 && r.state !== "dizzy") {
        if (Math.hypot(player.x - r.x, player.z - r.z) < TUNING.chargeHitRadius + r.radius) {
          r.state = "dizzy";
          r.stateTimer = def.dizzySec;
          r.vx = player.chargeDirX * 8;
          r.vz = player.chargeDirZ * 8;
          sim.score += 65;
          continue;
        }
      }

      if (r.state === "prowl") {
        const dp = Math.hypot(player.x - r.x, player.z - r.z);
        if (dp <= def.provokeRange) {
          r.state = "telegraph";
          r.stateTimer = def.telegraphSec;
          r.dirX = dp > 1e-4 ? (player.x - r.x) / dp : 0;
          r.dirZ = dp > 1e-4 ? (player.z - r.z) / dp : 1;
          r.startX = r.x;
          r.startZ = r.z;
          r.vx = 0;
          r.vz = 0;
        } else {
          const tx = r.prowlTargetX - r.x;
          const tz = r.prowlTargetZ - r.z;
          const td = Math.hypot(tx, tz);
          if (td < 1.2 || r.stateTimer <= 0) {
            const a = rng.range(0, Math.PI * 2);
            const dist = rng.range(5.5, 13.8);
            r.prowlTargetX = Math.cos(a) * dist;
            r.prowlTargetZ = Math.sin(a) * dist;
            r.stateTimer = rng.range(2.0, 3.8);
          } else {
            r.vx = (tx / td) * def.prowlSpeed;
            r.vz = (tz / td) * def.prowlSpeed;
            r.x += r.vx * stepDt;
            r.z += r.vz * stepDt;
            r.dirX = tx / td;
            r.dirZ = tz / td;
          }
        }
      } else if (r.state === "telegraph") {
        if (r.stateTimer <= 0) {
          r.state = "charge";
          r.chargeLeft = def.chargeDist;
          r.hitPlayerThisCharge = false;
        }
      } else if (r.state === "charge") {
        const move = Math.min(r.chargeLeft, def.chargeSpeed * stepDt);
        r.x += r.dirX * move;
        r.z += r.dirZ * move;
        r.chargeLeft -= move;
        r.vx = r.dirX * def.chargeSpeed;
        r.vz = r.dirZ * def.chargeSpeed;

        let crashed = false;
        for (let mi = mowers.length - 1; mi >= 0; mi--) {
          const m = mowers[mi]!;
          if (Math.hypot(r.x - m.x, r.z - m.z) < r.radius + m.radius + 0.4) {
            damageMower(mi, def.crashDamage, r.dirX, r.dirZ, true, def.crashScore);
            r.state = "dizzy";
            r.stateTimer = def.dizzySec;
            r.vx = -r.dirX * 5;
            r.vz = -r.dirZ * 5;
            spawnSeed(r.x, r.z, 0.25);
            crashed = true;
            break;
          }
        }
        if (crashed) continue;

        for (const obs of obstacles) {
          if (obs.broken) continue;
          if (Math.hypot(r.x - obs.x, r.z - obs.z) < r.radius + obs.radius + 0.2) {
            breakObstacle(obs);
            r.state = "dizzy";
            r.stateTimer = def.dizzySec * 0.75;
            r.vx = -r.dirX * 4;
            r.vz = -r.dirZ * 4;
            crashed = true;
            break;
          }
        }
        if (crashed) continue;

        if (!r.hitPlayerThisCharge && Math.hypot(player.x - r.x, player.z - r.z) < TUNING.playerRadius + r.radius) {
          r.hitPlayerThisCharge = true;
          hurtPlayer(r.x, r.z, 1);
          if (sim.over) return;
        }

        const edgeDist = Math.hypot(r.x, r.z);
        if (edgeDist >= TUNING.arenaRadius - r.radius - 0.25) {
          [r.x, r.z] = clampToArena(r.x, r.z, r.radius + 0.25);
          r.state = "dizzy";
          r.stateTimer = def.dizzySec * 0.65;
          r.vx = 0;
          r.vz = 0;
        } else if (r.chargeLeft <= 0) {
          r.state = "cooldown";
          r.stateTimer = def.cooldownSec;
          r.vx = 0;
          r.vz = 0;
        }
      } else if (r.state === "dizzy" || r.state === "cooldown") {
        r.x += r.vx * stepDt;
        r.z += r.vz * stepDt;
        r.vx *= Math.max(0, 1 - 6 * stepDt);
        r.vz *= Math.max(0, 1 - 6 * stepDt);
        if (r.stateTimer <= 0) {
          r.state = "prowl";
          r.stateTimer = rng.range(1.4, 2.6);
        }
      }

      [r.x, r.z] = clampToArena(r.x, r.z, r.radius + 0.2);
    }

    // 12. Win Check: Meadow 100% restored AND all Final Wave bursts cleared!
    if (sim.phase === "final_wave" && finalWaveBurstCursor >= WAVES.finalWaveBursts.length && mowers.length === 0) {
      sim.over = "win";
      const gardenBonus = Math.round(sim.gardenHp * 4);
      sim.score += 500 + gardenBonus;
      events.push({ kind: "win", score: sim.score, time: sim.time });
    }
  }

  return sim;
}
