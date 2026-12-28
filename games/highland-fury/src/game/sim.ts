import { clamp, clamp01, SeededRng } from "@demos/core";
import { COWS, type CowKind } from "../content/cows.ts";
import { FOODS, type FoodKind } from "../content/foods.ts";
import { RULES } from "../content/rules.ts";
import { CHAPTER_COPY, type Chapter } from "../content/story.ts";
import {
  MOWER_KINDS,
  MOWERS,
  OBSTACLES,
  RIVAL_BULL_KINDS,
  RIVAL_BULLS,
  RIVAL_FARMERS,
  type MowerKind,
  type ObstacleKind,
  type RivalBullKind,
  type RivalFarmerKind,
} from "../content/threats.ts";
import {
  buildCoastLayout,
  pickForagePoint,
  pickLandFoodKind,
  pickTideFoodKind,
  type CoastLayout,
} from "../world/coast.ts";
import type { LoseReason, SimEvent } from "./events.ts";

export interface SimInput {
  /** Forward/back relative to camera yaw (-1 back, +1 forward). */
  readonly forward?: number;
  /** Right/left strafe relative to camera yaw (-1 left, +1 right). */
  readonly strafe?: number;
  /** Optional direct world-space movement vector (used by headless bots). */
  readonly worldMoveX?: number;
  readonly worldMoveZ?: number;
  /** Optional direct yaw override (used by headless bots). */
  readonly lookYaw?: number;
  /** Relative yaw delta in radians (used by FP mouse look). */
  readonly yawDelta?: number;
  /** Relative pitch delta in radians (used by FP mouse look). */
  readonly pitchDelta?: number;
  readonly dash?: boolean;
  readonly brush?: boolean;
  readonly interact?: boolean;
  readonly charge?: boolean;
  readonly taunt?: boolean;
  readonly calm?: boolean;
}

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  hearts: number;
  anger: number;
  calm: boolean;
  carryingFood: FoodKind[];
  carryingSeeds: number;
  dashTimer: number;
  dashCooldown: number;
  rageTimer: number;
  rageCooldown: number;
  brushCooldown: number;
  brushSwingTimer: number;
  tauntCooldown: number;
  invulnTimer: number;
  hopPhase: number;
}

export interface CowState {
  readonly kind: CowKind;
  x: number;
  z: number;
  yaw: number;
  hunger: number;
  groomed: number;
  friendliness: number;
  inheritedBonus: number;
  lineageMultiplier: number;
  feedBonusValue: number;
  fairValue: number;
  state: "graze" | "chasing" | "escort" | "departed" | "lost";
  snortTimer: number;
  happyTimer: number;
  headTilt: number;
  headTiltTarget: number;
  tiltTimer: number;
  bobPhase: number;
  playerFeeds: number;
  brushCount: number;
  wanderX: number;
  wanderZ: number;
  wanderTimer: number;
}

export interface FoodItem {
  readonly id: number;
  readonly kind: FoodKind;
  x: number;
  z: number;
  age: number;
  targetedByGullId: number | null;
}

export interface SeedPod {
  readonly id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  pickupLock: number;
}

export interface MeadowPatch {
  readonly id: number;
  x: number;
  z: number;
  state: "damaged" | "restored";
  bloom: number;
}

export interface ObstacleState {
  readonly id: number;
  readonly kind: ObstacleKind;
  x: number;
  z: number;
  broken: boolean;
}

export interface MowerState {
  readonly id: number;
  readonly kind: MowerKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  spinPhase: number;
  stunTimer: number;
  knockTimer: number;
  targetPatchId: number | null;
  shredCooldown: number;
}

export interface SeagullState {
  readonly id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: "patrol" | "swoop" | "flee";
  targetFoodId: number | null;
  carriedFood: FoodKind | null;
  wingPhase: number;
  fleeTimer: number;
}

export interface RivalFarmerState {
  readonly kind: RivalFarmerKind;
  x: number;
  z: number;
  yaw: number;
  state: "hidden" | "forage" | "aim";
  carrying: FoodKind | null;
  aimTimer: number;
  aimYaw: number;
  aimLocked: boolean;
  shotCooldown: number;
  blastFlashTimer: number;
  blastYaw: number;
  bobPhase: number;
}

export interface RivalBullState {
  readonly kind: RivalBullKind;
  x: number;
  z: number;
  yaw: number;
  state: "hidden" | "prowl" | "telegraph" | "charge" | "dizzy";
  timer: number;
  chargeDirX: number;
  chargeDirZ: number;
  targetX: number;
  targetZ: number;
  cooldown: number;
  bobPhase: number;
}

export interface ContextPrompt {
  readonly action: "brush" | "feed" | "plant" | "rage" | "taunt" | "gate" | null;
  readonly label: string;
}

function dist2(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

function angleLerp(cur: number, target: number, alpha: number): number {
  let diff = ((target - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * clamp01(alpha);
}

/**
 * Pure deterministic 60 Hz simulation for Highland Fury.
 * Zero Three.js or DOM dependencies; all randomness flows from `SeededRng`.
 */
export class HighlandFurySim {
  readonly seed: number;
  readonly layout: CoastLayout;
  private readonly rng: SeededRng;

  elapsed = 0;
  beachElapsed = 0;
  chapter: Chapter = "farm_groom";
  over: "win" | "lose" | null = null;
  loseReason: LoseReason | null = null;

  centralHp: number = RULES.centralMaxHp;
  patchesRestored = 0;
  actionScore = 0;
  herdFairValue = 0;
  rivalScore: number = RULES.rivalStartingScore;
  hits = 0;
  mowersBonked = 0;
  rivalCrashes = 0;
  totalBrushes = 0;
  totalFeeds = 0;
  gullsChased = 0;
  /** Seconds remaining in the warm folk-weird grooming groove after brushing or feeding a cow. */
  groomingGrooveTimer = 0;
  /** Live Calm-focus bonus radius earned from brushed Highland cows with Calm-aura lineage perks. */
  activeCalmRadiusBonus = 0;

  tideZ: number = RULES.tideLowZ;
  tideLevel = 0;
  tideRising = false;
  gateOpen = false;

  introBrushed = 0;
  introFed = 0;
  private raidTimer = 0;
  private nextId = 1;
  private foodSpawnTimer = 2.0;
  private seedSpawnTimer = 3.2;
  private mowerSpawnTimer = 3.4;
  private nextExtraPatchIdx = 0;
  private nextSproutIdx = 0;
  private finalWaveSpawned = false;

  readonly player: PlayerState;
  readonly cows: CowState[] = [];
  readonly foods: FoodItem[] = [];
  readonly seeds: SeedPod[] = [];
  readonly patches: MeadowPatch[] = [];
  readonly obstacles: ObstacleState[] = [];
  readonly mowers: MowerState[] = [];
  readonly seagulls: SeagullState[] = [];
  readonly rivalFarmers: RivalFarmerState[] = [];
  readonly rivalBull: RivalBullState;

  private pendingEvents: SimEvent[] = [];

  constructor(seed = 1977) {
    this.seed = seed;
    this.layout = buildCoastLayout(seed);
    this.rng = new SeededRng(seed).fork("sim");

    this.player = {
      x: 0,
      z: RULES.farmMinZ + 2.4,
      vx: 0,
      vz: 0,
      yaw: 0,
      pitch: -0.06,
      hearts: RULES.maxHearts,
      anger: 0,
      calm: false,
      carryingFood: [],
      carryingSeeds: 0,
      dashTimer: 0,
      dashCooldown: 0,
      rageTimer: 0,
      rageCooldown: 0,
      brushCooldown: 0,
      brushSwingTimer: 0,
      tauntCooldown: 0,
      invulnTimer: 0,
      hopPhase: 0,
    };

    // Spawn Highland herd in the farmyard for the playable intro.
    for (const site of this.layout.farmCows) {
      const def = COWS[site.kind];
      this.cows.push({
        kind: site.kind,
        x: site.x,
        z: site.z,
        yaw: Math.PI + this.rng.range(-0.45, 0.45),
        hunger: 76,
        groomed: 0.08,
        friendliness: def.startingFriendliness,
        inheritedBonus: 0,
        lineageMultiplier: 1,
        feedBonusValue: 0,
        fairValue: def.baseValue,
        state: "graze",
        snortTimer: 0,
        happyTimer: 0,
        headTilt: this.rng.range(-0.14, 0.14),
        headTiltTarget: 0,
        tiltTimer: this.rng.range(1.2, 3.5),
        bobPhase: this.rng.range(0, Math.PI * 2),
        playerFeeds: 0,
        brushCount: 0,
        wanderX: site.x,
        wanderZ: site.z,
        wanderTimer: this.rng.range(1.5, 4.0),
      });
    }

    // Spawn farmyard & path forage.
    for (const f of this.layout.farmFood) {
      this.foods.push({ id: this.nextId++, kind: f.kind, x: f.x, z: f.z, age: 0, targetedByGullId: null });
    }
    for (const f of this.layout.pathFood) {
      this.foods.push({ id: this.nextId++, kind: f.kind, x: f.x, z: f.z, age: 0, targetedByGullId: null });
    }
    this.seeds.push({
      id: this.nextId++,
      x: this.layout.pathSeed.x,
      z: this.layout.pathSeed.z,
      vx: 0,
      vz: 0,
      age: 0,
      pickupLock: 0,
    });

    // Spawn beach obstacles, initial patches, and rivals (hidden during farmyard intro).
    for (const obs of this.layout.obstacles) {
      this.obstacles.push({ id: this.nextId++, kind: obs.kind, x: obs.x, z: obs.z, broken: false });
    }
    for (const pt of this.layout.initialPatches) {
      this.patches.push({ id: this.nextId++, x: pt.x, z: pt.z, state: "damaged", bloom: 0 });
    }

    for (const r of this.layout.rivalFarmers) {
      this.rivalFarmers.push({
        kind: r.kind,
        x: r.x,
        z: r.z,
        yaw: Math.PI,
        state: "hidden",
        carrying: null,
        aimTimer: 0,
        aimYaw: Math.PI,
        aimLocked: false,
        shotCooldown: this.rng.range(2.2, 4.4),
        blastFlashTimer: 0,
        blastYaw: Math.PI,
        bobPhase: this.rng.range(0, Math.PI * 2),
      });
    }

    const bullKind = RIVAL_BULL_KINDS[0]!;
    this.rivalBull = {
      kind: bullKind,
      x: this.layout.rivalBullSpawn.x,
      z: this.layout.rivalBullSpawn.z,
      yaw: Math.PI,
      state: "hidden",
      timer: 0,
      chargeDirX: 0,
      chargeDirZ: -1,
      targetX: 0,
      targetZ: 0,
      cooldown: 1.5,
      bobPhase: 0,
    };

    for (let i = 0; i < RULES.gullCount; i++) {
      this.seagulls.push({
        id: this.nextId++,
        x: -10 + i * 10,
        y: 5.5 + (i % 2) * 1.1,
        z: -24 + i * 3,
        yaw: 0,
        state: "patrol",
        targetFoodId: null,
        carriedFood: null,
        wingPhase: i * 1.8,
        fleeTimer: 0,
      });
    }

    this.recomputeLineageAndValues();
  }

  /** Total combined score (Herd Fair Value + restoration/combat action score). */
  get score(): number {
    return this.herdFairValue + this.actionScore;
  }

  get aliveCowsCount(): number {
    return this.cows.filter((c) => c.state !== "lost").length;
  }

  get brushedCowsCount(): number {
    return this.cows.filter((c) => c.state !== "lost" && c.groomed >= 0.45).length;
  }

  get departedCowsCount(): number {
    return this.cows.filter((c) => c.state === "departed").length;
  }

  get tideRemainingSec(): number {
    return Math.max(0, RULES.tideDeadlineSec - this.beachElapsed);
  }

  get dangerLevel(): number {
    if (this.over) return 0;
    const mowerThreat = Math.min(1, this.mowers.length * 0.28);
    const aiming = this.rivalFarmers.some((r) => r.state === "aim") ? 0.35 : 0;
    const bullThreat = this.rivalBull.state === "telegraph" || this.rivalBull.state === "charge" ? 0.38 : 0;
    const angerFactor = (this.player.anger / RULES.maxAnger) * 0.45;
    return clamp01(Math.max(mowerThreat + aiming * 0.5, bullThreat, angerFactor));
  }

  drainEvents(): SimEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  /** Skips directly to the beach pasture contest (useful for instant rematch or QA). */
  skipToBeach(): void {
    if (!CHAPTER_COPY[this.chapter].isIntro) return;
    this.enterBeachContest();
  }

  /** Computes the most useful contextual prompt near the player's crosshair. */
  getContextPrompt(): ContextPrompt {
    if (this.over) return { action: null, label: "" };
    const p = this.player;

    if (this.gateOpen && p.z <= RULES.gateZ + 6.5) {
      return { action: "gate", label: `Escort Highland herd through the North Gate (${this.departedCowsCount}/${RULES.minCowsToEscort})` };
    }

    const nearCow = this.findNearestTargetCow(RULES.brushRange);
    if (nearCow) {
      const def = COWS[nearCow.kind];
      if (nearCow.groomed < 0.95) {
        return {
          action: "brush",
          label: `[B / Right-Click] Brush ${def.name} (${Math.round(nearCow.groomed * 100)}% groomed · £${nearCow.fairValue})`,
        };
      }
      if (p.carryingFood.length > 0) {
        return { action: "feed", label: `[E] Feed ${def.name} (${FOODS[p.carryingFood[0]!].label})` };
      }
      return {
        action: "brush",
        label: `[B / Right-Click] Groom ${def.name} for extra lineage friendliness`,
      };
    }

    if (p.carryingSeeds > 0) {
      const nearPatch = this.patches.find(
        (pt) => pt.state === "damaged" && dist2(pt.x, pt.z, p.x, p.z) <= (RULES.plantRange + 1.2) ** 2,
      );
      if (nearPatch) {
        return { action: "plant", label: "[E] Plant Golden Seed Pod on scarred turf" };
      }
    }

    if (p.anger >= RULES.rageChargeCost && this.mowers.length > 0) {
      return {
        action: "rage",
        label:
          p.carryingSeeds > 0
            ? "[F / Click] Highland Rage Charge (drops held seeds! Hold Shift to calm)"
            : "[F / Click] Unleash Highland Rage Charge!",
      };
    }

    if (
      this.rivalBull.state === "prowl" &&
      dist2(this.rivalBull.x, this.rivalBull.z, p.x, p.z) <= RULES.tauntRange ** 2
    ) {
      return { action: "taunt", label: "[Q] Angry Bellow — lure Barnacle into a mower!" };
    }

    return { action: null, label: "" };
  }

  /** Advances the deterministic simulation by `dt` seconds. */
  step(dt: number, input: SimInput = {}): void {
    if (this.over) return;

    this.elapsed += dt;
    this.groomingGrooveTimer = Math.max(0, this.groomingGrooveTimer - dt);
    if (!CHAPTER_COPY[this.chapter].isIntro) {
      this.beachElapsed += dt;
    }

    this.updateTide();
    this.updatePlayer(dt, input);
    this.updateChapterTransitions(dt);
    this.updateForageAndSeeds(dt);
    this.updateCows(dt);
    this.updateSeagulls(dt);
    if (!CHAPTER_COPY[this.chapter].isIntro) {
      this.updateMowers(dt);
      this.updateRivalFarmers(dt);
      this.updateRivalBull(dt);
      this.updateContestProgression(dt);
    } else if (this.chapter === "farm_raid") {
      this.updateMowers(dt);
    }
    this.recomputeLineageAndValues();
    this.checkLoseConditions();
  }

  private emit(ev: SimEvent): void {
    this.pendingEvents.push(ev);
  }

  private updateTide(): void {
    const phase = (this.elapsed / RULES.tidePeriodSec) * Math.PI * 2 + this.layout.tidePhaseOffset;
    const wave = 0.5 - 0.5 * Math.cos(phase);
    const deadlinePress = CHAPTER_COPY[this.chapter].isIntro ? 0 : clamp01(this.beachElapsed / RULES.tideDeadlineSec);
    this.tideLevel = clamp01(wave * 0.65 + deadlinePress * 0.45);
    this.tideRising = Math.sin(phase) > 0;
    this.tideZ = RULES.tideLowZ - (RULES.tideLowZ - RULES.tideHighZ) * this.tideLevel;
  }

  private updatePlayer(dt: number, input: SimInput): void {
    const p = this.player;
    p.calm = Boolean(input.calm);

    if (typeof input.lookYaw === "number") {
      p.yaw = input.lookYaw;
    } else if (input.yawDelta) {
      p.yaw += input.yawDelta;
    }
    if (input.pitchDelta) {
      p.pitch = clamp(p.pitch + input.pitchDelta, -1.05, 0.72);
    }

    p.dashTimer = Math.max(0, p.dashTimer - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.rageTimer = Math.max(0, p.rageTimer - dt);
    p.rageCooldown = Math.max(0, p.rageCooldown - dt);
    p.brushCooldown = Math.max(0, p.brushCooldown - dt);
    p.brushSwingTimer = Math.max(0, p.brushSwingTimer - dt);
    p.tauntCooldown = Math.max(0, p.tauntCooldown - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);

    // Calm cooling (enhanced by brushed cows' Calm-aura lineage perks!) vs gentle passive decay.
    if (p.rageTimer <= 0) {
      const calmBoost = 1 + this.activeCalmRadiusBonus * 0.25;
      const decay = p.calm ? RULES.calmAngerDecayPerSec * calmBoost : RULES.passiveAngerDecayPerSec;
      p.anger = Math.max(0, p.anger - decay * dt);
    }

    // Movement vector (world-space override for bots, or camera-relative WASD).
    let mx = 0;
    let mz = 0;
    if (typeof input.worldMoveX === "number" || typeof input.worldMoveZ === "number") {
      mx = input.worldMoveX ?? 0;
      mz = input.worldMoveZ ?? 0;
    } else {
      const fwd = input.forward ?? 0;
      const str = input.strafe ?? 0;
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      const rx = -Math.cos(p.yaw);
      const rz = Math.sin(p.yaw);
      mx = fx * fwd + rx * str;
      mz = fz * fwd + rz * str;
    }
    const mLen = Math.hypot(mx, mz);
    if (mLen > 0.001) {
      mx /= mLen;
      mz /= mLen;
    }

    // Dodge-Dash (Space) — close dodge near mower/rival/shotgun builds Anger!
    if (input.dash && p.dashCooldown <= 0 && p.rageTimer <= 0) {
      p.dashTimer = RULES.dashDuration;
      p.dashCooldown = RULES.dashCooldown;
      const dirX = mLen > 0.01 ? mx : Math.sin(p.yaw);
      const dirZ = mLen > 0.01 ? mz : Math.cos(p.yaw);
      p.vx = dirX * RULES.dashSpeed;
      p.vz = dirZ * RULES.dashSpeed;
      const close = this.isNearThreat(p.x, p.z, RULES.closeDodgeRadius);
      if (close) {
        p.anger = Math.min(RULES.maxAnger, p.anger + RULES.closeDodgeAnger);
        this.actionScore += 6;
      }
      this.emit({ type: "dodge", close, x: p.x, z: p.z });
    }

    // Highland Rage Charge (F / Left Click) — blasts mowers/crates/gulls, scatters held seeds!
    if (input.charge && p.anger >= RULES.rageChargeCost && p.rageCooldown <= 0 && p.rageTimer <= 0) {
      p.anger = Math.max(0, p.anger - RULES.rageChargeCost);
      p.rageTimer = RULES.rageChargeDuration;
      p.rageCooldown = RULES.rageCooldown;
      const dirX = mLen > 0.01 ? mx : Math.sin(p.yaw);
      const dirZ = mLen > 0.01 ? mz : Math.cos(p.yaw);
      p.vx = dirX * RULES.rageChargeSpeed;
      p.vz = dirZ * RULES.rageChargeSpeed;

      // Trade-off: held seeds scatter onto the pasture unless calmed first!
      const dropped = p.carryingSeeds;
      if (dropped > 0) {
        p.carryingSeeds = 0;
        for (let i = 0; i < dropped; i++) {
          const ang = this.rng.range(0, Math.PI * 2);
          const spd = this.rng.range(3.2, 5.4);
          this.seeds.push({
            id: this.nextId++,
            x: p.x + Math.cos(ang) * 0.6,
            z: p.z + Math.sin(ang) * 0.6,
            vx: Math.cos(ang) * spd,
            vz: Math.sin(ang) * spd,
            age: 0,
            pickupLock: 0.75,
          });
        }
      }
      this.emit({ type: "rageCharge", droppedSeeds: dropped, x: p.x, z: p.z });
    }

    // Angry Bellow Taunt (Q) — provokes Rival Bull Barnacle & boosts Anger.
    if (input.taunt && p.tauntCooldown <= 0) {
      p.tauntCooldown = RULES.tauntCooldown;
      let provoked = false;
      if (
        this.rivalBull.state === "prowl" &&
        dist2(this.rivalBull.x, this.rivalBull.z, p.x, p.z) <= RULES.tauntRange ** 2
      ) {
        this.startBullTelegraph();
        provoked = true;
      }
      p.anger = Math.min(RULES.maxAnger, p.anger + RULES.tauntAngerGain);
      this.emit({ type: "taunt", provoked });
    }

    // Apply movement
    if (p.rageTimer > 0) {
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.hopPhase += dt * 18;
      this.resolveRageChargeImpacts();
    } else if (p.dashTimer > 0) {
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.hopPhase += dt * 14;
    } else {
      const speed = RULES.playerSpeed * (p.calm ? RULES.calmSpeedScale : 1);
      p.vx = mx * speed;
      p.vz = mz * speed;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      if (mLen > 0.05) p.hopPhase += dt * 9.5;
    }

    this.clampPlayerToZones();

    // Brushing (B / Right Click)
    if (input.brush && p.brushCooldown <= 0) {
      this.tryBrushCow();
    }

    // Feeding & Planting (E, or walk-up auto-feed / calm auto-plant)
    if (input.interact) {
      if (!this.tryFeedCow(RULES.feedRange)) {
        this.tryPlantPatch(RULES.plantRange + 0.9);
      }
    } else {
      // Generous walk-up auto-feed and calm auto-plant for tactile flow.
      this.tryFeedCow(2.35);
      if (p.carryingSeeds > 0 && p.rageTimer <= 0 && (p.calm || p.anger < 60)) {
        this.tryPlantPatch(RULES.plantRange);
      }
    }
  }

  private clampPlayerToZones(): void {
    const p = this.player;
    if (this.chapter === "farm_groom") {
      p.x = clamp(p.x, -RULES.farmHalfX + 1.0, RULES.farmHalfX - 1.0);
      p.z = clamp(p.z, RULES.farmMinZ + 1.0, RULES.farmMaxZ - 0.6);
    } else if (this.chapter === "farm_raid" || this.chapter === "coastal_path") {
      const halfX = p.z < RULES.farmMaxZ ? RULES.farmHalfX - 1.0 : p.z < RULES.pastureMinZ ? RULES.pathHalfX : RULES.beachHalfX - 1.0;
      p.x = clamp(p.x, -halfX, halfX);
      p.z = clamp(p.z, RULES.farmMinZ + 1.0, RULES.shoreMaxZ - 1.2);
    } else {
      p.x = clamp(p.x, -RULES.beachHalfX + 1.0, RULES.beachHalfX - 1.0);
      const minZ = this.gateOpen && Math.abs(p.x - RULES.gateX) <= RULES.gateHalfWidth ? RULES.gateZ - 2.2 : RULES.pastureMinZ + 0.5;
      p.z = clamp(p.z, minZ, RULES.shoreMaxZ - 1.0);
    }

    // Push gently around unbroken obstacles (unless Rage Charging through breakables).
    for (const obs of this.obstacles) {
      if (obs.broken) continue;
      const def = OBSTACLES[obs.kind];
      const minDist = def.radius + 0.55;
      const dx = p.x - obs.x;
      const dz = p.z - obs.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minDist) {
        if (p.rageTimer > 0 && def.breakable) continue;
        p.x = obs.x + (dx / d) * minDist;
        p.z = obs.z + (dz / d) * minDist;
      }
    }
  }

  private findNearestTargetCow(maxRange: number): CowState | null {
    const p = this.player;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    let best: CowState | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const c of this.cows) {
      if (c.state === "lost" || c.state === "departed") continue;
      const dx = c.x - p.x;
      const dz = c.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > maxRange) continue;
      const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      const score = d - dot * 0.9;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  private tryBrushCow(): boolean {
    const p = this.player;
    p.brushCooldown = RULES.brushCooldown;
    p.brushSwingTimer = 0.42;

    const cow = this.findNearestTargetCow(RULES.brushRange);
    if (!cow) return false;

    const def = COWS[cow.kind];
    cow.groomed = clamp01(cow.groomed + RULES.brushGroomStep);
    cow.friendliness = Math.min(RULES.maxFriendliness, cow.friendliness + RULES.brushFriendlinessGain);
    cow.brushCount++;
    cow.snortTimer = 0.85;
    cow.happyTimer = 1.6;
    cow.headTiltTarget = (cow.brushCount % 2 === 0 ? 1 : -1) * 0.28;
    this.totalBrushes++;
    if (this.chapter === "farm_groom") this.introBrushed++;

    this.actionScore += RULES.brushScoreBonus;
    this.groomingGrooveTimer = 4.6;
    this.recomputeLineageAndValues();
    this.emit({
      type: "brush",
      cowName: def.name,
      isCalf: def.generation >= 2 || def.scale < 0.9,
      groomed: cow.groomed,
      value: cow.fairValue,
      x: cow.x,
      z: cow.z,
      coatHex: def.coatHex,
    });
    this.emit({
      type: "snort",
      cowName: def.name,
      isCalf: def.generation >= 2 || def.scale < 0.9,
      x: cow.x,
      z: cow.z,
    });
    return true;
  }

  private tryFeedCow(range: number): boolean {
    const p = this.player;
    if (p.carryingFood.length === 0) return false;
    const cow = this.findNearestTargetCow(range);
    if (!cow) return false;

    const foodKind = p.carryingFood.shift()!;
    const foodDef = FOODS[foodKind];
    const cowDef = COWS[cow.kind];

    cow.hunger = Math.min(100, cow.hunger + foodDef.hungerRestore);
    cow.friendliness = Math.min(RULES.maxFriendliness, cow.friendliness + foodDef.friendlinessGain);
    const affinity = foodDef.washRisk ? cowDef.seaweedAffinity : 1;
    const bonus = Math.round(foodDef.fairBonus * affinity);
    cow.feedBonusValue += bonus;
    cow.playerFeeds++;
    cow.happyTimer = 1.4;
    this.totalFeeds++;
    if (this.chapter === "farm_groom") this.introFed++;
    this.actionScore += bonus;
    this.groomingGrooveTimer = Math.max(this.groomingGrooveTimer, 3.6);

    this.recomputeLineageAndValues();
    this.emit({
      type: "feed",
      cowName: cowDef.name,
      isCalf: cowDef.generation >= 2 || cowDef.scale < 0.9,
      bonus,
      x: cow.x,
      z: cow.z,
    });
    return true;
  }

  private tryPlantPatch(range: number): boolean {
    const p = this.player;
    if (p.carryingSeeds <= 0 || CHAPTER_COPY[this.chapter].isIntro) return false;

    let target: MeadowPatch | null = null;
    let bestD2 = range * range;
    for (const pt of this.patches) {
      if (pt.state !== "damaged") continue;
      const d2 = dist2(pt.x, pt.z, p.x, p.z);
      if (d2 <= bestD2) {
        bestD2 = d2;
        target = pt;
      }
    }
    if (!target) return false;

    p.carryingSeeds--;
    target.state = "restored";
    target.bloom = 0.05;
    this.patchesRestored++;
    this.centralHp = Math.min(RULES.centralMaxHp, this.centralHp + 9);
    this.actionScore += 20;

    // Restored coastal pasture sprouts fresh forage nearby!
    if (this.foods.length < RULES.maxBeachFoods) {
      this.foods.push({
        id: this.nextId++,
        kind: pickLandFoodKind(this.rng),
        x: clamp(target.x + this.rng.range(-1.4, 1.4), -RULES.beachHalfX + 2, RULES.beachHalfX - 2),
        z: clamp(target.z + this.rng.range(-1.2, 1.2), RULES.pastureMinZ + 1.5, RULES.dryMaxZ - 1),
        age: 0,
        targetedByGullId: null,
      });
    }

    // Reveal another scarred patch if we haven't reached the 8-patch restoration goal yet.
    const damagedCount = this.patches.filter((pt) => pt.state === "damaged").length;
    if (this.patchesRestored + damagedCount < RULES.patchesGoal) {
      this.spawnNextScarredPatch();
    }

    this.emit({ type: "plant", restored: this.patchesRestored, goal: RULES.patchesGoal, x: target.x, z: target.z });
    return true;
  }

  private spawnNextScarredPatch(): void {
    const slot = this.layout.extraPatchSlots[this.nextExtraPatchIdx % Math.max(1, this.layout.extraPatchSlots.length)];
    this.nextExtraPatchIdx++;
    if (slot) {
      this.patches.push({ id: this.nextId++, x: slot.x, z: slot.z, state: "damaged", bloom: 0 });
    }
  }

  private resolveRageChargeImpacts(): void {
    const p = this.player;
    const r2 = RULES.rageChargeRadius ** 2;

    for (let i = this.mowers.length - 1; i >= 0; i--) {
      const m = this.mowers[i]!;
      if (m.knockTimer > 0) continue;
      if (dist2(m.x, m.z, p.x, p.z) <= r2) {
        this.hitMower(i, p.vx, p.vz, 1);
      }
    }

    for (const obs of this.obstacles) {
      if (obs.broken) continue;
      const def = OBSTACLES[obs.kind];
      if (!def.breakable) continue;
      if (dist2(obs.x, obs.z, p.x, p.z) <= (RULES.rageChargeRadius + def.radius * 0.5) ** 2) {
        this.breakObstacle(obs);
      }
    }

    for (const g of this.seagulls) {
      if (dist2(g.x, g.z, p.x, p.z) <= (RULES.rageChargeRadius + 2.2) ** 2 && g.state !== "flee") {
        g.state = "flee";
        g.fleeTimer = 3.4;
        if (g.carriedFood) {
          this.foods.push({ id: this.nextId++, kind: g.carriedFood, x: g.x, z: g.z, age: 0, targetedByGullId: null });
          g.carriedFood = null;
        }
        this.gullsChased++;
        this.actionScore += 8;
        this.emit({ type: "gullChase", x: g.x, y: g.y, z: g.z });
      }
    }
  }

  private hitMower(index: number, impulseX: number, impulseZ: number, dmg: number): void {
    const m = this.mowers[index];
    if (!m) return;
    const def = MOWERS[m.kind];
    m.hp -= dmg;
    const len = Math.hypot(impulseX, impulseZ) || 1;
    m.vx = (impulseX / len) * 14;
    m.vz = (impulseZ / len) * 14;
    m.knockTimer = 0.42;
    m.stunTimer = 0.9;

    if (m.hp <= 0) {
      this.mowers.splice(index, 1);
      this.mowersBonked++;
      this.actionScore += def.scoreValue;
      for (let s = 0; s < def.seedDrops; s++) {
        this.spawnSeedAt(m.x + this.rng.range(-1.1, 1.1), m.z + this.rng.range(-1.1, 1.1));
      }
      this.emit({ type: "mowerBonk", destroyed: true, heavy: def.isHeavy, x: m.x, z: m.z });
    } else {
      this.emit({ type: "mowerBonk", destroyed: false, heavy: def.isHeavy, x: m.x, z: m.z });
    }
  }

  private breakObstacle(obs: ObstacleState): void {
    if (obs.broken) return;
    obs.broken = true;
    const def = OBSTACLES[obs.kind];
    this.actionScore += 12;
    for (let s = 0; s < def.seedDrops; s++) {
      this.spawnSeedAt(obs.x + this.rng.range(-1.2, 1.2), obs.z + this.rng.range(-1.2, 1.2));
    }
    for (let f = 0; f < def.foodDrops; f++) {
      this.foods.push({
        id: this.nextId++,
        kind: pickLandFoodKind(this.rng),
        x: obs.x + this.rng.range(-1.0, 1.0),
        z: obs.z + this.rng.range(-1.0, 1.0),
        age: 0,
        targetedByGullId: null,
      });
    }
    this.emit({ type: "crateBreak", x: obs.x, z: obs.z });
  }

  private spawnSeedAt(x: number, z: number): void {
    if (this.seeds.length >= RULES.maxBeachSeeds + 4) return;
    this.seeds.push({
      id: this.nextId++,
      x: clamp(x, -RULES.beachHalfX + 1.8, RULES.beachHalfX - 1.8),
      z: clamp(z, RULES.pastureMinZ + 1.6, RULES.dryMaxZ - 1.0),
      vx: this.rng.range(-2.2, 2.2),
      vz: this.rng.range(-2.2, 2.2),
      age: 0,
      pickupLock: 0.25,
    });
  }

  private updateChapterTransitions(dt: number): void {
    if (this.chapter === "farm_groom") {
      if (this.introBrushed >= 1 && this.introFed >= 1) {
        this.chapter = "farm_raid";
        this.raidTimer = 0;
        // Spawn one rogue Robo-Trimmer buzzing near the open farm gate!
        const trimmerKind = MOWER_KINDS.find((k) => !MOWERS[k].isHeavy) ?? MOWER_KINDS[0]!;
        this.mowers.push({
          id: this.nextId++,
          kind: trimmerKind,
          x: 0.5,
          z: RULES.farmMaxZ + 4.2,
          vx: 0,
          vz: 0,
          yaw: Math.PI,
          hp: MOWERS[trimmerKind].maxHp,
          spinPhase: 0,
          stunTimer: 0,
          knockTimer: 0,
          targetPatchId: null,
          shredCooldown: 0,
        });
        this.emit({ type: "chapter", chapter: "farm_raid" });
      }
      return;
    }

    if (this.chapter === "farm_raid") {
      this.raidTimer += dt;
      if (this.raidTimer >= 2.2 || this.player.z >= RULES.farmMaxZ - 0.5) {
        this.chapter = "coastal_path";
        this.mowers.length = 0;
        this.emit({ type: "chapter", chapter: "coastal_path" });
      }
      return;
    }

    if (this.chapter === "coastal_path") {
      if (this.player.z >= RULES.pastureMinZ + 0.2) {
        this.enterBeachContest();
      }
    }
  }

  private enterBeachContest(): void {
    this.chapter = "beach_contest";
    this.mowers.length = 0;

    // Position player cleanly at the north ridge of the coastal beach pasture facing south.
    this.player.x = clamp(this.player.x, -4.5, 4.5);
    this.player.z = RULES.pastureMinZ + 1.8;
    this.player.yaw = 0;

    // Bring the Highland herd onto their coastal pasture homes with all grooming/lineage preserved!
    for (let i = 0; i < this.cows.length; i++) {
      const cow = this.cows[i]!;
      const site = this.layout.beachCows[i]!;
      cow.x = site.x;
      cow.z = site.z;
      cow.wanderX = site.x;
      cow.wanderZ = site.z;
      cow.state = "graze";
    }

    // Clear farmyard food and populate the coastal beach pasture & seeds.
    this.foods.length = 0;
    for (const f of this.layout.initialFood) {
      this.foods.push({ id: this.nextId++, kind: f.kind, x: f.x, z: f.z, age: 0, targetedByGullId: null });
    }
    this.seeds.length = 0;
    for (const s of this.layout.initialSeeds) {
      this.seeds.push({ id: this.nextId++, x: s.x, z: s.z, vx: 0, vz: 0, age: 0, pickupLock: 0 });
    }

    // Wake up Rival Farmers & Rival Bull Barnacle.
    for (const r of this.rivalFarmers) {
      r.state = "forage";
    }
    this.rivalBull.state = "prowl";

    // Spawn the first Robo-Trimmer on the eastern rim so immediate action is visible!
    this.spawnMower(false);
    this.emit({ type: "chapter", chapter: "beach_contest" });
  }

  private updateForageAndSeeds(dt: number): void {
    const p = this.player;
    const pickupR = RULES.pickupRadius + (p.calm ? RULES.calmPickupBonus + this.activeCalmRadiusBonus : 0);
    const pickupR2 = pickupR * pickupR;

    // Update food items (pickup + tide wash away).
    for (let i = this.foods.length - 1; i >= 0; i--) {
      const f = this.foods[i]!;
      f.age += dt;
      if (FOODS[f.kind].washRisk && f.z >= this.tideZ && !CHAPTER_COPY[this.chapter].isIntro) {
        this.foods.splice(i, 1);
        continue;
      }
      if (p.carryingFood.length < RULES.maxCarryFood && dist2(f.x, f.z, p.x, p.z) <= pickupR2) {
        p.carryingFood.push(f.kind);
        this.foods.splice(i, 1);
        this.emit({ type: "pickupFood" });
      }
    }

    // Update golden seed pods.
    for (let i = this.seeds.length - 1; i >= 0; i--) {
      const s = this.seeds[i]!;
      s.age += dt;
      s.pickupLock = Math.max(0, s.pickupLock - dt);
      if (Math.hypot(s.vx, s.vz) > 0.05) {
        s.x = clamp(s.x + s.vx * dt, -RULES.beachHalfX + 1.5, RULES.beachHalfX - 1.5);
        s.z = clamp(s.z + s.vz * dt, RULES.pastureMinZ + 1.2, RULES.dryMaxZ - 0.8);
        s.vx *= Math.max(0, 1 - 5.5 * dt);
        s.vz *= Math.max(0, 1 - 5.5 * dt);
      }
      if (s.pickupLock <= 0 && p.carryingSeeds < RULES.maxCarrySeeds && dist2(s.x, s.z, p.x, p.z) <= pickupR2) {
        p.carryingSeeds++;
        this.seeds.splice(i, 1);
        this.emit({ type: "pickupSeed" });
      }
    }

    // Animate restored patch bloom.
    for (const pt of this.patches) {
      if (pt.state === "restored" && pt.bloom < 1) {
        pt.bloom = Math.min(1, pt.bloom + dt * 2.2);
      }
    }

    if (CHAPTER_COPY[this.chapter].isIntro) return;

    // Periodic coastal forage spawner.
    this.foodSpawnTimer -= dt;
    if (this.foodSpawnTimer <= 0) {
      this.foodSpawnTimer = RULES.foodSpawnInterval;
      if (this.foods.length < RULES.maxBeachFoods) {
        const useTide = this.rng.next() < 0.44;
        const kind = useTide ? pickTideFoodKind(this.rng) : pickLandFoodKind(this.rng);
        const pt = pickForagePoint(this.rng, FOODS[kind].zone);
        this.foods.push({ id: this.nextId++, kind, x: pt.x, z: pt.z, age: 0, targetedByGullId: null });
      }
    }

    // Periodic golden seed pod spawner.
    this.seedSpawnTimer -= dt;
    if (this.seedSpawnTimer <= 0) {
      this.seedSpawnTimer = RULES.seedSpawnInterval;
      if (this.seeds.length < RULES.maxBeachSeeds && this.patchesRestored < RULES.patchesGoal) {
        const spot = this.layout.sproutSpots[this.nextSproutIdx % this.layout.sproutSpots.length]!;
        this.nextSproutIdx++;
        this.seeds.push({
          id: this.nextId++,
          x: spot.x + this.rng.range(-0.9, 0.9),
          z: spot.z + this.rng.range(-0.8, 0.8),
          vx: 0,
          vz: 0,
          age: 0,
          pickupLock: 0,
        });
      }
    }
  }

  private updateCows(dt: number): void {
    const p = this.player;
    const isIntro = CHAPTER_COPY[this.chapter].isIntro;

    for (const cow of this.cows) {
      if (cow.state === "lost" || cow.state === "departed") continue;
      const def = COWS[cow.kind];

      cow.snortTimer = Math.max(0, cow.snortTimer - dt);
      cow.happyTimer = Math.max(0, cow.happyTimer - dt);
      cow.tiltTimer -= dt;
      if (cow.tiltTimer <= 0) {
        cow.tiltTimer = this.rng.range(1.6, 4.2);
        // Deadpan eccentric Highland head-tilt!
        cow.headTiltTarget = this.rng.range(-0.24, 0.24);
      }
      cow.headTilt += (cow.headTiltTarget - cow.headTilt) * Math.min(1, dt * 4.5);

      if (!isIntro) {
        cow.hunger = Math.max(0, cow.hunger - RULES.hungerDecayPerSec * dt);
        cow.groomed = Math.max(0.08, cow.groomed - RULES.groomDecayPerSec * dt);
        if (cow.hunger <= RULES.starveWanderLimit) {
          cow.state = "lost";
          continue;
        }
      }

      // Intro raid/path: cows trot southward down the coastal path ahead of player.
      if (this.chapter === "farm_raid" || this.chapter === "coastal_path") {
        const targetX = clamp(def.homeX * 0.45, -RULES.pathHalfX + 1.2, RULES.pathHalfX - 1.2);
        const targetZ = Math.min(RULES.pastureMinZ + 1.5, Math.max(p.z + 3.2, -23));
        this.steerCow(cow, targetX, targetZ, def.speed * 1.15, dt);
        continue;
      }

      // North gate open: friendly herd follows player toward the Fair Truck!
      if (this.gateOpen) {
        cow.state = "escort";
        const followPlayer = p.z < cow.z + 4.5 && dist2(p.x, p.z, cow.x, cow.z) < 15 * 15;
        const tx = followPlayer ? p.x * 0.45 + RULES.gateX * 0.55 : RULES.gateX;
        const tz = followPlayer ? Math.min(p.z - 1.2, RULES.gateZ + 0.5) : RULES.gateZ + 0.5;
        this.steerCow(cow, tx, tz, def.speed * 1.25, dt);

        if (cow.z <= RULES.gateZ + 2.2 && Math.abs(cow.x - RULES.gateX) <= RULES.gateEscortRadius) {
          cow.state = "departed";
        }
        continue;
      }

      // Check for nearby swooping seagulls to chase defensively!
      const chaseR = RULES.cowGullChaseRadius + def.gullChaseBonus;
      let chasedGull: SeagullState | null = null;
      for (const g of this.seagulls) {
        if (g.state === "swoop" && dist2(g.x, g.z, cow.x, cow.z) <= chaseR * chaseR) {
          chasedGull = g;
          break;
        }
      }

      if (chasedGull) {
        cow.state = "chasing";
        this.steerCow(cow, chasedGull.x, chasedGull.z, def.speed * 1.35, dt);
        if (dist2(chasedGull.x, chasedGull.z, cow.x, cow.z) <= 2.4 * 2.4) {
          chasedGull.state = "flee";
          chasedGull.fleeTimer = 3.6;
          chasedGull.targetFoodId = null;
          this.gullsChased++;
          this.actionScore += 10;
          this.emit({ type: "gullChase", x: chasedGull.x, y: chasedGull.y, z: chasedGull.z });
        }
      } else {
        cow.state = "graze";
        cow.wanderTimer -= dt;
        if (cow.wanderTimer <= 0 || dist2(cow.x, cow.z, cow.wanderX, cow.wanderZ) < 0.8) {
          cow.wanderTimer = this.rng.range(2.6, 5.4);
          if (isIntro) {
            cow.wanderX = clamp(def.farmHomeX + this.rng.range(-2.0, 2.0), -RULES.farmHalfX + 2, RULES.farmHalfX - 2);
            cow.wanderZ = clamp(def.farmHomeZ + this.rng.range(-1.6, 1.6), RULES.farmMinZ + 3, RULES.farmMaxZ - 2);
          } else {
            cow.wanderX = clamp(def.homeX + this.rng.range(-4.2, 4.2), -RULES.beachHalfX + 2.5, RULES.beachHalfX - 2.5);
            cow.wanderZ = clamp(def.homeZ + this.rng.range(-3.0, 3.2), RULES.pastureMinZ + 2.0, RULES.dryMaxZ - 1.4);
          }
        }
        this.steerCow(cow, cow.wanderX, cow.wanderZ, def.speed * 0.55, dt);
      }
    }
  }

  private steerCow(cow: CowState, tx: number, tz: number, speed: number, dt: number): void {
    const dx = tx - cow.x;
    const dz = tz - cow.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.25) return;
    const step = Math.min(d, speed * dt);
    cow.x += (dx / d) * step;
    cow.z += (dz / d) * step;
    cow.yaw = angleLerp(cow.yaw, Math.atan2(dx, dz), dt * 6);
    cow.bobPhase += dt * (4.5 + speed * 1.1);
  }

  private updateSeagulls(dt: number): void {
    for (const g of this.seagulls) {
      g.wingPhase += dt * (g.state === "flee" ? 15 : 10);

      if (g.state === "flee") {
        g.fleeTimer -= dt;
        g.y = Math.min(7.5, g.y + dt * 3.5);
        g.x += Math.sin(g.yaw) * RULES.gullSpeed * 1.3 * dt;
        g.z += Math.cos(g.yaw) * RULES.gullSpeed * 1.3 * dt;
        if (g.fleeTimer <= 0) {
          g.state = "patrol";
          g.x = clamp(g.x, -RULES.beachHalfX, RULES.beachHalfX);
          g.z = clamp(g.z, RULES.pastureMinZ, RULES.dryMaxZ);
        }
        continue;
      }

      if (this.chapter === "farm_groom") {
        g.x = Math.cos(this.elapsed * 0.7 + g.id) * 10;
        g.z = -31 + Math.sin(this.elapsed * 0.6 + g.id) * 4;
        g.y = 6.2;
        g.yaw = Math.atan2(-Math.sin(this.elapsed * 0.7 + g.id), Math.cos(this.elapsed * 0.6 + g.id));
        continue;
      }

      if (g.state === "patrol") {
        const orbitZ = CHAPTER_COPY[this.chapter].isIntro ? -26 : -2;
        const tx = Math.cos(this.elapsed * 0.55 + g.id * 2.1) * 12.5;
        const tz = orbitZ + Math.sin(this.elapsed * 0.45 + g.id * 1.7) * 7.5;
        const dx = tx - g.x;
        const dz = tz - g.z;
        const d = Math.hypot(dx, dz) || 1;
        g.x += (dx / d) * RULES.gullSpeed * 0.7 * dt;
        g.z += (dz / d) * RULES.gullSpeed * 0.7 * dt;
        g.y += (5.4 - g.y) * Math.min(1, dt * 2.5);
        g.yaw = Math.atan2(dx, dz);

        // Pick unattended food to raid!
        if (!CHAPTER_COPY[this.chapter].isIntro && this.foods.length > 2) {
          const target = this.foods.find((f) => f.age > 2.2 && f.targetedByGullId === null);
          if (target) {
            target.targetedByGullId = g.id;
            g.targetFoodId = target.id;
            g.state = "swoop";
          }
        }
        continue;
      }

      if (g.state === "swoop") {
        const foodIdx = this.foods.findIndex((f) => f.id === g.targetFoodId);
        if (foodIdx < 0) {
          g.targetFoodId = null;
          g.state = "patrol";
          continue;
        }
        const f = this.foods[foodIdx]!;
        const dx = f.x - g.x;
        const dz = f.z - g.z;
        const d = Math.hypot(dx, dz) || 1;
        g.x += (dx / d) * RULES.gullSpeed * dt;
        g.z += (dz / d) * RULES.gullSpeed * dt;
        g.y += (Math.max(0.85, Math.min(4.5, d * 0.45)) - g.y) * Math.min(1, dt * 4);
        g.yaw = Math.atan2(dx, dz);

        if (d < 0.85) {
          g.carriedFood = f.kind;
          this.foods.splice(foodIdx, 1);
          g.targetFoodId = null;
          g.state = "flee";
          g.fleeTimer = 3.2;
          // Witnessing a gull steal cow feed builds a touch of Highland Anger!
          this.player.anger = Math.min(RULES.maxAnger, this.player.anger + 8);
        }
      }
    }
  }

  private spawnMower(heavy: boolean): void {
    const kind: MowerKind =
      MOWER_KINDS.find((k) => MOWERS[k].isHeavy === heavy) ?? MOWER_KINDS[0]!;
    const def = MOWERS[kind];
    const side = this.rng.next() < 0.5 ? -1 : 1;
    const x = side * (RULES.beachHalfX - 1.2);
    const z = this.rng.range(RULES.pastureMinZ + 2.5, RULES.pastureMaxZ + 1.5);
    this.mowers.push({
      id: this.nextId++,
      kind,
      x,
      z,
      vx: 0,
      vz: 0,
      yaw: side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5,
      hp: def.maxHp,
      spinPhase: 0,
      stunTimer: 0,
      knockTimer: 0,
      targetPatchId: null,
      shredCooldown: 0,
    });
  }

  private updateMowers(dt: number): void {
    if (this.chapter === "beach_contest") {
      this.mowerSpawnTimer -= dt;
      if (this.mowerSpawnTimer <= 0) {
        this.mowerSpawnTimer = Math.max(7.8, RULES.mowerSpawnInterval - this.patchesRestored * 0.35);
        if (this.mowers.length < RULES.maxActiveMowers) {
          this.spawnMower(false);
        }
      }
    }

    const p = this.player;
    for (const m of this.mowers) {
      const def = MOWERS[m.kind];
      m.spinPhase += dt * (def.isHeavy ? 11 : 16);
      m.stunTimer = Math.max(0, m.stunTimer - dt);
      m.shredCooldown = Math.max(0, m.shredCooldown - dt);

      if (m.knockTimer > 0) {
        m.knockTimer = Math.max(0, m.knockTimer - dt);
        m.x = clamp(m.x + m.vx * dt, -RULES.beachHalfX + 1, RULES.beachHalfX - 1);
        m.z = clamp(m.z + m.vz * dt, RULES.pastureMinZ + 1, RULES.shoreMaxZ - 2);
        m.vx *= Math.max(0, 1 - 4 * dt);
        m.vz *= Math.max(0, 1 - 4 * dt);
        continue;
      }

      if (m.stunTimer > 0) continue;

      if (this.chapter === "farm_raid") {
        m.x = Math.sin(this.elapsed * 3.5) * 2.2;
        m.yaw = Math.cos(this.elapsed * 3.5) > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        continue;
      }

      // Steer toward Central Coastal Pasture!
      const dx = RULES.centralX - m.x;
      const dz = RULES.centralZ - m.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > RULES.centralRadius + def.radius * 0.6) {
        m.x += (dx / d) * def.speed * dt;
        m.z += (dz / d) * def.speed * dt;
        m.yaw = angleLerp(m.yaw, Math.atan2(dx, dz), dt * 6);
      } else {
        // Shredding the Central Pasture!
        this.centralHp = Math.max(0, this.centralHp - def.pastureDps * dt);
        if (m.shredCooldown <= 0) {
          m.shredCooldown = 2.4;
          p.anger = Math.min(RULES.maxAnger, p.anger + RULES.witnessShredAnger);
        }
      }

      // Contact with player (if not dashing/raging/invulnerable)
      if (
        p.rageTimer <= 0 &&
        p.dashTimer <= 0 &&
        p.invulnTimer <= 0 &&
        dist2(m.x, m.z, p.x, p.z) <= (def.radius + 0.52) ** 2
      ) {
        this.damagePlayer(p.x - m.x, p.z - m.z);
      }
    }
  }

  private updateRivalFarmers(dt: number): void {
    const p = this.player;
    for (const r of this.rivalFarmers) {
      if (r.state === "hidden") continue;
      const def = RIVAL_FARMERS[r.kind];
      r.shotCooldown = Math.max(0, r.shotCooldown - dt);
      r.blastFlashTimer = Math.max(0, r.blastFlashTimer - dt);

      if (r.state === "aim") {
        r.aimTimer -= dt;
        // Track player during first 55% of telegraph, then lock angle so player can cleanly dodge!
        if (r.aimTimer > def.aimDuration * 0.45) {
          r.aimYaw = Math.atan2(p.x - r.x, p.z - r.z);
          r.yaw = r.aimYaw;
        } else {
          r.aimLocked = true;
        }

        if (r.aimTimer <= 0) {
          r.state = "forage";
          r.shotCooldown = def.shotCooldown;
          r.blastFlashTimer = 0.28;
          r.blastYaw = r.aimYaw;
          this.emit({ type: "shotgunBlast", x: r.x, z: r.z, yaw: r.aimYaw });

          // Check stylized non-graphic knockback cone hit!
          const dx = p.x - r.x;
          const dz = p.z - r.z;
          const d = Math.hypot(dx, dz);
          if (d <= def.shotRange) {
            const angToPlayer = Math.atan2(dx, dz);
            const diff = Math.abs(((angToPlayer - r.aimYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
            if (diff <= def.shotHalfAngle) {
              if (p.dashTimer > 0 || p.rageTimer > 0) {
                // Clean dodge! Reward Anger!
                p.anger = Math.min(RULES.maxAnger, p.anger + RULES.closeDodgeAnger);
              } else if (p.invulnTimer <= 0) {
                this.damagePlayer(Math.sin(r.aimYaw), Math.cos(r.aimYaw));
              }
            }
          }
        }
        continue;
      }

      // Forage state: patrol beach, collect unattended food for Rival Fair Score, or telegraph shotgun if player is close!
      const dp2 = dist2(r.x, r.z, p.x, p.z);
      if (r.shotCooldown <= 0 && dp2 <= (def.shotRange - 0.6) ** 2 && !this.gateOpen) {
        r.state = "aim";
        r.aimTimer = def.aimDuration;
        r.aimLocked = false;
        r.aimYaw = Math.atan2(p.x - r.x, p.z - r.z);
        r.yaw = r.aimYaw;
        this.emit({ type: "shotgunWarn", rivalName: def.name });
        continue;
      }

      // Move toward nearest food on the dry/tide beach (leave farmyard/central pasture mostly to player).
      let targetX = def.spawnX * 0.7;
      let targetZ = def.spawnZ;
      let targetFoodIdx = -1;
      let bestD2 = 16 * 16;
      for (let i = 0; i < this.foods.length; i++) {
        const f = this.foods[i]!;
        const d2 = dist2(f.x, f.z, r.x, r.z);
        if (d2 < bestD2) {
          bestD2 = d2;
          targetX = f.x;
          targetZ = f.z;
          targetFoodIdx = i;
        }
      }

      const dx = targetX - r.x;
      const dz = targetZ - r.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        r.x = clamp(r.x + (dx / d) * def.speed * dt, -RULES.beachHalfX + 1.5, RULES.beachHalfX - 1.5);
        r.z = clamp(r.z + (dz / d) * def.speed * dt, RULES.pastureMinZ + 2.5, RULES.shoreMaxZ - 2.0);
        r.yaw = angleLerp(r.yaw, Math.atan2(dx, dz), dt * 6);
        r.bobPhase += dt * 7;
      }

      if (targetFoodIdx >= 0 && d < 1.15) {
        this.foods.splice(targetFoodIdx, 1);
        this.rivalScore += def.fairPointsPerFeed;
      }
    }
  }

  private startBullTelegraph(): void {
    const b = this.rivalBull;
    const def = RIVAL_BULLS[b.kind];
    const p = this.player;
    const dx = p.x - b.x;
    const dz = p.z - b.z;
    const d = Math.hypot(dx, dz) || 1;
    b.state = "telegraph";
    b.timer = def.telegraphTime;
    b.chargeDirX = dx / d;
    b.chargeDirZ = dz / d;
    b.yaw = Math.atan2(b.chargeDirX, b.chargeDirZ);
    const chargeLen = def.chargeSpeed * def.chargeTime;
    b.targetX = clamp(b.x + b.chargeDirX * chargeLen, -RULES.beachHalfX + 1.2, RULES.beachHalfX - 1.2);
    b.targetZ = clamp(b.z + b.chargeDirZ * chargeLen, RULES.pastureMinZ + 1.2, RULES.shoreMaxZ - 1.6);
  }

  private updateRivalBull(dt: number): void {
    const b = this.rivalBull;
    if (b.state === "hidden") return;
    const def = RIVAL_BULLS[b.kind];
    const p = this.player;

    b.cooldown = Math.max(0, b.cooldown - dt);

    if (b.state === "dizzy") {
      b.timer -= dt;
      b.bobPhase += dt * 10;
      if (b.timer <= 0) {
        b.state = "prowl";
        b.cooldown = 2.0;
      }
      return;
    }

    if (b.state === "telegraph") {
      b.timer -= dt;
      b.bobPhase += dt * 14;
      if (b.timer <= 0) {
        b.state = "charge";
        b.timer = def.chargeTime;
      }
      return;
    }

    if (b.state === "charge") {
      b.timer -= dt;
      b.bobPhase += dt * 18;
      b.x = clamp(b.x + b.chargeDirX * def.chargeSpeed * dt, -RULES.beachHalfX + 1.2, RULES.beachHalfX - 1.2);
      b.z = clamp(b.z + b.chargeDirZ * def.chargeSpeed * dt, RULES.pastureMinZ + 1.2, RULES.shoreMaxZ - 1.6);

      // Friendly-fire crash into Robotic Mowers!
      for (let i = this.mowers.length - 1; i >= 0; i--) {
        const m = this.mowers[i]!;
        const mDef = MOWERS[m.kind];
        if (dist2(b.x, b.z, m.x, m.z) <= (def.radius + mDef.radius + 0.35) ** 2) {
          this.hitMower(i, b.chargeDirX, b.chargeDirZ, 2);
          this.rivalCrashes++;
          this.actionScore += def.crashBonusScore;
          for (let s = 0; s < def.crashSeedDrops; s++) {
            this.spawnSeedAt(b.x + this.rng.range(-1.4, 1.4), b.z + this.rng.range(-1.4, 1.4));
          }
          b.state = "dizzy";
          b.timer = def.dizzyTime;
          this.emit({ type: "rivalCrash", bonus: def.crashBonusScore, x: b.x, z: b.z });
          return;
        }
      }

      // Friendly-fire smash into breakable Mulch Crates!
      for (const obs of this.obstacles) {
        if (obs.broken) continue;
        const oDef = OBSTACLES[obs.kind];
        if (dist2(b.x, b.z, obs.x, obs.z) <= (def.radius + oDef.radius) ** 2) {
          if (oDef.breakable) this.breakObstacle(obs);
          b.state = "dizzy";
          b.timer = def.dizzyTime * 0.7;
          return;
        }
      }

      // Hit player if not dodging/raging
      if (
        p.dashTimer <= 0 &&
        p.rageTimer <= 0 &&
        p.invulnTimer <= 0 &&
        dist2(b.x, b.z, p.x, p.z) <= (def.radius + 0.55) ** 2
      ) {
        this.damagePlayer(b.chargeDirX, b.chargeDirZ);
        b.state = "dizzy";
        b.timer = 1.4;
        return;
      }

      if (b.timer <= 0) {
        b.state = "prowl";
        b.cooldown = 2.4;
      }
      return;
    }

    // Prowl state: circle around mid-pasture and provoke if player gets very close.
    const orbitX = Math.cos(this.elapsed * 0.45) * 8.5;
    const orbitZ = 1.5 + Math.sin(this.elapsed * 0.35) * 4.5;
    const dx = orbitX - b.x;
    const dz = orbitZ - b.z;
    const d = Math.hypot(dx, dz) || 1;
    b.x += (dx / d) * def.prowlSpeed * dt;
    b.z += (dz / d) * def.prowlSpeed * dt;
    b.yaw = angleLerp(b.yaw, Math.atan2(dx, dz), dt * 5);
    b.bobPhase += dt * 6;

    if (b.cooldown <= 0 && dist2(b.x, b.z, p.x, p.z) <= 5.2 * 5.2 && !this.gateOpen) {
      this.startBullTelegraph();
    }
  }

  private damagePlayer(knockX: number, knockZ: number): void {
    const p = this.player;
    p.hearts = Math.max(0, p.hearts - 1);
    p.invulnTimer = RULES.invulnOnHit;
    p.anger = Math.min(RULES.maxAnger, p.anger + RULES.hitAngerGain);
    this.hits++;
    const len = Math.hypot(knockX, knockZ) || 1;
    p.x += (knockX / len) * 1.4;
    p.z += (knockZ / len) * 1.4;
    this.clampPlayerToZones();
    this.emit({ type: "hurt", heartsLeft: p.hearts });
  }

  private isNearThreat(x: number, z: number, radius: number): boolean {
    const r2 = radius * radius;
    for (const m of this.mowers) {
      if (dist2(m.x, m.z, x, z) <= r2) return true;
    }
    if (this.rivalBull.state === "telegraph" || this.rivalBull.state === "charge") {
      if (dist2(this.rivalBull.x, this.rivalBull.z, x, z) <= (radius + 2.0) ** 2) return true;
    }
    for (const r of this.rivalFarmers) {
      if (r.state === "aim" && dist2(r.x, r.z, x, z) <= (RIVAL_FARMERS[r.kind].shotRange + 0.5) ** 2) return true;
    }
    return false;
  }

  private updateContestProgression(_dt: number): void {
    if (this.chapter === "beach_contest") {
      const patchesDone = this.patchesRestored >= RULES.patchesGoal;
      const fairReady =
        this.herdFairValue > this.rivalScore &&
        this.herdFairValue >= RULES.minFairValueGoal &&
        this.brushedCowsCount >= RULES.minBrushedCowsGoal;

      if (patchesDone && fairReady && !this.finalWaveSpawned) {
        this.finalWaveSpawned = true;
        this.chapter = "final_wave";
        this.centralHp = Math.min(RULES.centralMaxHp, this.centralHp + 20);
        this.player.anger = Math.min(RULES.maxAnger, this.player.anger + RULES.rageChargeCost);
        for (let i = 0; i < RULES.finalWaveMulchers; i++) this.spawnMower(true);
        for (let i = 0; i < RULES.finalWaveTrimmers; i++) this.spawnMower(false);
        this.emit({ type: "finalWave" });
        this.emit({ type: "chapter", chapter: "final_wave" });
      }
      return;
    }

    if (this.chapter === "final_wave") {
      if (this.mowers.length === 0) {
        this.gateOpen = true;
        this.chapter = "gate_open";
        this.emit({ type: "gateOpen" });
        this.emit({ type: "chapter", chapter: "gate_open" });
      }
      return;
    }

    if (this.chapter === "gate_open") {
      if (this.departedCowsCount >= RULES.minCowsToEscort) {
        this.over = "win";
        this.chapter = "ending";
        this.actionScore += 100 + Math.round(this.tideRemainingSec * 0.6);
        this.emit({ type: "win", fairValue: this.herdFairValue, score: this.score });
      }
    }
  }

  /** Computes cross-generation Gen 1 -> Gen 2 -> Gen 3 Highland lineage multipliers, perks & Fair values. */
  private recomputeLineageAndValues(): void {
    const byKind = new Map<CowKind, CowState>();
    for (const c of this.cows) byKind.set(c.kind, c);

    let totalFair = 0;
    let calmBonus = 0;

    // Topological generation order (Gen 1 founders -> Gen 2 calves -> Gen 3 grand-calf)
    for (const gen of [1, 2, 3] as const) {
      for (const c of this.cows) {
        const def = COWS[c.kind];
        if (def.generation !== gen) continue;
        if (c.state === "lost") {
          c.inheritedBonus = 0;
          c.lineageMultiplier = 1;
          c.fairValue = 0;
          continue;
        }

        if (c.groomed >= 0.45) {
          calmBonus += def.calmRadiusBonus;
        }

        if (def.parents.length === 0) {
          c.inheritedBonus = 0;
          c.lineageMultiplier = Number(def.fairPerkMultiplier.toFixed(2));
          const groomMult = 1 + c.groomed * 0.78 + (c.friendliness / 100) * 0.85;
          c.fairValue = Math.round((def.baseValue + c.feedBonusValue) * groomMult * def.fairPerkMultiplier);
          totalFair += c.fairValue;
        } else {
          let parentScoreSum = 0;
          let parentCount = 0;
          for (const pid of def.parents) {
            const parent = byKind.get(pid as CowKind);
            if (parent && parent.state !== "lost") {
              // Include parent's own inheritedBonus so Gen 1 grooming cascades cleanly through Gen 2 into Gen 3!
              parentScoreSum += Math.min(100, parent.friendliness + parent.inheritedBonus * 0.65) + parent.groomed * 28;
              parentCount++;
            }
          }
          const parentAvg = parentCount > 0 ? Math.min(100, parentScoreSum / parentCount) : 0;
          c.inheritedBonus = Math.round(parentAvg * def.lineageInheritance * 0.46);
          const rawMult = (1 + (parentAvg / 100) * def.lineageInheritance) * def.fairPerkMultiplier;
          c.lineageMultiplier = Number(rawMult.toFixed(2));
          const effectiveFriendliness = Math.min(100, c.friendliness + c.inheritedBonus);
          const groomMult = 1 + c.groomed * 0.78 + (effectiveFriendliness / 100) * 0.85;
          c.fairValue = Math.round((def.baseValue + c.feedBonusValue) * groomMult * c.lineageMultiplier);
          totalFair += c.fairValue;
        }
      }
    }

    this.activeCalmRadiusBonus = Number(calmBonus.toFixed(2));
    this.herdFairValue = totalFair;
  }

  private checkLoseConditions(): void {
    if (this.over) return;
    if (this.centralHp <= 0) {
      this.triggerLose("pasture");
    } else if (this.aliveCowsCount < RULES.minAliveCows) {
      this.triggerLose("herd");
    } else if (this.player.hearts <= 0) {
      this.triggerLose("hearts");
    } else if (!CHAPTER_COPY[this.chapter].isIntro && this.beachElapsed >= RULES.tideDeadlineSec) {
      this.triggerLose("tide");
    }
  }

  private triggerLose(reason: LoseReason): void {
    this.over = "lose";
    this.loseReason = reason;
    this.emit({ type: "lose", reason });
  }
}

export function createSim(seed = 1977): HighlandFurySim {
  return new HighlandFurySim(seed);
}
