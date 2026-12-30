import { clamp, clamp01, SeededRng } from "@demos/core";
import { COW_KINDS, COWS, type CowKind } from "../content/cows.ts";
import { fairJudgeVerdict, glamourTierOf, type GlamourTier } from "../content/glamour.ts";
import type { SavedCowLineage } from "../content/lineage-save.ts";
import { FINAL_WAVE_BURSTS } from "../content/waves.ts";
import { FOODS, MUTATION_FOOD_KINDS, type FoodKind } from "../content/foods.ts";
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
  BLOOM_CALF_NAMES,
  BRUSH_KINDS,
  BRUSHES,
  JUDGE_BOSS,
  MUTATION_KINDS,
  MUTATIONS,
  STAGE_IDS,
  STAGES,
  WEIRD_ANOMALIES,
  WEIRD_ANOMALY_KINDS,
  type BrushKind,
  type MutationKind,
  type StageDef,
  type StageId,
  type WeirdAnomalyKind,
} from "../content/weird.ts";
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
  readonly mooShockwave?: boolean;
  readonly calm?: boolean;
  /** Optional 1-indexed brush hotkey (1 / 2 / 3). */
  readonly brushSlot?: 1 | 2 | 3;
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
  activeBrush: BrushKind;
  carryingFood: FoodKind[];
  carryingSeeds: number;
  dashTimer: number;
  dashCooldown: number;
  rageTimer: number;
  rageCooldown: number;
  brushCooldown: number;
  brushSwingTimer: number;
  fluffCombo: number;
  fluffComboTimer: number;
  tauntCooldown: number;
  mooShockwaveCooldown: number;
  invulnTimer: number;
  hopPhase: number;
  puffScale: number;
}

export interface CowState {
  readonly id: number;
  readonly kind: CowKind;
  /** Display name (defaults to `COWS[kind].name`, overridden for Glowing Barnacle Truffle bloom calves). */
  readonly displayName: string;
  readonly isBloomCalf: boolean;
  x: number;
  z: number;
  yaw: number;
  hunger: number;
  groomed: number;
  friendliness: number;
  inheritedBonus: number;
  lineageMultiplier: number;
  mutationMultiplier: number;
  feedBonusValue: number;
  fairValue: number;
  /** Heritable weird lineage mutations visually rendered on this cow (up to 3 stacked). */
  mutations: MutationKind[];
  /** Remaining supercharge seconds from Amber Static Comb. */
  staticChargeTimer: number;
  /** Cooldown until next Static Puffball lightning zap. */
  zapCooldown: number;
  /** Remaining seconds cow tilts her horns skyward during Synchronized Herd Moo Shockwave. */
  mooChorusTimer: number;
  /** Visual Cloud-Fluff hover altitude (metres). */
  hoverY: number;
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
  puffScale: number;
  glamourTier: GlamourTier;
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
  /** Active swirl-cone blow timer for Brass Leaf-Blower Buggies or snap timer for Hedge-Shears. */
  actionTimer: number;
}

export interface SeagullState {
  readonly id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: "patrol" | "swoop" | "flee" | "squadron";
  targetFoodId: number | null;
  carriedFood: FoodKind | null;
  wingPhase: number;
  fleeTimer: number;
  squadronSlot: number;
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

/** Rolling coastal drift-buoy hazard washed up during Weird Tide Events & Endless surges. */
export interface DriftBuoyState {
  readonly id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  rollPhase: number;
  life: number;
}

/** Red tape-measure ribbon projectile fired by Lord Archibald's Judge-o-Matic Carriage. */
export interface TapeRibbonState {
  readonly id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  life: number;
}

/** Stage 4 Boss: Lord Archibald's Judge-o-Matic Carriage! */
export interface JudgeBossState {
  active: boolean;
  defeated: boolean;
  x: number;
  z: number;
  yaw: number;
  springs: number;
  maxSprings: number;
  spotlightYaw: number;
  ribbonCooldown: number;
  stunTimer: number;
  dazzledTimer: number;
  hitFlashTimer: number;
  orbitPhase: number;
}

export interface ContextPrompt {
  readonly action: "brush" | "feed" | "plant" | "rage" | "moo" | "taunt" | "gate" | "boss" | null;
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

function cowHasMutationFlag(cow: CowState, predicate: (m: MutationKind) => boolean): boolean {
  for (const m of cow.mutations) {
    if (predicate(m)) return true;
  }
  return false;
}

/**
 * Pure deterministic 60 Hz simulation for Highland Fury (5-Stage Campaign + Endless Weird Mode).
 * Zero Three.js or DOM dependencies; all randomness flows from `SeededRng`.
 */
export class HighlandFurySim {
  readonly seed: number;
  readonly stageId: StageId;
  readonly stageDef: StageDef;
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
  mooShockwavesFired = 0;
  staticZapsFired = 0;
  mutationsAwakened = 0;
  bloomCalvesSpawned = 0;
  /** Seconds remaining in the warm folk-weird grooming groove after brushing or feeding a cow. */
  groomingGrooveTimer = 0;
  /** Live Calm-focus bonus radius earned from brushed Highland cows with Calm-aura lineage perks. */
  activeCalmRadiusBonus = 0;

  /** Weird Tide / Endless Weird Mode anomaly & wave tracking. */
  activeAnomaly: WeirdAnomalyKind | null = null;
  anomalyTimer = 0;
  anomalyCooldown: number = RULES.tideAnomalyCooldownSec;
  endlessWave = 1;
  waveTimer = 0;
  waveMultiplier = 1;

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
  private finalWaveElapsed = 0;
  private finalWaveBurstCursor = 0;
  private gullSquadronTimer = 14.0;
  private anomalyCursor = 0;
  private readonly savedLineage: readonly SavedCowLineage[];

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
  readonly driftBuoys: DriftBuoyState[] = [];
  readonly tapeRibbons: TapeRibbonState[] = [];
  readonly judgeBoss: JudgeBossState;

  private pendingEvents: SimEvent[] = [];

  constructor(
    seed = 1977,
    stageId: StageId = STAGE_IDS[0]!,
    savedLineage: readonly SavedCowLineage[] = [],
  ) {
    this.seed = seed;
    this.stageId = stageId;
    this.stageDef = STAGES[stageId];
    this.layout = buildCoastLayout(seed);
    this.rng = new SeededRng(seed + this.stageDef.index * 97).fork("sim");
    this.rivalScore = this.stageDef.rivalStartingScore;
    this.savedLineage = savedLineage;

    this.player = {
      x: 0,
      z: RULES.farmMinZ + 2.4,
      vx: 0,
      vz: 0,
      yaw: 0,
      pitch: -0.06,
      hearts: RULES.maxHearts,
      anger: this.stageDef.hasBoss ? 40 : 0,
      calm: false,
      activeBrush: BRUSH_KINDS[0]!,
      carryingFood: [],
      carryingSeeds: 0,
      dashTimer: 0,
      dashCooldown: 0,
      rageTimer: 0,
      rageCooldown: 0,
      brushCooldown: 0,
      brushSwingTimer: 0,
      fluffCombo: 0,
      fluffComboTimer: 0,
      tauntCooldown: 0,
      mooShockwaveCooldown: 0,
      invulnTimer: 0,
      hopPhase: 0,
      puffScale: 1,
    };

    // Spawn Highland herd in the farmyard initially.
    for (const site of this.layout.farmCows) {
      const def = COWS[site.kind];
      const saved = this.savedLineage.find((row) => row.kind === site.kind);
      const baseGroomed = this.stageDef.hasFarmIntro ? 0.08 : 0.48;
      const groomed = saved ? Math.max(baseGroomed, saved.groomed * 0.72) : baseGroomed;
      this.cows.push({
        id: this.nextId++,
        kind: site.kind,
        displayName: def.name,
        isBloomCalf: false,
        x: site.x,
        z: site.z,
        yaw: Math.PI + this.rng.range(-0.45, 0.45),
        hunger: 76,
        groomed,
        friendliness: saved
          ? Math.max(def.startingFriendliness, Math.round(saved.friendliness * 0.7))
          : def.startingFriendliness + (this.stageDef.hasFarmIntro ? 0 : 16),
        inheritedBonus: 0,
        lineageMultiplier: 1,
        mutationMultiplier: 1,
        feedBonusValue: 0,
        fairValue: def.baseValue,
        mutations: [],
        staticChargeTimer: 0,
        zapCooldown: this.rng.range(0.6, 1.8),
        mooChorusTimer: 0,
        hoverY: 0,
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
        puffScale: 1,
        glamourTier: glamourTierOf(groomed),
      });
    }

    // Seed starting lineage mutations for Stages 2–5 so players dive right into weirdness!
    for (let i = 0; i < this.stageDef.startingMutationCount && i < this.cows.length; i++) {
      const mut = MUTATION_KINDS[(i + this.stageDef.index) % MUTATION_KINDS.length]!;
      this.cows[i]!.mutations.push(mut);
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

    // Spawn beach obstacles, initial patches, and rivals.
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

    const gullTotal = this.stageDef.enableGullSquadron ? 5 : RULES.gullCount;
    for (let i = 0; i < gullTotal; i++) {
      this.seagulls.push({
        id: this.nextId++,
        x: -10 + i * 5.2,
        y: 5.5 + (i % 2) * 1.1,
        z: -24 + i * 2.4,
        yaw: 0,
        state: "patrol",
        targetFoodId: null,
        carriedFood: null,
        wingPhase: i * 1.8,
        fleeTimer: 0,
        squadronSlot: i,
      });
    }

    this.judgeBoss = {
      active: false,
      defeated: false,
      x: 0,
      z: 1.8,
      yaw: Math.PI,
      springs: JUDGE_BOSS.maxSprings,
      maxSprings: JUDGE_BOSS.maxSprings,
      spotlightYaw: Math.PI,
      ribbonCooldown: 2.2,
      stunTimer: 0,
      dazzledTimer: 0,
      hitFlashTimer: 0,
      orbitPhase: 0,
    };

    this.recomputeLineageAndValues();

    // Stages 2–5 start directly on the coastal pasture / beach / boss arena / endless wave!
    if (!this.stageDef.hasFarmIntro) {
      this.enterBeachContest();
    }
  }

  /** Total combined score (Herd Fair Value + wave-multiplied restoration/combat action score). */
  get score(): number {
    return Math.round(this.herdFairValue + this.actionScore * this.waveMultiplier);
  }

  get patchesGoal(): number {
    return this.stageDef.patchesGoal;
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

  get mooShockwaveReady(): boolean {
    return (
      this.brushedCowsCount >= RULES.mooShockwaveMinBrushed &&
      this.player.mooShockwaveCooldown <= 0
    );
  }

  get uniqueMutations(): MutationKind[] {
    const out = new Set<MutationKind>();
    for (const c of this.cows) {
      if (c.state === "lost") continue;
      for (const m of c.mutations) out.add(m);
    }
    return [...out];
  }

  get tideRemainingSec(): number {
    if (this.stageDef.isEndless) return 999;
    return Math.max(0, this.stageDef.tideDeadlineSec - this.beachElapsed);
  }

  get dangerLevel(): number {
    if (this.over) return 0;
    const mowerThreat = Math.min(1, this.mowers.length * 0.28);
    const aiming = this.rivalFarmers.some((r) => r.state === "aim") ? 0.35 : 0;
    const bullThreat = this.rivalBull.state === "telegraph" || this.rivalBull.state === "charge" ? 0.38 : 0;
    const bossThreat = this.judgeBoss.active && !this.judgeBoss.defeated ? 0.55 : 0;
    const angerFactor = (this.player.anger / RULES.maxAnger) * 0.45;
    return clamp01(Math.max(mowerThreat + aiming * 0.5, bullThreat, bossThreat, angerFactor));
  }

  drainEvents(): SimEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  /** Swaps the player's active weird tactile brush (`1`, `2`, `3`). */
  selectBrush(kind: BrushKind): void {
    if (this.player.activeBrush === kind) return;
    this.player.activeBrush = kind;
    this.emit({ type: "brushSwap", brushKind: kind });
  }

  /** Grants a weird mutation directly to a cow (used by treats, brush awakenings & QA). */
  grantMutation(cow: CowState, mutation: MutationKind, inherited = false): boolean {
    if (cow.state === "lost" || cow.mutations.includes(mutation)) return false;
    if (cow.mutations.length >= 3) return false;
    cow.mutations.push(mutation);
    this.mutationsAwakened++;
    this.actionScore += inherited ? 18 : 28;
    this.recomputeLineageAndValues();
    this.emit({
      type: "mutation",
      cowName: cow.displayName,
      mutation,
      inherited,
      x: cow.x,
      z: cow.z,
    });
    return true;
  }

  /** Fires Synchronized Herd Moo Shockwave (`Q` or `V` / HUD button when 3+ cows are brushed!). */
  triggerMooShockwave(): boolean {
    if (!this.mooShockwaveReady) return false;
    const p = this.player;
    const brushed = this.cows.filter((c) => c.state !== "lost" && c.state !== "departed" && c.groomed >= 0.45);
    if (brushed.length < RULES.mooShockwaveMinBrushed) return false;

    p.mooShockwaveCooldown = RULES.mooShockwaveCooldown;
    let centerX = 0;
    let centerZ = 0;
    for (const c of brushed) {
      c.mooChorusTimer = RULES.mooShockwaveVisualSec;
      c.happyTimer = Math.max(c.happyTimer, 1.8);
      c.snortTimer = Math.max(c.snortTimer, 0.9);
      centerX += c.x;
      centerZ += c.z;
    }
    centerX /= brushed.length;
    centerZ /= brushed.length;

    let hits = 0;
    const r2 = RULES.mooShockwaveRadius ** 2;

    // Blast all mowers, brass leaf-blowers & hedge-shears cartwheeling away!
    for (let i = this.mowers.length - 1; i >= 0; i--) {
      const m = this.mowers[i]!;
      const nearPlayer = dist2(m.x, m.z, p.x, p.z) <= r2;
      const nearHerd = dist2(m.x, m.z, centerX, centerZ) <= r2;
      if (nearPlayer || nearHerd) {
        this.hitMower(i, m.x - centerX || 1, m.z - centerZ || 1, 2);
        hits++;
      }
    }

    // Scatter every Kleptomaniac Gull & drop stolen treats!
    for (const g of this.seagulls) {
      if (g.state !== "flee") {
        g.state = "flee";
        g.fleeTimer = 4.2;
        g.targetFoodId = null;
        if (g.carriedFood) {
          this.foods.push({ id: this.nextId++, kind: g.carriedFood, x: g.x, z: g.z, age: 0, targetedByGullId: null });
          g.carriedFood = null;
        }
        this.gullsChased++;
        hits++;
        this.emit({ type: "gullChase", x: g.x, y: g.y, z: g.z });
      }
    }

    // Clear incoming boss red tape ribbons & snap 2 brass springs on Lord Archibald's Judge-o-Matic Carriage!
    this.tapeRibbons.length = 0;
    if (this.judgeBoss.active && !this.judgeBoss.defeated) {
      this.damageJudgeBoss(2);
      hits += 2;
    }

    // Blow away rolling drift-buoys too!
    if (this.driftBuoys.length > 0) {
      hits += this.driftBuoys.length;
      this.driftBuoys.length = 0;
    }

    this.mooShockwavesFired++;
    this.actionScore += 32 + hits * 12;
    p.anger = Math.min(RULES.maxAnger, p.anger + 18);
    this.emit({
      type: "mooShockwave",
      cowCount: brushed.length,
      hits,
      x: centerX,
      z: centerZ,
    });
    return true;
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
      return {
        action: "gate",
        label: `Escort Highland herd through the North Gate (${this.departedCowsCount}/${RULES.minCowsToEscort})`,
      };
    }

    if (this.mooShockwaveReady && (this.judgeBoss.active || this.mowers.length > 0 || this.seagulls.some((g) => g.state === "squadron"))) {
      return {
        action: "moo",
        label: "[Q / V] SYNCHRONIZED HERD MOO SHOCKWAVE READY!",
      };
    }

    const nearCow = this.findNearestTargetCow(RULES.brushRange);
    if (nearCow) {
      const brushLabel = BRUSHES[p.activeBrush].shortLabel;
      if (nearCow.groomed < 0.95) {
        return {
          action: "brush",
          label: `[B / Right-Click] Brush ${nearCow.displayName} with ${brushLabel} (${Math.round(nearCow.groomed * 100)}% · £${nearCow.fairValue})`,
        };
      }
      if (p.carryingFood.length > 0) {
        return { action: "feed", label: `[E] Feed ${nearCow.displayName} (${FOODS[p.carryingFood[0]!].label})` };
      }
      return {
        action: "brush",
        label: `[B / Right-Click] Fluff ${nearCow.displayName} (${brushLabel}) for mutations & pedigree`,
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

    if (p.anger >= RULES.rageChargeCost && this.judgeBoss.active && !this.judgeBoss.defeated) {
      return {
        action: "boss",
        label: `[F / Click] Rage Charge Lord Archibald's Judge-o-Matic (${this.judgeBoss.springs}/${this.judgeBoss.maxSprings} springs left!)`,
      };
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
      return { action: "taunt", label: "[Q] Angry Bellow — lure Barnacle into a contraption!" };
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
      this.updateWeirdAnomalies(dt);
      this.updateDriftBuoys(dt);
      this.updateMowers(dt);
      this.updateRivalFarmers(dt);
      this.updateRivalBull(dt);
      this.updateJudgeBoss(dt);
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

  private getAnomalyAngerBoost(): number {
    return this.activeAnomaly ? WEIRD_ANOMALIES[this.activeAnomaly].angerBoost : 1;
  }

  private updateTide(): void {
    const phase = (this.elapsed / RULES.tidePeriodSec) * Math.PI * 2 + this.layout.tidePhaseOffset;
    const wave = 0.5 - 0.5 * Math.cos(phase);
    const deadlinePress =
      CHAPTER_COPY[this.chapter].isIntro || this.stageDef.isEndless
        ? 0
        : clamp01(this.beachElapsed / this.stageDef.tideDeadlineSec);
    this.tideLevel = clamp01(wave * 0.65 + deadlinePress * 0.45);
    this.tideRising = Math.sin(phase) > 0;
    this.tideZ = RULES.tideLowZ - (RULES.tideLowZ - RULES.tideHighZ) * this.tideLevel;
  }

  private updatePlayer(dt: number, input: SimInput): void {
    const p = this.player;
    p.calm = Boolean(input.calm);

    if (input.brushSlot) {
      const chosen = BRUSH_KINDS.find((k) => BRUSHES[k].hotkey === input.brushSlot);
      if (chosen) this.selectBrush(chosen);
    }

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
    if (p.fluffComboTimer > 0) {
      p.fluffComboTimer = Math.max(0, p.fluffComboTimer - dt);
      if (p.fluffComboTimer <= 0) {
        p.fluffCombo = 0;
      }
    }
    p.tauntCooldown = Math.max(0, p.tauntCooldown - dt);
    p.mooShockwaveCooldown = Math.max(0, p.mooShockwaveCooldown - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);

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

    // Dodge-Dash (Space) — close dodge near mower/rival/shotgun/boss builds Anger!
    if (input.dash && p.dashCooldown <= 0 && p.rageTimer <= 0) {
      p.dashTimer = RULES.dashDuration;
      p.dashCooldown = RULES.dashCooldown;
      const dirX = mLen > 0.01 ? mx : Math.sin(p.yaw);
      const dirZ = mLen > 0.01 ? mz : Math.cos(p.yaw);
      p.vx = dirX * RULES.dashSpeed;
      p.vz = dirZ * RULES.dashSpeed;
      const close = this.isNearThreat(p.x, p.z, RULES.closeDodgeRadius);
      if (close) {
        p.anger = Math.min(RULES.maxAnger, p.anger + RULES.closeDodgeAnger * this.getAnomalyAngerBoost());
        this.actionScore += 6;
      }
      this.emit({ type: "dodge", close, x: p.x, z: p.z });
    }

    // Highland Rage Charge (F / Left Click) — blasts mowers/boss/crates/gulls, scatters held seeds!
    if (input.charge && p.anger >= RULES.rageChargeCost && p.rageCooldown <= 0 && p.rageTimer <= 0) {
      p.anger = Math.max(0, p.anger - RULES.rageChargeCost);
      p.rageTimer = RULES.rageChargeDuration;
      p.rageCooldown = RULES.rageCooldown;
      const dirX = mLen > 0.01 ? mx : Math.sin(p.yaw);
      const dirZ = mLen > 0.01 ? mz : Math.cos(p.yaw);
      p.vx = dirX * RULES.rageChargeSpeed;
      p.vz = dirZ * RULES.rageChargeSpeed;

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

    // Explicit Synchronized Herd Moo Shockwave (`V` or HUD button)
    if (input.mooShockwave && this.mooShockwaveReady) {
      this.triggerMooShockwave();
    }

    // Angry Bellow Taunt (`Q`) — fires Synchronized Herd Moo Shockwave when 3+ cows are brushed & ready, AND provokes Barnacle!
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
      const firedShockwave =
        this.mooShockwaveReady &&
        (this.mowers.length > 0 ||
          this.judgeBoss.active ||
          this.driftBuoys.length > 0 ||
          this.seagulls.some((g) => g.state === "squadron" || g.state === "swoop"))
          ? this.triggerMooShockwave()
          : false;
      if (!firedShockwave) {
        p.anger = Math.min(RULES.maxAnger, p.anger + RULES.tauntAngerGain * this.getAnomalyAngerBoost());
        this.emit({ type: "taunt", provoked });
      }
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
    this.updateFluffPuff(dt);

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

  private applyBrushToCow(cow: CowState, brushKind: BrushKind, primary: boolean): void {
    const brush = BRUSHES[brushKind];
    const def = COWS[cow.kind];
    const scale = primary ? 1.0 : 0.72;
    const comboMult = 1 + Math.max(0, this.player.fluffCombo - 1) * 0.06;

    cow.groomed = clamp01(cow.groomed + RULES.brushGroomStep * brush.groomMult * scale * comboMult);
    cow.friendliness = Math.min(
      RULES.maxFriendliness,
      cow.friendliness + RULES.brushFriendlinessGain * brush.friendlinessMult * scale,
    );
    cow.brushCount++;
    cow.snortTimer = 0.85;
    cow.happyTimer = 1.6;
    const prevGlamour = cow.glamourTier;
    cow.glamourTier = glamourTierOf(cow.groomed);
    cow.headTiltTarget = (cow.brushCount % 2 === 0 ? 1 : -1) * 0.28;
    if (brush.staticChargeBoost > 0) {
      cow.staticChargeTimer = Math.max(cow.staticChargeTimer, 8.0 * brush.staticChargeBoost);
      cow.zapCooldown = Math.min(cow.zapCooldown, 0.25);
    }

    // Awakening a weird mutation when brushed to Show-Fluffed/Golden Fleece (>= 0.88)!
    if (cow.groomed >= 0.88 && cow.mutations.length === 0) {
      const targetMut = brush.favoredMutation ?? this.rng.pick(MUTATION_KINDS);
      this.grantMutation(cow, targetMut, false);
    } else if (brush.staticChargeBoost > 0 && cow.groomed >= 0.7 && brush.favoredMutation && !cow.mutations.includes(brush.favoredMutation)) {
      this.grantMutation(cow, brush.favoredMutation, false);
    }

    this.recomputeLineageAndValues();
    this.emit({
      type: "brush",
      cowName: cow.displayName,
      isCalf: def.generation >= 2 || def.scale < 0.9 || cow.isBloomCalf,
      brushKind,
      groomed: cow.groomed,
      value: cow.fairValue,
      combo: Math.max(1, this.player.fluffCombo),
      x: cow.x,
      z: cow.z,
      coatHex: def.coatHex,
      glamourTier: cow.glamourTier,
    });
    if (cow.glamourTier !== prevGlamour && cow.glamourTier !== "none") {
      this.actionScore += RULES.glamourTierBonus;
      this.emit({
        type: "glamour",
        cowName: cow.displayName,
        glamourTier: cow.glamourTier,
        x: cow.x,
        z: cow.z,
      });
    }
  }

  /** Direct tactile brushing targeting a specific cow (used by mobile touch drag-on-cow). */
  brushCowById(cowId: number): boolean {
    if (this.over !== null || this.player.brushCooldown > 0) return false;
    const cow = this.cows.find((c) => c.id === cowId && c.state !== "lost" && c.state !== "departed");
    if (!cow) return false;
    return this.executeBrushOnCow(cow);
  }

  private tryBrushCow(): boolean {
    const p = this.player;
    p.brushCooldown = RULES.brushCooldown;
    p.brushSwingTimer = 0.42;

    const cow = this.findNearestTargetCow(RULES.brushRange);
    if (!cow) return false;
    return this.executeBrushOnCow(cow);
  }

  private executeBrushOnCow(cow: CowState): boolean {
    const p = this.player;
    p.brushCooldown = RULES.brushCooldown;
    p.brushSwingTimer = 0.42;
    p.fluffCombo = Math.min(RULES.fluffComboMax, p.fluffCombo + 1);
    p.fluffComboTimer = RULES.fluffComboWindowSec;

    const brush = BRUSHES[p.activeBrush];
    const def = COWS[cow.kind];
    this.applyBrushToCow(cow, p.activeBrush, true);

    // Wide Driftwood Kelp-Whisk detangles neighboring cows in one sweep!
    if (brush.wideSweepRadius > 0) {
      const r2 = brush.wideSweepRadius * brush.wideSweepRadius;
      for (const other of this.cows) {
        if (other.id === cow.id || other.state === "lost" || other.state === "departed") continue;
        if (dist2(other.x, other.z, cow.x, cow.z) <= r2) {
          this.applyBrushToCow(other, p.activeBrush, false);
        }
      }
    }

    // Driftwood Kelp-Whisk flings a Salted Sea-Kelp Bun nearby!
    if (
      brush.kelpFlingChance > 0 &&
      MUTATION_FOOD_KINDS.length > 0 &&
      this.foods.length < RULES.maxBeachFoods + 2 &&
      this.rng.next() < brush.kelpFlingChance
    ) {
      const treatKind = MUTATION_FOOD_KINDS[0]!;
      this.foods.push({
        id: this.nextId++,
        kind: treatKind,
        x: clamp(cow.x + this.rng.range(-1.8, 1.8), -RULES.beachHalfX + 2, RULES.beachHalfX - 2),
        z: clamp(cow.z + this.rng.range(-1.4, 1.4), RULES.pastureMinZ + 1.5, RULES.dryMaxZ - 1),
        age: 0,
        targetedByGullId: null,
      });
    }

    this.totalBrushes++;
    if (this.chapter === "farm_groom") this.introBrushed++;
    this.actionScore += RULES.brushScoreBonus * Math.max(1, p.fluffCombo);
    this.groomingGrooveTimer = 4.6;
    this.emit({
      type: "snort",
      cowName: cow.displayName,
      isCalf: def.generation >= 2 || def.scale < 0.9 || cow.isBloomCalf,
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

    // Fizzing Heather Berries boost Highland Rage Charge Anger!
    if (foodDef.rageBoost > 0) {
      p.anger = Math.min(RULES.maxAnger, p.anger + foodDef.rageBoost);
    }

    // Salted Sea-Kelp Buns & Glowing Barnacle Truffles roll a new weird mutation!
    if (foodDef.triggersMutation) {
      const available = MUTATION_KINDS.filter((m) => !cow.mutations.includes(m));
      if (available.length > 0) {
        const picked = this.rng.pick(available);
        this.grantMutation(cow, picked, false);
      }
    }

    // Glowing Barnacle Truffle blooms a bonus Gen 3+ mutated Highland calf!
    if (foodDef.spawnsCalfBloom && this.cows.length < RULES.maxHerdSize) {
      this.spawnBloomCalf(cow);
    }

    this.recomputeLineageAndValues();
    this.emit({
      type: "feed",
      cowName: cow.displayName,
      isCalf: cowDef.generation >= 2 || cowDef.scale < 0.9 || cow.isBloomCalf,
      bonus,
      x: cow.x,
      z: cow.z,
    });
    return true;
  }

  private spawnBloomCalf(parent: CowState): void {
    const gen3Kind =
      COW_KINDS.find((k) => COWS[k].generation === 3) ?? COW_KINDS[COW_KINDS.length - 1]!;
    const def = COWS[gen3Kind];
    const name = BLOOM_CALF_NAMES[this.bloomCalvesSpawned % BLOOM_CALF_NAMES.length] ?? "Thistle";
    this.bloomCalvesSpawned++;

    const inheritedMuts: MutationKind[] = parent.mutations.slice(0, 2);
    if (inheritedMuts.length === 0) {
      inheritedMuts.push(this.rng.pick(MUTATION_KINDS));
    }

    const cx = clamp(parent.x + this.rng.range(-1.8, 1.8), -RULES.beachHalfX + 2.5, RULES.beachHalfX - 2.5);
    const cz = clamp(parent.z + this.rng.range(-1.4, 1.4), RULES.pastureMinZ + 2.0, RULES.dryMaxZ - 1.4);

    this.cows.push({
      id: this.nextId++,
      kind: gen3Kind,
      displayName: name,
      isBloomCalf: true,
      x: cx,
      z: cz,
      yaw: parent.yaw,
      hunger: 92,
      groomed: 0.62,
      friendliness: 46,
      inheritedBonus: 0,
      lineageMultiplier: 1,
      mutationMultiplier: 1,
      feedBonusValue: 18,
      fairValue: def.baseValue,
      mutations: inheritedMuts,
      staticChargeTimer: 0,
      zapCooldown: 1.0,
      mooChorusTimer: 0,
      hoverY: 0,
      state: "graze",
      snortTimer: 0.6,
      happyTimer: 2.0,
      headTilt: 0.16,
      headTiltTarget: 0,
      tiltTimer: 1.8,
      bobPhase: 0,
      playerFeeds: 0,
      brushCount: 1,
      wanderX: cx,
      wanderZ: cz,
      wanderTimer: 2.0,
      puffScale: 1.08,
      glamourTier: glamourTierOf(0.62),
    });
    this.actionScore += 55;
    this.emit({ type: "calfBloom", calfName: name, parentName: parent.displayName, x: cx, z: cz });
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

    const damagedCount = this.patches.filter((pt) => pt.state === "damaged").length;
    if (this.stageDef.isEndless || this.patchesRestored + damagedCount < this.stageDef.patchesGoal) {
      if (damagedCount < 4) this.spawnNextScarredPatch();
    }

    this.emit({ type: "plant", restored: this.patchesRestored, goal: this.stageDef.patchesGoal, x: target.x, z: target.z });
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

    // Slam into Lord Archibald's Judge-o-Matic Carriage!
    if (
      this.judgeBoss.active &&
      !this.judgeBoss.defeated &&
      this.judgeBoss.hitFlashTimer <= 0 &&
      dist2(this.judgeBoss.x, this.judgeBoss.z, p.x, p.z) <= (RULES.rageChargeRadius + JUDGE_BOSS.radius * 0.7) ** 2
    ) {
      const dazzled = this.isBossDazzled();
      this.damageJudgeBoss(dazzled ? 2 : 1);
      // Bounce player gently back so one charge doesn't multi-hit
      const dx = p.x - this.judgeBoss.x;
      const dz = p.z - this.judgeBoss.z;
      const d = Math.hypot(dx, dz) || 1;
      p.vx = (dx / d) * 6.5;
      p.vz = (dz / d) * 6.5;
      p.rageTimer = Math.min(p.rageTimer, 0.12);
    }

    // Smash drift-buoys cleanly!
    for (let i = this.driftBuoys.length - 1; i >= 0; i--) {
      const buoy = this.driftBuoys[i]!;
      if (dist2(buoy.x, buoy.z, p.x, p.z) <= r2) {
        this.driftBuoys.splice(i, 1);
        this.actionScore += 18;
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

  private isBossDazzled(): boolean {
    if (!this.judgeBoss.active || this.judgeBoss.defeated) return false;
    for (const c of this.cows) {
      if (c.state === "lost" || c.state === "departed") continue;
      for (const m of c.mutations) {
        const md = MUTATIONS[m];
        if (md.dazzleRadius > 0 && dist2(c.x, c.z, this.judgeBoss.x, this.judgeBoss.z) <= md.dazzleRadius ** 2) {
          return true;
        }
      }
    }
    return this.judgeBoss.dazzledTimer > 0;
  }

  private damageJudgeBoss(springsLost: number): void {
    const boss = this.judgeBoss;
    if (!boss.active || boss.defeated) return;
    const dazzled = this.isBossDazzled();
    boss.springs = Math.max(0, boss.springs - springsLost);
    boss.hitFlashTimer = 0.65;
    boss.stunTimer = Math.max(boss.stunTimer, dazzled ? 2.4 : 1.5);
    this.actionScore += JUDGE_BOSS.springBonusScore * springsLost;
    this.emit({
      type: "bossSpringBreak",
      springsLeft: boss.springs,
      maxSprings: boss.maxSprings,
      dazzled,
      x: boss.x,
      z: boss.z,
    });

    if (boss.springs <= 0) {
      boss.defeated = true;
      boss.active = false;
      this.tapeRibbons.length = 0;
      this.mowers.length = 0;
      this.actionScore += JUDGE_BOSS.defeatBonusScore;
      this.emit({ type: "bossDefeated", x: boss.x, z: boss.z });
      this.gateOpen = true;
      this.chapter = "gate_open";
      this.emit({ type: "gateOpen" });
      this.emit({ type: "chapter", chapter: "gate_open" });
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
      this.emit({ type: "mowerBonk", destroyed: true, heavy: def.isHeavy || def.archetype !== "mower", x: m.x, z: m.z });
    } else {
      this.emit({ type: "mowerBonk", destroyed: false, heavy: def.isHeavy || def.archetype !== "mower", x: m.x, z: m.z });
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
        const trimmerKind = MOWER_KINDS.find((k) => MOWERS[k].archetype === "mower" && !MOWERS[k].isHeavy) ?? MOWER_KINDS[0]!;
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
          actionTimer: 0,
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
    if (this.stageDef.isEndless) {
      this.chapter = "endless_wave";
    } else if (this.stageDef.hasBoss) {
      this.chapter = "boss_battle";
    } else {
      this.chapter = "beach_contest";
    }
    this.mowers.length = 0;

    this.player.x = clamp(this.player.x, -4.5, 4.5);
    this.player.z = RULES.pastureMinZ + 1.8;
    this.player.yaw = 0;

    for (let i = 0; i < this.cows.length; i++) {
      const cow = this.cows[i]!;
      const site = this.layout.beachCows[i % this.layout.beachCows.length]!;
      cow.x = site.x;
      cow.z = site.z;
      cow.wanderX = site.x;
      cow.wanderZ = site.z;
      cow.state = "graze";
    }

    this.foods.length = 0;
    for (const f of this.layout.initialFood) {
      this.foods.push({ id: this.nextId++, kind: f.kind, x: f.x, z: f.z, age: 0, targetedByGullId: null });
    }
    // Sprinkle weird coastal treats right on the shore for Stages 2–5!
    if (!this.stageDef.hasFarmIntro && MUTATION_FOOD_KINDS.length > 0) {
      for (let i = 0; i < 2; i++) {
        const k = MUTATION_FOOD_KINDS[i % MUTATION_FOOD_KINDS.length]!;
        const pt = pickForagePoint(this.rng, FOODS[k].zone);
        this.foods.push({ id: this.nextId++, kind: k, x: pt.x, z: pt.z, age: 0, targetedByGullId: null });
      }
    }

    this.seeds.length = 0;
    for (const s of this.layout.initialSeeds) {
      this.seeds.push({ id: this.nextId++, x: s.x, z: s.z, vx: 0, vz: 0, age: 0, pickupLock: 0 });
    }

    for (const r of this.rivalFarmers) {
      r.state = "forage";
    }
    this.rivalBull.state = "prowl";

    if (this.stageDef.hasBoss) {
      this.judgeBoss.active = true;
      this.judgeBoss.defeated = false;
      this.judgeBoss.springs = JUDGE_BOSS.maxSprings;
      this.judgeBoss.x = 0;
      this.judgeBoss.z = 2.0;
    }

    if (this.stageDef.isEndless) {
      this.triggerWeirdAnomaly(WEIRD_ANOMALY_KINDS[0]!);
    } else if (this.stageDef.enableTideEvents) {
      this.anomalyCooldown = 7.5;
    }

    this.spawnStageContraption(false);
    this.emit({ type: "chapter", chapter: this.chapter });
  }

  private triggerWeirdAnomaly(kind: WeirdAnomalyKind): void {
    this.activeAnomaly = kind;
    this.anomalyTimer = this.stageDef.isEndless ? RULES.endlessWaveDurationSec : RULES.tideAnomalyDurationSec;
    const def = WEIRD_ANOMALIES[kind];

    // Spawn glowing bioluminescent tide treats!
    if (def.tideTreatBoost > 1.2 && MUTATION_FOOD_KINDS.length > 0) {
      for (let i = 0; i < 3 && this.foods.length < RULES.maxBeachFoods + 4; i++) {
        const fk = MUTATION_FOOD_KINDS[i % MUTATION_FOOD_KINDS.length]!;
        const pt = pickForagePoint(this.rng, "tide");
        this.foods.push({ id: this.nextId++, kind: fk, x: pt.x, z: pt.z, age: 0, targetedByGullId: null });
      }
    }

    // Wash up rolling coastal drift-buoys!
    for (let i = 0; i < def.buoyCount && this.driftBuoys.length < 5; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.driftBuoys.push({
        id: this.nextId++,
        x: side * (RULES.beachHalfX - 1.5),
        z: this.rng.range(2.5, 8.8),
        vx: -side * this.rng.range(3.6, 5.2),
        vz: this.rng.range(-0.9, 0.4),
        rollPhase: 0,
        life: 14,
      });
    }

    // Launch V-formation Kleptomaniac Gull Squadron!
    if (def.gullSquadron) {
      this.launchGullSquadron();
    }

    this.emit({ type: "weirdAnomaly", anomaly: kind, wave: this.endlessWave });
  }

  private launchGullSquadron(): void {
    for (let i = 0; i < this.seagulls.length; i++) {
      const g = this.seagulls[i]!;
      g.state = "squadron";
      g.squadronSlot = i;
      const wing = i - Math.floor(this.seagulls.length / 2);
      g.x = wing * 2.8;
      g.z = RULES.shoreMaxZ + 2.0 + Math.abs(wing) * 1.9;
      g.y = 2.6 + Math.abs(wing) * 0.25;
      g.yaw = Math.PI;
    }
  }

  private updateWeirdAnomalies(dt: number): void {
    if (this.stageDef.isEndless) {
      this.waveTimer += dt;
      if (this.waveTimer >= RULES.endlessWaveDurationSec) {
        this.waveTimer = 0;
        this.endlessWave++;
        this.waveMultiplier = Number((1 + (this.endlessWave - 1) * 0.25).toFixed(2));
        this.anomalyCursor = (this.anomalyCursor + 1) % WEIRD_ANOMALY_KINDS.length;
        this.triggerWeirdAnomaly(WEIRD_ANOMALY_KINDS[this.anomalyCursor]!);
        this.centralHp = Math.min(RULES.centralMaxHp, this.centralHp + 10);
      }
      return;
    }

    if (!this.stageDef.enableTideEvents) return;

    if (this.activeAnomaly) {
      this.anomalyTimer -= dt;
      if (this.anomalyTimer <= 0) {
        this.activeAnomaly = null;
        this.anomalyCooldown = RULES.tideAnomalyCooldownSec;
      }
    } else {
      this.anomalyCooldown -= dt;
      if (this.anomalyCooldown <= 0) {
        const tidePool = WEIRD_ANOMALY_KINDS.filter(
          (k) => WEIRD_ANOMALIES[k].buoyCount > 0 || (this.stageDef.enableGullSquadron && WEIRD_ANOMALIES[k].gullSquadron),
        );
        const pick = tidePool[this.anomalyCursor % Math.max(1, tidePool.length)] ?? WEIRD_ANOMALY_KINDS[0]!;
        this.anomalyCursor++;
        this.triggerWeirdAnomaly(pick);
      }
    }

    if (this.stageDef.enableGullSquadron) {
      this.gullSquadronTimer -= dt;
      if (this.gullSquadronTimer <= 0) {
        this.gullSquadronTimer = 22.0;
        this.launchGullSquadron();
      }
    }
  }

  private updateDriftBuoys(dt: number): void {
    const p = this.player;
    for (let i = this.driftBuoys.length - 1; i >= 0; i--) {
      const b = this.driftBuoys[i]!;
      b.life -= dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.rollPhase += dt * 7.5;
      if (b.life <= 0 || Math.abs(b.x) > RULES.beachHalfX + 3) {
        this.driftBuoys.splice(i, 1);
        continue;
      }
      if (
        p.rageTimer <= 0 &&
        p.dashTimer <= 0 &&
        p.invulnTimer <= 0 &&
        dist2(b.x, b.z, p.x, p.z) <= 1.25 * 1.25
      ) {
        this.damagePlayer(b.vx, b.vz);
        this.driftBuoys.splice(i, 1);
      }
    }
  }

  private updateForageAndSeeds(dt: number): void {
    const p = this.player;
    const pickupR = RULES.pickupRadius + (p.calm ? RULES.calmPickupBonus + this.activeCalmRadiusBonus : 0);
    const pickupR2 = pickupR * pickupR;

    // Kelp-Crowned Mystic cows magnetize glowing / tide treats toward the herd!
    for (const c of this.cows) {
      if (c.state === "lost" || c.state === "departed") continue;
      let magnetR = 0;
      for (const m of c.mutations) magnetR = Math.max(magnetR, MUTATIONS[m].magnetRadius);
      if (magnetR <= 0) continue;
      const m2 = magnetR * magnetR;
      for (const f of this.foods) {
        if (!FOODS[f.kind].washRisk && !FOODS[f.kind].glowing) continue;
        const dx = c.x - f.x;
        const dz = c.z - f.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 1.2 && d2 <= m2) {
          const d = Math.sqrt(d2);
          f.x += (dx / d) * 2.8 * dt;
          f.z += (dz / d) * 2.8 * dt;
        }
      }
    }

    for (let i = this.foods.length - 1; i >= 0; i--) {
      const f = this.foods[i]!;
      f.age += dt;
      if (FOODS[f.kind].washRisk && f.z >= this.tideZ && !CHAPTER_COPY[this.chapter].isIntro) {
        this.foods.splice(i, 1);
        continue;
      }
      if (p.carryingFood.length < RULES.maxCarryFood && dist2(f.x, f.z, p.x, p.z) <= pickupR2) {
        p.carryingFood.push(f.kind);
        if (FOODS[f.kind].rageBoost > 0) {
          p.anger = Math.min(RULES.maxAnger, p.anger + Math.round(FOODS[f.kind].rageBoost * 0.45));
        }
        this.foods.splice(i, 1);
        this.emit({ type: "pickupFood" });
      }
    }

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

    for (const pt of this.patches) {
      if (pt.state === "restored" && pt.bloom < 1) {
        pt.bloom = Math.min(1, pt.bloom + dt * 2.2);
      }
    }

    if (CHAPTER_COPY[this.chapter].isIntro) return;

    const treatMult = this.activeAnomaly ? WEIRD_ANOMALIES[this.activeAnomaly].tideTreatBoost : 1;
    this.foodSpawnTimer -= dt * treatMult;
    if (this.foodSpawnTimer <= 0) {
      this.foodSpawnTimer = RULES.foodSpawnInterval;
      if (this.foods.length < RULES.maxBeachFoods) {
        const useTide = this.rng.next() < 0.48;
        const kind = useTide ? pickTideFoodKind(this.rng) : pickLandFoodKind(this.rng);
        const pt = pickForagePoint(this.rng, FOODS[kind].zone);
        this.foods.push({ id: this.nextId++, kind, x: pt.x, z: pt.z, age: 0, targetedByGullId: null });
      }
    }

    this.seedSpawnTimer -= dt;
    if (this.seedSpawnTimer <= 0) {
      this.seedSpawnTimer = RULES.seedSpawnInterval;
      if (this.seeds.length < RULES.maxBeachSeeds && (this.stageDef.isEndless || this.patchesRestored < this.stageDef.patchesGoal)) {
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
    const zapBoost = this.activeAnomaly ? WEIRD_ANOMALIES[this.activeAnomaly].zapBoost : 1;

    for (const cow of this.cows) {
      if (cow.state === "lost" || cow.state === "departed") continue;
      const def = COWS[cow.kind];

      cow.snortTimer = Math.max(0, cow.snortTimer - dt);
      cow.happyTimer = Math.max(0, cow.happyTimer - dt);
      cow.mooChorusTimer = Math.max(0, cow.mooChorusTimer - dt);
      cow.staticChargeTimer = Math.max(0, cow.staticChargeTimer - dt);
      cow.tiltTimer -= dt;
      if (cow.tiltTimer <= 0) {
        cow.tiltTimer = this.rng.range(1.6, 4.2);
        cow.headTiltTarget = this.rng.range(-0.24, 0.24);
      }
      cow.headTilt += (cow.headTiltTarget - cow.headTilt) * Math.min(1, dt * 4.5);

      // Cloud-Fluff Levitator hover altitude!
      let targetHover = 0;
      for (const m of cow.mutations) {
        targetHover = Math.max(targetHover, MUTATIONS[m].hoverHeight);
      }
      cow.hoverY += (targetHover - cow.hoverY) * Math.min(1, dt * 5.0);

      // Static Puffball Coat: crackling wool-lightning zaps nearby tin mowers, leaf-blowers & hedge-shears!
      if (!isIntro && this.mowers.length > 0) {
        let zapR = 0;
        let zapInt = 99;
        let zapDmg = 0;
        for (const m of cow.mutations) {
          const md = MUTATIONS[m];
          if (md.zapRadius > 0) {
            zapR = Math.max(zapR, md.zapRadius);
            zapInt = Math.min(zapInt, md.zapInterval);
            zapDmg = Math.max(zapDmg, md.zapDamage);
          }
        }
        if (zapR > 0) {
          const rate = zapBoost * (cow.staticChargeTimer > 0 ? 1.85 : 1.0);
          cow.zapCooldown -= dt * rate;
          if (cow.zapCooldown <= 0) {
            const targetIdx = this.mowers.findIndex(
              (mw) => mw.knockTimer <= 0 && dist2(mw.x, mw.z, cow.x, cow.z) <= zapR * zapR,
            );
            if (targetIdx >= 0) {
              const mw = this.mowers[targetIdx]!;
              cow.zapCooldown = zapInt;
              this.staticZapsFired++;
              this.emit({ type: "staticZap", fromX: cow.x, fromZ: cow.z, toX: mw.x, toZ: mw.z });
              this.hitMower(targetIdx, mw.x - cow.x, mw.z - cow.z, zapDmg);
            } else {
              cow.zapCooldown = 0.45;
            }
          }
        }
      }

      if (!isIntro) {
        cow.hunger = Math.max(0, cow.hunger - RULES.hungerDecayPerSec * dt);
        cow.groomed = Math.max(0.08, cow.groomed - RULES.groomDecayPerSec * dt);
        if (cow.hunger <= RULES.starveWanderLimit) {
          cow.state = "lost";
          continue;
        }
      }

      if (this.chapter === "farm_raid" || this.chapter === "coastal_path") {
        const targetX = clamp(def.homeX * 0.45, -RULES.pathHalfX + 1.2, RULES.pathHalfX - 1.2);
        const targetZ = Math.min(RULES.pastureMinZ + 1.5, Math.max(p.z + 3.2, -23));
        this.steerCow(cow, targetX, targetZ, def.speed * 1.15, dt);
        continue;
      }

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

      const chaseR = RULES.cowGullChaseRadius + def.gullChaseBonus;
      let chasedGull: SeagullState | null = null;
      for (const g of this.seagulls) {
        if ((g.state === "swoop" || g.state === "squadron") && dist2(g.x, g.z, cow.x, cow.z) <= chaseR * chaseR) {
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
    const speedMult = this.activeAnomaly ? WEIRD_ANOMALIES[this.activeAnomaly].gullSpeedMult : 1;

    for (const g of this.seagulls) {
      g.wingPhase += dt * (g.state === "flee" ? 15 : g.state === "squadron" ? 14 : 10);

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

      // Kleptomaniac Gull Squadron diving in V-formation across the pasture!
      if (g.state === "squadron") {
        g.z -= RULES.gullSpeed * 1.28 * speedMult * dt;
        g.y += (1.85 - g.y) * Math.min(1, dt * 3.5);
        g.yaw = Math.PI;
        // Snatch any treat along the dive path
        for (let fi = this.foods.length - 1; fi >= 0; fi--) {
          const f = this.foods[fi]!;
          if (dist2(g.x, g.z, f.x, f.z) <= 1.35 * 1.35) {
            g.carriedFood = f.kind;
            this.foods.splice(fi, 1);
            g.state = "flee";
            g.fleeTimer = 3.0;
            this.player.anger = Math.min(RULES.maxAnger, this.player.anger + 8);
            break;
          }
        }
        // Snatch a tiny wool tuft if swooping right over a cow!
        for (const c of this.cows) {
          if (c.state === "lost" || c.state === "departed") continue;
          if (dist2(g.x, g.z, c.x, c.z) <= 1.45 * 1.45) {
            c.groomed = Math.max(0.15, c.groomed - 0.12);
            g.state = "flee";
            g.fleeTimer = 3.0;
            this.emit({ type: "woolTangled", cowName: c.displayName, x: c.x, z: c.z });
            break;
          }
        }
        if (g.z < RULES.pastureMinZ - 2) {
          g.state = "patrol";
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
        g.x += (dx / d) * RULES.gullSpeed * 0.7 * speedMult * dt;
        g.z += (dz / d) * RULES.gullSpeed * 0.7 * speedMult * dt;
        g.y += (5.4 - g.y) * Math.min(1, dt * 2.5);
        g.yaw = Math.atan2(dx, dz);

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
        g.x += (dx / d) * RULES.gullSpeed * speedMult * dt;
        g.z += (dz / d) * RULES.gullSpeed * speedMult * dt;
        g.y += (Math.max(0.85, Math.min(4.5, d * 0.45)) - g.y) * Math.min(1, dt * 4);
        g.yaw = Math.atan2(dx, dz);

        if (d < 0.85) {
          g.carriedFood = f.kind;
          this.foods.splice(foodIdx, 1);
          g.targetFoodId = null;
          g.state = "flee";
          g.fleeTimer = 3.2;
          this.player.anger = Math.min(RULES.maxAnger, this.player.anger + 8);
        }
      }
    }
  }

  private spawnStageContraption(heavy: boolean): void {
    const pool = MOWER_KINDS.filter((k) => {
      const d = MOWERS[k];
      if (heavy) return d.isHeavy;
      if (d.isHeavy) return false;
      if (d.windPushRadius > 0) return this.stageDef.enableLeafBlower;
      if (d.huntsBangs) return this.stageDef.enableHedgeShears;
      return true;
    });
    const kind: MowerKind =
      pool.length > 0 ? this.rng.pick(pool) : (MOWER_KINDS.find((k) => MOWERS[k].isHeavy === heavy) ?? MOWER_KINDS[0]!);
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
      actionTimer: 0,
    });
  }

  private getSeaMistSlowFactor(x: number, z: number): number {
    let slow = 1.0;
    for (const c of this.cows) {
      if (c.state === "lost" || c.state === "departed") continue;
      for (const m of c.mutations) {
        const md = MUTATIONS[m];
        if (md.slowRadius > 0 && dist2(c.x, c.z, x, z) <= md.slowRadius ** 2) {
          slow = Math.min(slow, md.slowFactor);
        }
      }
    }
    return slow;
  }

  private updateMowers(dt: number): void {
    const anom = this.activeAnomaly ? WEIRD_ANOMALIES[this.activeAnomaly] : null;
    const spawnMult = anom ? anom.spawnRateMult : 1;
    const speedMult = (anom ? anom.mowerSpeedMult : 1) * (this.stageDef.isEndless ? 1 + (this.endlessWave - 1) * 0.05 : 1);

    if (this.chapter === "beach_contest" || this.chapter === "boss_battle" || this.chapter === "endless_wave") {
      this.mowerSpawnTimer -= dt * spawnMult;
      if (this.mowerSpawnTimer <= 0) {
        this.mowerSpawnTimer = Math.max(5.8, this.stageDef.mowerSpawnInterval - this.patchesRestored * 0.3);
        const cap = this.stageDef.isEndless
          ? Math.min(6, this.stageDef.maxActiveMowers + Math.floor((this.endlessWave - 1) / 2))
          : this.stageDef.maxActiveMowers;
        if (this.mowers.length < cap) {
          const spawnHeavy = this.stageDef.isEndless && this.endlessWave >= 3 && this.rng.next() < 0.28;
          this.spawnStageContraption(spawnHeavy);
        }
      }
    }

    const p = this.player;
    for (const m of this.mowers) {
      const def = MOWERS[m.kind];
      m.spinPhase += dt * (def.isHeavy ? 11 : 16);
      m.stunTimer = Math.max(0, m.stunTimer - dt);
      m.shredCooldown = Math.max(0, m.shredCooldown - dt);
      m.actionTimer = Math.max(0, m.actionTimer - dt);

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

      const mistSlow = this.getSeaMistSlowFactor(m.x, m.z);
      const effSpeed = def.speed * speedMult * mistSlow;

      // Over-Engineered Hedge-Shears hunt the cow with the highest groomed bangs!
      let targetX: number = RULES.centralX;
      let targetZ: number = RULES.centralZ;
      let huntedCow: CowState | null = null;
      if (def.huntsBangs) {
        let bestGroom = 0.25;
        for (const c of this.cows) {
          if (c.state === "lost" || c.state === "departed") continue;
          if (cowHasMutationFlag(c, (mk) => MUTATIONS[mk].groundHazardImmune)) continue;
          if (c.groomed > bestGroom) {
            bestGroom = c.groomed;
            huntedCow = c;
          }
        }
        if (huntedCow) {
          targetX = huntedCow.x;
          targetZ = huntedCow.z;
        }
      }

      const dx = targetX - m.x;
      const dz = targetZ - m.z;
      const d = Math.hypot(dx, dz) || 1;

      if (huntedCow) {
        if (d > def.radius + 0.95) {
          m.x += (dx / d) * effSpeed * dt;
          m.z += (dz / d) * effSpeed * dt;
          m.yaw = angleLerp(m.yaw, Math.atan2(dx, dz), dt * 7);
        } else if (m.shredCooldown <= 0) {
          // Clack! Snip bangs & re-tangle wool!
          m.shredCooldown = 2.4;
          m.actionTimer = 0.45;
          huntedCow.groomed = Math.max(0.12, huntedCow.groomed - 0.24);
          p.anger = Math.min(RULES.maxAnger, p.anger + RULES.witnessShredAnger);
          this.emit({ type: "woolTangled", cowName: huntedCow.displayName, x: huntedCow.x, z: huntedCow.z });
        }
      } else if (d > RULES.centralRadius + def.radius * 0.6) {
        m.x += (dx / d) * effSpeed * dt;
        m.z += (dz / d) * effSpeed * dt;
        m.yaw = angleLerp(m.yaw, Math.atan2(dx, dz), dt * 6);
      } else {
        this.centralHp = Math.max(0, this.centralHp - def.pastureDps * dt);
        if (m.shredCooldown <= 0) {
          m.shredCooldown = 2.4;
          p.anger = Math.min(RULES.maxAnger, p.anger + RULES.witnessShredAnger * this.getAnomalyAngerBoost());
        }
      }

      // Rogue Brass Leaf-Blower Buggy: blasts swirling wind cones pushing grounded cows & player and re-tangling wool!
      if (def.windPushRadius > 0) {
        m.actionTimer = 0.25;
        const wr2 = def.windPushRadius * def.windPushRadius;
        const fx = Math.sin(m.yaw);
        const fz = Math.cos(m.yaw);
        for (const c of this.cows) {
          if (c.state === "lost" || c.state === "departed") continue;
          if (cowHasMutationFlag(c, (mk) => MUTATIONS[mk].groundHazardImmune)) continue;
          const cdx = c.x - m.x;
          const cdz = c.z - m.z;
          const cd2 = cdx * cdx + cdz * cdz;
          if (cd2 > 0.04 && cd2 <= wr2) {
            const cd = Math.sqrt(cd2);
            const dot = (cdx * fx + cdz * fz) / cd;
            if (dot > 0.35) {
              c.x = clamp(c.x + (cdx / cd) * def.windPushForce * 0.45 * dt, -RULES.beachHalfX + 2, RULES.beachHalfX - 2);
              c.z = clamp(c.z + (cdz / cd) * def.windPushForce * 0.45 * dt, RULES.pastureMinZ + 1.5, RULES.dryMaxZ - 1);
              if (def.tanglesWool) {
                c.groomed = Math.max(0.12, c.groomed - 0.09 * dt);
              }
            }
          }
        }
        // Gently push player back inside the brass wind cone (unless raging/dashing)
        if (p.rageTimer <= 0 && p.dashTimer <= 0) {
          const pdx = p.x - m.x;
          const pdz = p.z - m.z;
          const pd2 = pdx * pdx + pdz * pdz;
          if (pd2 > 0.1 && pd2 <= wr2) {
            const pd = Math.sqrt(pd2);
            if ((pdx * fx + pdz * fz) / pd > 0.4) {
              p.x += (pdx / pd) * def.windPushForce * 0.52 * dt;
              p.z += (pdz / pd) * def.windPushForce * 0.52 * dt;
              this.clampPlayerToZones();
            }
          }
        }
      }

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

  private updateJudgeBoss(dt: number): void {
    const boss = this.judgeBoss;
    const p = this.player;

    // Step active red tape-measure ribbons
    for (let i = this.tapeRibbons.length - 1; i >= 0; i--) {
      const r = this.tapeRibbons[i]!;
      r.life -= dt;
      r.x += r.vx * dt;
      r.z += r.vz * dt;
      if (r.life <= 0 || Math.abs(r.x) > RULES.beachHalfX + 2 || r.z < RULES.pastureMinZ - 2 || r.z > RULES.shoreMaxZ + 2) {
        this.tapeRibbons.splice(i, 1);
        continue;
      }
      if (dist2(r.x, r.z, p.x, p.z) <= (JUDGE_BOSS.ribbonRadius + 0.52) ** 2) {
        if (p.dashTimer > 0 || p.rageTimer > 0) {
          p.anger = Math.min(RULES.maxAnger, p.anger + RULES.closeDodgeAnger);
        } else if (p.invulnTimer <= 0) {
          this.damagePlayer(r.vx, r.vz);
        }
        this.tapeRibbons.splice(i, 1);
      }
    }

    if (!boss.active || boss.defeated) return;

    boss.hitFlashTimer = Math.max(0, boss.hitFlashTimer - dt);
    boss.stunTimer = Math.max(0, boss.stunTimer - dt);
    boss.dazzledTimer = Math.max(0, boss.dazzledTimer - dt);

    if (this.isBossDazzled()) {
      boss.dazzledTimer = Math.max(boss.dazzledTimer, 0.35);
    }

    if (boss.stunTimer > 0) return;

    // Snooty figure-eight carriage patrol across the coastal fairground
    boss.orbitPhase += dt * 0.42;
    const tx = Math.sin(boss.orbitPhase) * 9.5;
    const tz = -1.2 + Math.cos(boss.orbitPhase * 1.4) * 4.2;
    const dx = tx - boss.x;
    const dz = tz - boss.z;
    const d = Math.hypot(dx, dz) || 1;
    boss.x += (dx / d) * JUDGE_BOSS.patrolSpeed * dt;
    boss.z += (dz / d) * JUDGE_BOSS.patrolSpeed * dt;
    boss.yaw = angleLerp(boss.yaw, Math.atan2(dx, dz), dt * 3.5);

    // Sweeping monocle spotlight!
    boss.spotlightYaw =
      Math.atan2(p.x - boss.x, p.z - boss.z) + Math.sin(this.elapsed * JUDGE_BOSS.spotlightSweepSpeed) * 0.65;

    // Grounded cows caught in Lord Archibald's snooty monocle spotlight lose a tiny bit of fluff
    for (const c of this.cows) {
      if (c.state === "lost" || c.state === "departed") continue;
      if (cowHasMutationFlag(c, (mk) => MUTATIONS[mk].groundHazardImmune)) continue;
      const cdx = c.x - boss.x;
      const cdz = c.z - boss.z;
      const cd = Math.hypot(cdx, cdz);
      if (cd > 0.5 && cd <= JUDGE_BOSS.spotlightRange) {
        const ang = Math.atan2(cdx, cdz);
        const diff = Math.abs(((ang - boss.spotlightYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (diff <= JUDGE_BOSS.spotlightHalfAngle) {
          c.groomed = Math.max(0.18, c.groomed - 0.04 * dt);
        }
      }
    }

    // Fire red tape-measure ribbons!
    boss.ribbonCooldown -= dt;
    if (boss.ribbonCooldown <= 0) {
      boss.ribbonCooldown = JUDGE_BOSS.ribbonCooldown;
      const aim = Math.atan2(p.x - boss.x, p.z - boss.z);
      for (const offset of [-0.18, 0, 0.18]) {
        const a = aim + offset;
        this.tapeRibbons.push({
          id: this.nextId++,
          x: boss.x + Math.sin(a) * 1.8,
          z: boss.z + Math.cos(a) * 1.8,
          vx: Math.sin(a) * JUDGE_BOSS.ribbonSpeed,
          vz: Math.cos(a) * JUDGE_BOSS.ribbonSpeed,
          yaw: a,
          life: JUDGE_BOSS.ribbonRange / JUDGE_BOSS.ribbonSpeed,
        });
      }
      this.emit({ type: "bossRibbon", x: boss.x, z: boss.z });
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

          const dx = p.x - r.x;
          const dz = p.z - r.z;
          const d = Math.hypot(dx, dz);
          if (d <= def.shotRange) {
            const angToPlayer = Math.atan2(dx, dz);
            const diff = Math.abs(((angToPlayer - r.aimYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
            if (diff <= def.shotHalfAngle) {
              if (p.dashTimer > 0 || p.rageTimer > 0) {
                p.anger = Math.min(RULES.maxAnger, p.anger + RULES.closeDodgeAnger);
              } else if (p.invulnTimer <= 0) {
                this.damagePlayer(Math.sin(r.aimYaw), Math.cos(r.aimYaw));
              }
            }
          }
        }
        continue;
      }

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

      // Barnacle can also smash into Lord Archibald's Judge-o-Matic Carriage!
      if (
        this.judgeBoss.active &&
        !this.judgeBoss.defeated &&
        dist2(b.x, b.z, this.judgeBoss.x, this.judgeBoss.z) <= (def.radius + JUDGE_BOSS.radius) ** 2
      ) {
        this.damageJudgeBoss(1);
        this.rivalCrashes++;
        b.state = "dizzy";
        b.timer = def.dizzyTime;
        this.emit({ type: "rivalCrash", bonus: def.crashBonusScore, x: b.x, z: b.z });
        return;
      }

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
    p.anger = Math.min(RULES.maxAnger, p.anger + RULES.hitAngerGain * this.getAnomalyAngerBoost());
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
    for (const r of this.tapeRibbons) {
      if (dist2(r.x, r.z, x, z) <= (radius + 1.0) ** 2) return true;
    }
    if (this.judgeBoss.active && !this.judgeBoss.defeated && dist2(this.judgeBoss.x, this.judgeBoss.z, x, z) <= (radius + JUDGE_BOSS.radius) ** 2) {
      return true;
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
    if (this.stageDef.isEndless) return;

    if (this.chapter === "beach_contest") {
      const patchesDone = this.patchesRestored >= this.stageDef.patchesGoal;
      const fairReady =
        this.herdFairValue > this.rivalScore &&
        this.herdFairValue >= this.stageDef.minFairValueGoal &&
        this.brushedCowsCount >= RULES.minBrushedCowsGoal;

      if (patchesDone && fairReady && !this.finalWaveSpawned) {
        this.finalWaveSpawned = true;
        this.finalWaveElapsed = 0;
        this.finalWaveBurstCursor = 0;
        this.chapter = "final_wave";
        this.centralHp = Math.min(RULES.centralMaxHp, this.centralHp + 20);
        this.player.anger = Math.min(RULES.maxAnger, this.player.anger + RULES.rageChargeCost);
        this.spawnDueFinalWaveBursts();
        this.emit({ type: "finalWave" });
        this.emit({ type: "chapter", chapter: "final_wave" });
      }
      return;
    }

    if (this.chapter === "final_wave") {
      this.finalWaveElapsed += _dt;
      this.spawnDueFinalWaveBursts();
      const burstsDone = this.finalWaveBurstCursor >= FINAL_WAVE_BURSTS.length;
      if (burstsDone && this.mowers.length === 0) {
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

  /** Computes cross-generation Gen 1 -> Gen 2 -> Gen 3+ Highland lineage multipliers, heritable mutations & Fair values. */
  private recomputeLineageAndValues(): void {
    const byKind = new Map<CowKind, CowState>();
    for (const c of this.cows) {
      if (!c.isBloomCalf) byKind.set(c.kind, c);
    }

    let totalFair = 0;
    let calmBonus = 0;

    for (const gen of [1, 2, 3] as const) {
      for (const c of this.cows) {
        const def = COWS[c.kind];
        if (def.generation !== gen) continue;
        if (c.state === "lost") {
          c.inheritedBonus = 0;
          c.lineageMultiplier = 1;
          c.mutationMultiplier = 1;
          c.fairValue = 0;
          c.glamourTier = "none";
          continue;
        }
        c.glamourTier = glamourTierOf(c.groomed);

        if (c.groomed >= 0.45) {
          calmBonus += def.calmRadiusBonus;
        }

        // Heritable weird mutations cascade down Gen 1 -> Gen 2 -> Gen 3 once a descendant is brushed (>= 35%)!
        if (def.parents.length > 0 && c.groomed >= 0.35 && c.mutations.length < 3) {
          for (const pid of def.parents) {
            const parent = byKind.get(pid as CowKind);
            if (!parent || parent.state === "lost") continue;
            for (const pm of parent.mutations) {
              if (!c.mutations.includes(pm) && c.mutations.length < 3) {
                c.mutations.push(pm);
                this.mutationsAwakened++;
                this.emit({
                  type: "mutation",
                  cowName: c.displayName,
                  mutation: pm,
                  inherited: true,
                  x: c.x,
                  z: c.z,
                });
              }
            }
          }
        }

        let mutMult = 1;
        for (const m of c.mutations) {
          mutMult *= MUTATIONS[m].fairMultiplier;
        }
        c.mutationMultiplier = Number(mutMult.toFixed(2));

        if (def.parents.length === 0) {
          c.inheritedBonus = 0;
          c.lineageMultiplier = Number(def.fairPerkMultiplier.toFixed(2));
          const groomMult = 1 + c.groomed * 0.78 + (c.friendliness / 100) * 0.85;
          c.fairValue = Math.round((def.baseValue + c.feedBonusValue) * groomMult * def.fairPerkMultiplier * mutMult);
          totalFair += c.fairValue;
        } else {
          let parentScoreSum = 0;
          let parentCount = 0;
          for (const pid of def.parents) {
            const parent = byKind.get(pid as CowKind);
            if (parent && parent.state !== "lost") {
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
          c.fairValue = Math.round((def.baseValue + c.feedBonusValue) * groomMult * c.lineageMultiplier * mutMult);
          totalFair += c.fairValue;
        }
      }
    }

    this.activeCalmRadiusBonus = Number(calmBonus.toFixed(2));
    this.herdFairValue = totalFair;
  }

  get judgeVerdict(): string {
    const live = this.cows.filter((c) => c.state !== "lost");
    return fairJudgeVerdict({
      herdValue: this.herdFairValue,
      crownedCows: live.filter((c) => c.glamourTier === "crown").length,
      shadedCows: live.filter((c) => c.glamourTier === "shades" || c.glamourTier === "crown").length,
      mutations: this.mutationsAwakened,
      mooShockwaves: this.mooShockwavesFired,
    });
  }

  exportLineage(): SavedCowLineage[] {
    return this.cows
      .filter((c) => !c.isBloomCalf)
      .map((c) => ({
        kind: c.kind,
        groomed: Number(c.groomed.toFixed(3)),
        friendliness: Math.round(c.friendliness),
      }));
  }

  private spawnDueFinalWaveBursts(): void {
    while (this.finalWaveBurstCursor < FINAL_WAVE_BURSTS.length) {
      const burst = FINAL_WAVE_BURSTS[this.finalWaveBurstCursor]!;
      if (this.finalWaveElapsed + 1e-6 < burst.delaySec) break;
      for (let i = 0; i < burst.mulchers; i++) this.spawnStageContraption(true);
      for (let i = 0; i < burst.trimmers; i++) this.spawnStageContraption(false);
      this.finalWaveBurstCursor++;
    }
  }

  private updateFluffPuff(dt: number): void {
    const p = this.player;
    const angerRatio = p.anger / RULES.maxAnger;
    const desiredPlayer =
      1 + angerRatio * RULES.angerPuffScale + (p.rageTimer > 0 ? RULES.ragePuffScale : 0);
    p.puffScale += (desiredPlayer - p.puffScale) * Math.min(1, 12 * dt);
    for (const cow of this.cows) {
      const desired = 1 + cow.groomed * RULES.groomPuffScale + angerRatio * 0.06;
      cow.puffScale += (desired - cow.puffScale) * Math.min(1, 10 * dt);
    }
  }

  private checkLoseConditions(): void {
    if (this.over) return;
    if (this.centralHp <= 0) {
      this.triggerLose("pasture");
    } else if (this.aliveCowsCount < RULES.minAliveCows) {
      this.triggerLose("herd");
    } else if (this.player.hearts <= 0) {
      this.triggerLose("hearts");
    } else if (!this.stageDef.isEndless && !CHAPTER_COPY[this.chapter].isIntro && this.beachElapsed >= this.stageDef.tideDeadlineSec) {
      this.triggerLose("tide");
    }
  }

  private triggerLose(reason: LoseReason): void {
    this.over = "lose";
    this.loseReason = reason;
    this.emit({ type: "lose", reason });
  }
}

export function createSim(seed = 1977, stageId: StageId = STAGE_IDS[0]!): HighlandFurySim {
  return new HighlandFurySim(seed, stageId);
}
