import { clamp, clamp01, SeededRng } from "@demos/core";
import { COW_KINDS, COWS, type CowKind } from "../content/cows.ts";
import { FOODS, type FoodKind } from "../content/foods.ts";
import {
  breedCalfRecord,
  computeCowValue,
  LINEAGE_TRAITS,
  type LineageRecord,
  type LineageTraitId,
} from "../content/lineage.ts";
import { RIVALS, type RivalKind } from "../content/rivals.ts";
import { RULES } from "../content/rules.ts";
import type { Chapter } from "../content/story.ts";
import { buildBeach, pickLandFoodKind, pickTideFoodKind, pickZonePoint, type BeachLayout } from "../world/beach.ts";
import type { GlamourTier, LoseReason, SimEvent } from "./events.ts";

export interface SimOptions {
  /** Skip the farmyard intro and start on the beach contest (used by bots/tests). */
  readonly skipIntro?: boolean;
  /** Optional saved lineage carried forward from previous rounds (validated via Zod). */
  readonly savedLineage?: readonly LineageRecord[];
}

export interface SimInput {
  /** Strafe intent relative to look (-1..1). */
  x: number;
  /** Forward/back intent relative to look (-1 = forward / W, +1 = back / S). */
  z: number;
  /** Trigger dodge-dash burst. */
  dash?: boolean;
  /** Trigger toss-feed to a nearby cow. */
  feed?: boolean;
  /** Trigger brush stroke on the cow in front of the player. */
  brush?: boolean;
}

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  hearts: number;
  carrying: FoodKind[];
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;
  brushCooldown: number;
  brushStrokeTimer: number;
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
  /** Unique lineage id shared with the family tree (`founder-0`, `gen2-calf-1`, etc.). */
  id: string;
  /** Base template row in `COWS` (for movement/hunger defaults). */
  kind: CowKind;
  name: string;
  generation: number;
  parentIds: [string, string] | null;
  trait: LineageTraitId;
  coatColor: number;
  patchColor: number;
  isCalf: boolean;
  x: number;
  z: number;
  yaw: number;
  hunger: number;
  friendship: number;
  gloss: number;
  value: number;
  baseValue: number;
  state: "graze" | "chasing" | "departed" | "escort";
  grazeTargetX: number;
  grazeTargetZ: number;
  grazeWait: number;
  chasingGullId: number | null;
  happyTimer: number;
  brushSparkleTimer: number;
  bobPhase: number;
  playerFeeds: number;
  brushCount: number;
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
  state: "forage" | "deliver" | "aim" | "hidden";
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
  readonly lineage: LineageRecord[];
  readonly foods: FoodItem[];
  readonly seagulls: SeagullState[];
  readonly rivals: RivalState[];
  readonly events: SimEvent[];
  chapter: Chapter;
  chapterTimer: number;
  beachElapsed: number;
  gateOpen: boolean;
  endingTimer: number;
  over: "" | "win" | "lose";
  loseReason: LoseReason;
  score: number;
  rivalScore: number;
  herdValue: number;
  brushStrokes: number;
  brushCombo: number;
  brushComboTimer: number;
  calvesBorn: number;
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
  objectivesMet: boolean;
  step(dt: number, input: SimInput): void;
  drainEvents(): SimEvent[];
  exportLineage(): LineageRecord[];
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
export function createSim(seed: number, options: SimOptions = {}): BeachSim {
  const layout = buildBeach(seed);
  const rng = new SeededRng(seed).fork("sim");
  let nextFoodId = 1;
  const skipIntro = Boolean(options.skipIntro);

  const foods: FoodItem[] = [];
  const pushFood = (kind: FoodKind, x: number, z: number) => {
    foods.push({ id: nextFoodId++, kind, x, z, age: 0, targetedByGullId: null });
  };

  if (skipIntro) {
    for (const f of layout.initialFood) pushFood(f.kind, f.x, f.z);
  } else {
    for (const f of layout.farmFood) pushFood(f.kind, f.x, f.z);
  }

  // Rehydrate saved lineage (if any) and seed the 3 founder slots + any grown Gen 2+ heir slots.
  const savedList = options.savedLineage ? options.savedLineage.slice(0, 24) : [];
  const savedById = new Map<string, LineageRecord>();
  for (const rec of savedList) savedById.set(rec.id, rec);

  const lineage: LineageRecord[] = [];
  const startSpawns = skipIntro ? layout.cows : layout.farmCows;

  // Always include the 3 Gen-1 founders in the lineage tree (preserving carried-over friendship/gloss).
  const founderRecords: LineageRecord[] = COW_KINDS.map((kind, idx) => {
    const def = COWS[kind];
    const id = `founder-${idx}`;
    const saved = savedById.get(id);
    const friendship = saved ? clamp(Math.round(Math.max(def.startFriendship, saved.friendship * 0.65 + 12)), 0, 100) : def.startFriendship;
    const gloss = saved ? clamp(Number(Math.max(def.startGloss, saved.gloss * 0.6).toFixed(2)), 0, 1) : def.startGloss;
    const value = computeCowValue({
      baseValue: def.baseValue,
      friendship,
      gloss,
      generation: 1,
      trait: def.founderTrait,
    });
    return {
      id,
      name: def.name,
      generation: 1,
      parentIds: null,
      trait: def.founderTrait,
      coatColor: def.coatColor,
      patchColor: def.patchColor,
      friendship,
      gloss,
      value,
      isCalf: false,
    };
  });
  lineage.push(...founderRecords);

  // Append saved Gen 2+ descendants to the family tree so bloodlines persist across rounds.
  const savedDescendants = savedList.filter((r) => r.generation >= 2 && !founderRecords.some((f) => f.id === r.id));
  for (const desc of savedDescendants) {
    lineage.push({ ...desc, isCalf: false });
  }

  // Pick the 3 active starting herd members: founders by default, or up to 2 prized grown heirs from saved lineage!
  const heirs = savedDescendants
    .slice()
    .sort((a, b) => b.value - a.value || b.generation - a.generation)
    .slice(0, 2);

  const activeRecords: LineageRecord[] = [
    founderRecords[0]!,
    heirs[0] ?? founderRecords[1]!,
    heirs[1] ?? founderRecords[2]!,
  ];

  const cows: CowState[] = startSpawns.map((spawn, idx) => {
    const def = COWS[spawn.kind];
    const rec = activeRecords[idx] ?? founderRecords[idx]!;
    const baseValue = rec.generation > 1 ? RULES.calfBaseValue : def.baseValue;
    const startFriendship = clamp(Math.round(rec.friendship), 0, 100);
    const startGloss = clamp(rec.gloss, 0, 1);
    const value = computeCowValue({
      baseValue,
      friendship: startFriendship,
      gloss: startGloss,
      generation: rec.generation,
      trait: rec.trait,
    });
    return {
      id: rec.id,
      kind: spawn.kind,
      name: rec.name,
      generation: rec.generation,
      parentIds: rec.parentIds,
      trait: rec.trait,
      coatColor: rec.coatColor,
      patchColor: rec.patchColor,
      isCalf: false,
      x: spawn.x,
      z: spawn.z,
      yaw: rng.range(-Math.PI, Math.PI),
      hunger: def.startHunger,
      friendship: startFriendship,
      gloss: startGloss,
      value,
      baseValue,
      state: "graze",
      grazeTargetX: spawn.x,
      grazeTargetZ: spawn.z,
      grazeWait: rng.range(0.8, 2.5),
      chasingGullId: null,
      happyTimer: 0,
      brushSparkleTimer: 0,
      bobPhase: rng.range(0, Math.PI * 2),
      playerFeeds: 0,
      brushCount: 0,
    };
  });

  const bredPairs = new Set<string>();
  let calfCounter = savedDescendants.length + 1;

  const seagulls: SeagullState[] = Array.from({ length: RULES.seagullCount }, (_, idx) => {
    const angle = (idx / RULES.seagullCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const radius = rng.range(7.5, 13.5);
    return {
      id: idx + 1,
      x: Math.cos(angle) * radius,
      y: 4.2,
      z: skipIntro ? Math.sin(angle) * 6 - 1.5 : RULES.farmMinZ - 4 - idx,
      yaw: angle + Math.PI * 0.5,
      state: "patrol",
      targetFoodId: null,
      grabTimer: 0,
      cooldown: skipIntro ? 1.6 + idx * 1.4 : 99,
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
    state: skipIntro ? "forage" : "hidden",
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
    x: skipIntro ? 0 : 0.2,
    z: skipIntro ? -1.2 : -29.5,
    vx: 0,
    vz: 0,
    yaw: skipIntro ? 0 : Math.PI,
    pitch: 0,
    hearts: RULES.playerMaxHearts,
    carrying: [],
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 0,
    dashDirZ: 1,
    brushCooldown: 0,
    brushStrokeTimer: 0,
    invulnTimer: 0,
    knockVx: 0,
    knockVz: 0,
    hopPhase: 0,
  };

  let landSpawnTimer = RULES.dryFoodSpawnSeconds * 0.7;
  let lastTideRising = Math.sin(layout.tidePhaseOffset) > 0;
  let pathFoodSpawned = false;
  let beachFoodSpawned = false;
  let introFeeds = 0;

  function computeHerdValue(): number {
    let total = 0;
    for (const cow of cows) {
      if (cow.state !== "departed") total += cow.value;
    }
    return total;
  }

  function syncLineageRecord(cow: CowState): void {
    const idx = lineage.findIndex((r) => r.id === cow.id);
    const updated: LineageRecord = {
      id: cow.id,
      name: cow.name,
      generation: cow.generation,
      parentIds: cow.parentIds,
      trait: cow.trait,
      coatColor: cow.coatColor,
      patchColor: cow.patchColor,
      friendship: Math.round(cow.friendship),
      gloss: Number(cow.gloss.toFixed(2)),
      value: cow.value,
      isCalf: cow.isCalf,
    };
    if (idx >= 0) lineage[idx] = updated;
    else if (lineage.length < 24) lineage.push(updated);
  }

  const sim: BeachSim = {
    layout,
    seed,
    player,
    cows,
    lineage,
    foods,
    seagulls,
    rivals,
    events: [],
    chapter: skipIntro ? "beach_play" : "farm_feed",
    chapterTimer: 0,
    beachElapsed: 0,
    gateOpen: false,
    endingTimer: 0,
    over: "",
    loseReason: "",
    score: 0,
    rivalScore: 0,
    herdValue: computeHerdValue(),
    brushStrokes: 0,
    brushCombo: 0,
    brushComboTimer: 0,
    calvesBorn: 0,
    hits: 0,
    elapsed: 0,
    timeLeft: skipIntro ? RULES.roundSeconds : 0,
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
    objectivesMet: false,

    drainEvents(): SimEvent[] {
      if (sim.events.length === 0) return [];
      const copy = sim.events.slice();
      sim.events.length = 0;
      return copy;
    },

    exportLineage(): LineageRecord[] {
      for (const cow of sim.cows) syncLineageRecord(cow);
      return sim.lineage.slice(0, 24).map((r) => ({ ...r }));
    },

    step(dt: number, input: SimInput): void {
      if (sim.over) return;
      const stepDt = Math.min(Math.max(dt, 0), 0.1);
      sim.elapsed += stepDt;
      sim.chapterTimer += stepDt;

      if (sim.chapter === "ending") {
        sim.endingTimer += stepDt;
        updateEnding(stepDt);
        if (sim.endingTimer >= RULES.endingSeconds) {
          const kept = sim.cows.filter((c) => c.state !== "departed").length;
          sim.score += kept * RULES.cowKeptEndBonus + player.hearts * RULES.heartEndBonus + RULES.gateEscapeBonus;
          sim.herdValue = computeHerdValue();
          endRound("win", "");
        }
        return;
      }

      const onBeach = sim.chapter === "beach_play" || sim.chapter === "gate_open" || sim.chapter === "beach_arrive";
      if (onBeach && sim.chapter !== "beach_arrive") {
        sim.beachElapsed += stepDt;
        sim.timeLeft = Math.max(0, RULES.roundSeconds - sim.beachElapsed);
      }

      if (onBeach) {
        updateTide(stepDt);
        if (sim.chapter === "beach_play" || sim.chapter === "gate_open") {
          landSpawnTimer -= stepDt;
          if (landSpawnTimer <= 0) {
            landSpawnTimer = RULES.dryFoodSpawnSeconds;
            if (sim.foods.length < RULES.maxFoodOnBeach) {
              const kind = pickLandFoodKind(rng);
              const pt = pickZonePoint(rng, FOODS[kind].zone);
              pushFood(kind, pt.x, pt.z);
            }
          }
        }
      }

      updatePlayer(stepDt, input);
      if (sim.chapter === "gull_raid" || onBeach) updateSeagulls(stepDt);
      updateCows(stepDt);
      tryBreedCalf();
      if (sim.chapter === "beach_play" || sim.chapter === "gate_open") updateRivals(stepDt);
      sim.herdValue = computeHerdValue();
      updateDanger();
      advanceChapters();
      checkLoseWin();
    },
  };

  if (skipIntro) {
    sim.events.push({ type: "chapter", chapter: "beach_play" });
  } else {
    sim.events.push({ type: "chapter", chapter: "farm_feed" });
  }

  function setChapter(next: Chapter): void {
    if (sim.chapter === next) return;
    sim.chapter = next;
    sim.chapterTimer = 0;
    sim.events.push({ type: "chapter", chapter: next });
  }

  function endRound(result: "win" | "lose", reason: LoseReason): void {
    if (sim.over) return;
    for (const cow of sim.cows) syncLineageRecord(cow);
    sim.herdValue = computeHerdValue();
    sim.over = result;
    sim.loseReason = reason;
    sim.events.push({ type: "roundEnd", result, score: sim.score, herdValue: sim.herdValue, reason });
  }

  function objectivesReady(): boolean {
    if (sim.playerFeeds < RULES.minFeedsToWin) return false;
    if (sim.score <= sim.rivalScore) return false;
    // The 3 core herd cows must each have been fed at least minFeedsPerCow times.
    for (const cow of sim.cows) {
      if (cow.isCalf) continue;
      if (cow.playerFeeds < RULES.minFeedsPerCow) return false;
    }
    return true;
  }

  function cowsAtGate(): number {
    return sim.cows.filter((c) => c.state !== "departed" && Math.hypot(c.x - RULES.gateX, c.z - RULES.gateZ) <= RULES.gateCowRadius).length;
  }

  function playerAtGate(): boolean {
    return Math.hypot(player.x - RULES.gateX, player.z - RULES.gateZ) <= RULES.gatePlayerRadius;
  }

  function tryBreedCalf(): void {
    if (sim.cows.length >= RULES.maxActiveCows) return;
    if (sim.chapter !== "beach_play" && sim.chapter !== "gate_open" && sim.chapter !== "farm_feed") return;

    const eligible = sim.cows.filter(
      (c) =>
        !c.isCalf &&
        c.state !== "departed" &&
        c.friendship >= RULES.calfFriendshipThreshold &&
        c.hunger >= RULES.calfHungerThreshold,
    );
    if (eligible.length < 2) return;

    for (let i = 0; i < eligible.length; i++) {
      for (let j = i + 1; j < eligible.length; j++) {
        const a = eligible[i]!;
        const b = eligible[j]!;
        const pairKey = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
        if (bredPairs.has(pairKey)) continue;
        bredPairs.add(pairKey);

        syncLineageRecord(a);
        syncLineageRecord(b);
        const recA = sim.lineage.find((r) => r.id === a.id)!;
        const recB = sim.lineage.find((r) => r.id === b.id)!;
        const existingNames = new Set(sim.lineage.map((r) => r.name));
        const calfRec = breedCalfRecord({
          rng,
          parentA: recA,
          parentB: recB,
          existingNames,
          baseValue: RULES.calfBaseValue,
          calfIndex: calfCounter++,
        });

        const cx = clamp((a.x + b.x) * 0.5 + rng.range(-1.1, 1.1), -RULES.beachHalfX + 2.5, RULES.beachHalfX - 2.5);
        const cz = clamp(
          (a.z + b.z) * 0.5 + rng.range(-0.8, 0.8),
          sim.chapter === "farm_feed" ? RULES.farmMinZ + 3 : RULES.duneMaxZ + 0.8,
          sim.chapter === "farm_feed" ? RULES.farmMaxZ - 1.5 : RULES.dryMaxZ - 0.8,
        );

        const calfState: CowState = {
          id: calfRec.id,
          kind: a.kind,
          name: calfRec.name,
          generation: calfRec.generation,
          parentIds: calfRec.parentIds,
          trait: calfRec.trait,
          coatColor: calfRec.coatColor,
          patchColor: calfRec.patchColor,
          isCalf: true,
          x: cx,
          z: cz,
          yaw: a.yaw,
          hunger: 88,
          friendship: calfRec.friendship,
          gloss: calfRec.gloss,
          value: calfRec.value,
          baseValue: RULES.calfBaseValue,
          state: sim.chapter === "gate_open" ? "escort" : "graze",
          grazeTargetX: cx,
          grazeTargetZ: cz,
          grazeWait: 1.2,
          chasingGullId: null,
          happyTimer: 1.6,
          brushSparkleTimer: 2.0,
          bobPhase: 0,
          playerFeeds: 0,
          brushCount: 0,
        };

        sim.cows.push(calfState);
        syncLineageRecord(calfState);
        sim.calvesBorn++;
        sim.score += RULES.calfBornScoreBonus;
        sim.herdValue = computeHerdValue();
        sim.events.push({
          type: "calfBorn",
          calfId: calfState.id,
          calfName: calfState.name,
          generation: calfState.generation,
          parentNames: [a.name, b.name],
          trait: calfState.trait,
          value: calfState.value,
          x: cx,
          z: cz,
        });
        return;
      }
    }
  }

  function advanceChapters(): void {
    if (sim.chapter === "farm_feed") {
      if (introFeeds >= 1 || sim.chapterTimer >= RULES.introFarmSoftSeconds) {
        for (const gull of sim.seagulls) {
          gull.cooldown = 0.2;
          gull.z = RULES.farmMinZ + rng.range(2, 6);
          gull.x = rng.range(-6, 6);
          gull.y = 3.8;
        }
        setChapter("gull_raid");
      }
      return;
    }

    if (sim.chapter === "gull_raid") {
      const cowsSouth = sim.cows.filter((c) => c.z > RULES.farmMaxZ - 1.5).length;
      if (cowsSouth >= 2 || sim.chapterTimer >= RULES.introRaidSeconds) {
        if (!pathFoodSpawned) {
          pathFoodSpawned = true;
          for (const f of layout.pathFood) pushFood(f.kind, f.x, f.z);
        }
        for (const cow of sim.cows) {
          if (cow.state === "departed") continue;
          cow.grazeTargetX = COWS[cow.kind].homeX * 0.35;
          cow.grazeTargetZ = RULES.duneMinZ - 1.5;
          cow.grazeWait = 0.2;
        }
        setChapter("coast_path");
      }
      return;
    }

    if (sim.chapter === "coast_path") {
      const nearBeach = player.z > RULES.duneMinZ - 2.5;
      const cowsNear = sim.cows.filter((c) => c.z > RULES.duneMinZ - 3).length;
      if ((nearBeach && cowsNear >= 1) || sim.chapterTimer >= RULES.introPathSeconds) {
        for (const cow of sim.cows) {
          if (cow.state === "departed") continue;
          const beach = layout.cows.find((c) => c.kind === cow.kind);
          if (beach) {
            cow.x = beach.x + (cow.isCalf ? 1.5 : 0);
            cow.z = beach.z + (cow.isCalf ? 1.0 : 0);
            cow.grazeTargetX = cow.x;
            cow.grazeTargetZ = cow.z;
          }
          cow.state = "graze";
        }
        if (!beachFoodSpawned) {
          beachFoodSpawned = true;
          sim.foods.length = 0;
          for (const f of layout.initialFood) pushFood(f.kind, f.x, f.z);
        }
        for (const rival of sim.rivals) rival.state = "forage";
        for (const gull of sim.seagulls) {
          gull.cooldown = 1.2 + rng.range(0, 1.5);
          gull.state = "patrol";
          gull.carriedFood = null;
        }
        if (player.z < RULES.duneMinZ) {
          player.z = RULES.duneMinZ + 1.5;
          player.x = clamp(player.x, -6, 6);
        }
        setChapter("beach_arrive");
      }
      return;
    }

    if (sim.chapter === "beach_arrive") {
      if (sim.chapterTimer >= RULES.introArriveSeconds) {
        sim.beachElapsed = 0;
        sim.timeLeft = RULES.roundSeconds;
        setChapter("beach_play");
      }
      return;
    }

    if (sim.chapter === "beach_play") {
      if (objectivesReady()) {
        sim.objectivesMet = true;
        sim.gateOpen = true;
        for (const cow of sim.cows) {
          if (cow.state === "departed") continue;
          cow.state = "escort";
          cow.grazeTargetX = RULES.gateX + rng.range(-1.5, 1.5);
          cow.grazeTargetZ = RULES.gateZ;
        }
        sim.events.push({ type: "gateOpened", x: RULES.gateX, z: RULES.gateZ });
        setChapter("gate_open");
      }
      return;
    }

    if (sim.chapter === "gate_open") {
      if (playerAtGate() && cowsAtGate() >= RULES.minCowsAtGateToWin) {
        setChapter("ending");
        const thief = sim.seagulls[0];
        if (thief) {
          thief.x = RULES.gateX + 1.5;
          thief.z = RULES.gateZ - 1.2;
          thief.y = 2.2;
          thief.state = "swoop";
          thief.carriedFood = null;
        }
        const chaser = sim.cows.find((c) => c.state !== "departed");
        if (chaser && thief) {
          chaser.state = "chasing";
          chaser.chasingGullId = thief.id;
        }
      }
    }
  }

  function checkLoseWin(): void {
    if (sim.chapter === "ending" || sim.over) return;
    const departedCore = sim.cows.filter((c) => !c.isCalf && c.state === "departed").length;
    if (player.hearts <= 0) {
      endRound("lose", "shotgun-knockout");
      return;
    }
    if (departedCore >= RULES.maxCowsLostBeforeLose) {
      endRound("lose", "cows-wandered");
      return;
    }
    if ((sim.chapter === "beach_play" || sim.chapter === "gate_open") && sim.timeLeft <= 0) {
      endRound("lose", "tide-deadline");
    }
  }

  function updateTide(stepDt: number): void {
    sim.tidePhase += (stepDt * Math.PI * 2) / RULES.tideCycleSeconds;
    sim.tideLevel = 0.5 - 0.5 * Math.cos(sim.tidePhase);
    sim.tideZ = RULES.tideLowZ + (RULES.tideHighZ - RULES.tideLowZ) * sim.tideLevel;
    sim.tideRising = Math.sin(sim.tidePhase) > 0;
    if (lastTideRising && !sim.tideRising) spawnTideBatch();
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
  }

  function updateDanger(): void {
    const aimingCount = sim.rivals.filter((r) => r.state === "aim").length;
    const swoopingCount = sim.seagulls.filter((g) => g.state === "swoop" || g.state === "grab").length;
    const activeCows = sim.cows.filter((c) => c.state !== "departed");
    const lowestHunger = activeCows.length > 0 ? Math.min(...activeCows.map((c) => c.hunger)) : 0;
    const hungerStress = clamp01((52 - lowestHunger) / 42);
    const tideStress = sim.tideRising && sim.tideLevel > 0.55 ? (sim.tideLevel - 0.55) * 0.9 : 0;
    const chapterBoost = sim.chapter === "gull_raid" ? 0.35 : sim.chapter === "gate_open" ? 0.25 : 0;
    sim.danger = clamp01(aimingCount * 0.48 + swoopingCount * 0.16 + hungerStress * 0.55 + tideStress * 0.35 + chapterBoost);
  }

  function updateEnding(dt: number): void {
    for (const cow of sim.cows) {
      if (cow.state === "departed") continue;
      cow.bobPhase += dt * 10;
      if (cow.state === "chasing") {
        const gull = sim.seagulls.find((g) => g.id === cow.chasingGullId);
        if (gull) {
          const dx = gull.x - cow.x;
          const dz = gull.z - cow.z;
          const d = Math.hypot(dx, dz) || 1;
          cow.x += (dx / d) * COWS[cow.kind].chaseSpeed * dt;
          cow.z += (dz / d) * COWS[cow.kind].chaseSpeed * dt;
          cow.yaw = Math.atan2(dx, dz);
          gull.x += (dx / d) * RULES.seagullFleeSpeed * 0.7 * dt;
          gull.z += (dz / d) * RULES.seagullFleeSpeed * 0.7 * dt;
          gull.y = Math.min(5.5, gull.y + dt * 3);
          gull.state = "flee";
          gull.yaw = Math.atan2(dx, dz);
        }
      } else {
        cow.x += (RULES.gateX - cow.x) * Math.min(1, dt * 1.5);
        cow.z += (RULES.gateZ - 1.5 - cow.z) * Math.min(1, dt * 1.5);
      }
    }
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
      const z = clamp(pt.z, RULES.dryMaxZ + 1.0, Math.min(RULES.shoreMaxZ - 1.5, sim.tideZ - 1.0));
      pushFood(kind, pt.x, z);
    }
  }

  function playBounds(): { minZ: number; maxZ: number } {
    if (sim.chapter === "farm_feed" || sim.chapter === "gull_raid") {
      return { minZ: RULES.farmMinZ + RULES.playerRadius, maxZ: RULES.farmMaxZ + 1.5 };
    }
    if (sim.chapter === "coast_path") {
      return { minZ: RULES.farmMaxZ - 1.5, maxZ: RULES.duneMinZ + 2.5 };
    }
    const maxZ = Math.min(RULES.shoreMaxZ, sim.tideZ + 0.5);
    return { minZ: RULES.duneMinZ + RULES.playerRadius, maxZ: maxZ - RULES.playerRadius };
  }

  function refreshCowValue(cow: CowState): void {
    cow.value = computeCowValue({
      baseValue: cow.baseValue,
      friendship: cow.friendship,
      gloss: cow.gloss,
      generation: cow.generation,
      trait: cow.trait,
    });
    syncLineageRecord(cow);
  }

  function updatePlayer(dt: number, input: SimInput): void {
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    if (player.brushCooldown > 0) player.brushCooldown = Math.max(0, player.brushCooldown - dt);
    if (player.brushStrokeTimer > 0) player.brushStrokeTimer = Math.max(0, player.brushStrokeTimer - dt);
    if (sim.brushComboTimer > 0) {
      sim.brushComboTimer = Math.max(0, sim.brushComboTimer - dt);
      if (sim.brushComboTimer <= 0) sim.brushCombo = 0;
    }

    const forwardX = Math.sin(player.yaw);
    const forwardZ = Math.cos(player.yaw);
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);
    const wishX = rightX * input.x + forwardX * -input.z;
    const wishZ = rightZ * input.x + forwardZ * -input.z;
    const len = Math.hypot(wishX, wishZ);
    const ix = len > 1e-4 ? wishX / Math.max(1, len) : 0;
    const iz = len > 1e-4 ? wishZ / Math.max(1, len) : 0;

    if (input.dash && player.dashCooldown <= 0 && player.dashTimer <= 0) {
      player.dashTimer = RULES.dashSeconds;
      player.dashCooldown = RULES.dashCooldownSeconds;
      if (len > 1e-4) {
        player.dashDirX = ix;
        player.dashDirZ = iz;
      } else {
        player.dashDirX = forwardX;
        player.dashDirZ = forwardZ;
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

    const decay = Math.exp(-RULES.knockbackDecay * dt);
    player.knockVx *= decay;
    player.knockVz *= decay;

    player.x += (player.vx + player.knockVx) * dt;
    player.z += (player.vz + player.knockVz) * dt;

    const bounds = playBounds();
    player.x = clamp(player.x, -RULES.beachHalfX + RULES.playerRadius, RULES.beachHalfX - RULES.playerRadius);
    player.z = clamp(player.z, bounds.minZ, bounds.maxZ);

    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 0.25) player.hopPhase += dt * (player.dashTimer > 0 ? 18 : 11);

    // Brushing mechanic (F or Left-Click near a cow): raises friendship, coat gloss, and Fair Gold value!
    if (input.brush && player.brushCooldown <= 0) {
      let bestCow: CowState | null = null;
      let bestRank = Number.POSITIVE_INFINITY;
      for (const cow of sim.cows) {
        if (cow.state === "departed") continue;
        const dx = cow.x - player.x;
        const dz = cow.z - player.z;
        const d = Math.hypot(dx, dz);
        if (d > RULES.brushRadius) continue;
        const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - player.yaw));
        const rank = d * 2 + (ang <= RULES.brushAimHalfAngle ? ang * 3 : ang * 14);
        if (rank < bestRank) {
          bestRank = rank;
          bestCow = cow;
        }
      }
      if (bestCow) {
        player.brushCooldown = RULES.brushCooldownSeconds;
        player.brushStrokeTimer = RULES.brushStrokeSeconds;
        const trait = LINEAGE_TRAITS[bestCow.trait];
        const prevGloss = bestCow.gloss;
        bestCow.friendship = clamp(bestCow.friendship + RULES.brushFriendshipGain * trait.friendshipGainFactor, 0, 100);
        bestCow.gloss = clamp(bestCow.gloss + RULES.brushGlossGain * trait.glossGainFactor, 0, 1);
        bestCow.happyTimer = 1.15;
        bestCow.brushSparkleTimer = 1.9;
        bestCow.brushCount++;
        refreshCowValue(bestCow);
        sim.brushStrokes++;
        sim.brushCombo = sim.brushComboTimer > 0 ? Math.min(8, sim.brushCombo + 1) : 1;
        sim.brushComboTimer = RULES.brushComboWindowSeconds;

        const glamourTier: GlamourTier =
          bestCow.gloss >= RULES.crownGlossThreshold
            ? "crown"
            : bestCow.gloss >= RULES.shadesGlossThreshold
              ? "shades"
              : "none";
        const newlyUnlockedTier: GlamourTier =
          prevGloss < RULES.crownGlossThreshold && bestCow.gloss >= RULES.crownGlossThreshold
            ? "crown"
            : prevGloss < RULES.shadesGlossThreshold && bestCow.gloss >= RULES.shadesGlossThreshold
              ? "shades"
              : "none";
        const tierBonus = newlyUnlockedTier !== "none" ? RULES.glamourTierBonusPoints : 0;
        const comboBonus = Math.min(4, Math.max(0, sim.brushCombo - 1));
        sim.score += Math.round(RULES.brushScorePoints * (1 + bestCow.gloss * 0.5)) + comboBonus + tierBonus;
        sim.events.push({
          type: "brush",
          cowId: bestCow.id,
          cowName: bestCow.name,
          friendship: Math.round(bestCow.friendship),
          gloss: Number(bestCow.gloss.toFixed(2)),
          value: bestCow.value,
          combo: sim.brushCombo,
          glamourTier,
          newlyUnlockedTier,
          x: bestCow.x,
          z: bestCow.z,
        });
      } else {
        // Still show a gentle brush swish even if slightly out of reach so the input feels responsive.
        player.brushCooldown = RULES.brushCooldownSeconds * 0.6;
        player.brushStrokeTimer = RULES.brushStrokeSeconds * 0.7;
      }
    }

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

    if (player.carrying.length > 0) {
      const reach = input.feed ? RULES.tossFeedRadius : RULES.autoFeedRadius;
      let targetCow: CowState | null = null;
      let bestScore = Number.POSITIVE_INFINITY;
      for (const cow of sim.cows) {
        if (cow.state === "departed") continue;
        const dx = cow.x - player.x;
        const dz = cow.z - player.z;
        const d = Math.hypot(dx, dz);
        if (d > reach) continue;
        const ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - player.yaw));
        const aheadBias = input.feed && ang > RULES.tossAimHalfAngle ? 40 : ang * 8;
        const priority = cow.hunger + d * 4 + aheadBias - cow.playerFeeds * 6;
        if (priority < bestScore) {
          bestScore = priority;
          targetCow = cow;
        }
      }
      if (targetCow) {
        const foodKind = player.carrying.shift()!;
        const food = FOODS[foodKind];
        const trait = LINEAGE_TRAITS[targetCow.trait];
        const rescue = targetCow.hunger < RULES.hungryRescueThreshold;
        targetCow.hunger = Math.min(100, targetCow.hunger + food.nutrition);
        targetCow.friendship = clamp(targetCow.friendship + RULES.feedFriendshipGain * trait.friendshipGainFactor, 0, 100);
        targetCow.happyTimer = 1.1;
        refreshCowValue(targetCow);
        const friendBonus = 1 + (targetCow.friendship / 100) * 0.55;
        const points = Math.round((food.points + (rescue ? RULES.hungryRescueBonus : 0)) * friendBonus * trait.feedScoreFactor);
        sim.score += points;
        sim.playerFeeds++;
        targetCow.playerFeeds++;
        if (sim.chapter === "farm_feed") introFeeds++;
        sim.events.push({
          type: "feed",
          cow: targetCow.kind,
          cowName: targetCow.name,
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
        const dz = gull.z - (sim.chapter === "gull_raid" ? RULES.farmMinZ - 10 : 22);
        const d = Math.hypot(dx, dz) || 1;
        gull.x += (dx / d) * RULES.seagullFleeSpeed * dt;
        gull.z += (dz / d) * RULES.seagullFleeSpeed * dt;
        gull.y = Math.min(6.2, gull.y + dt * 4.5);
        gull.yaw = Math.atan2(dx, dz);
        if (Math.abs(gull.z) > 40 || Math.abs(gull.x) > RULES.beachHalfX + 8) {
          gull.state = "patrol";
          gull.carriedFood = null;
          gull.cooldown = RULES.seagullCooldownSeconds + rng.range(0, 1.5);
          gull.patrolAngle = rng.range(0, Math.PI * 2);
          if (sim.chapter === "gull_raid") {
            gull.x = rng.range(-8, 8);
            gull.z = RULES.farmMinZ + 2;
          } else {
            gull.x = Math.cos(gull.patrolAngle) * gull.patrolRadius;
            gull.z = Math.sin(gull.patrolAngle) * 6 - 1;
          }
          gull.y = 4.4;
        }
        continue;
      }

      if (gull.state === "patrol") {
        gull.cooldown = Math.max(0, gull.cooldown - dt);
        gull.patrolAngle += dt * 0.55;
        const tx =
          sim.chapter === "gull_raid"
            ? Math.cos(gull.patrolAngle) * 6
            : Math.cos(gull.patrolAngle) * gull.patrolRadius;
        const tz =
          sim.chapter === "gull_raid"
            ? RULES.farmMinZ + 5 + Math.sin(gull.patrolAngle) * 3
            : Math.sin(gull.patrolAngle) * 6.5 - 1.2;
        const dx = tx - gull.x;
        const dz = tz - gull.z;
        const d = Math.hypot(dx, dz) || 1;
        gull.x += (dx / d) * Math.min(d, RULES.seagullCruiseSpeed * dt);
        gull.z += (dz / d) * Math.min(d, RULES.seagullCruiseSpeed * dt);
        gull.y += (4.3 - gull.y) * Math.min(1, dt * 3);
        if (d > 0.2) gull.yaw = Math.atan2(dx, dz);

        if (gull.cooldown <= 0 && sim.foods.length > 0) {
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
    const intro = sim.chapter === "farm_feed" || sim.chapter === "gull_raid" || sim.chapter === "coast_path";
    for (const cow of sim.cows) {
      const def = COWS[cow.kind];
      const trait = LINEAGE_TRAITS[cow.trait];
      if (cow.happyTimer > 0) cow.happyTimer = Math.max(0, cow.happyTimer - dt);
      if (cow.brushSparkleTimer > 0) cow.brushSparkleTimer = Math.max(0, cow.brushSparkleTimer - dt);

      if (cow.state === "departed") {
        cow.z -= 3.2 * dt;
        cow.yaw = Math.PI;
        cow.bobPhase += dt * 7;
        continue;
      }

      if (cow.gloss > 0.14 && cow.brushSparkleTimer <= 0 && !intro) {
        cow.gloss = Math.max(0.14, cow.gloss - RULES.glossDecayPerSecond * dt);
        refreshCowValue(cow);
      }

      const drain = def.drainPerSecond * (intro ? def.introDrainFactor : cow.isCalf ? 0.55 : 1);
      if (sim.chapter !== "beach_arrive" && sim.chapter !== "ending") {
        cow.hunger = Math.max(0, cow.hunger - drain * dt);
      }
      if (cow.hunger <= 0 && !intro) {
        cow.state = "departed";
        cow.chasingGullId = null;
        sim.events.push({ type: "cowLost", cow: cow.kind, cowName: cow.name, x: cow.x, z: cow.z });
        continue;
      }

      if (cow.state === "escort" || (sim.chapter === "gate_open" && cow.state === "graze")) {
        cow.state = "escort";
        const tx = RULES.gateX + Math.sign(def.homeX || 0) * (cow.isCalf ? 0.6 : 1.2);
        const tz = RULES.gateZ;
        const dx = tx - cow.x;
        const dz = tz - cow.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.4) {
          const step = Math.min(d, def.grazeSpeed * 1.35 * dt);
          cow.x += (dx / d) * step;
          cow.z += (dz / d) * step;
          cow.yaw = Math.atan2(dx, dz);
          cow.bobPhase += dt * 8;
        }
      }

      let targetGull: SeagullState | null = null;
      if (cow.chasingGullId !== null) {
        const current = sim.seagulls.find((g) => g.id === cow.chasingGullId);
        if (current && (current.state === "swoop" || current.state === "grab" || sim.chapter === "gull_raid")) {
          targetGull = current;
        } else {
          cow.chasingGullId = null;
        }
      }
      if (!targetGull && (sim.chapter === "gull_raid" || sim.chapter === "beach_play" || sim.chapter === "gate_open")) {
        let bestDist: number = def.gullDetectRadius * trait.chaseRangeFactor;
        for (const gull of sim.seagulls) {
          if (gull.state !== "swoop" && gull.state !== "grab" && !(sim.chapter === "gull_raid" && gull.carriedFood)) continue;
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
        cow.yaw = Math.atan2(dx, dz);
        cow.bobPhase += dt * 15;

        if (d <= RULES.cowScareRadius) {
          if (targetGull.targetFoodId !== null) {
            const food = sim.foods.find((f) => f.id === targetGull!.targetFoodId);
            if (food) food.targetedByGullId = null;
          }
          targetGull.targetFoodId = null;
          targetGull.state = "flee";
          cow.chasingGullId = null;
          cow.state = sim.chapter === "gate_open" ? "escort" : "graze";
          cow.happyTimer = 0.8;
          sim.cowChases++;
          if (!intro) sim.score += RULES.cowChaseBonus;
          sim.events.push({ type: "cowChase", cow: cow.kind, cowName: cow.name, x: cow.x, z: cow.z });
        }
        continue;
      }

      if (cow.state === "escort") continue;

      cow.state = "graze";
      cow.grazeWait -= dt;
      const dx = cow.grazeTargetX - cow.x;
      const dz = cow.grazeTargetZ - cow.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        const step = Math.min(d, def.grazeSpeed * (sim.chapter === "coast_path" || sim.chapter === "gull_raid" ? 1.6 : 1) * dt);
        cow.x += (dx / d) * step;
        cow.z += (dz / d) * step;
        cow.yaw = moveTowardAngle(cow.yaw, Math.atan2(dx, dz), dt * 4.5);
        cow.bobPhase += dt * 6;
      } else if (cow.grazeWait <= 0) {
        if (sim.chapter === "farm_feed") {
          cow.grazeTargetX = clamp(def.farmHomeX + rng.range(-2.5, 2.5), -10, 10);
          cow.grazeTargetZ = clamp(def.farmHomeZ + rng.range(-2.0, 2.0), RULES.farmMinZ + 3, RULES.farmMaxZ - 1.5);
        } else if (sim.chapter === "coast_path") {
          cow.grazeTargetX = clamp(def.homeX * 0.25 + rng.range(-2, 2), -8, 8);
          cow.grazeTargetZ = Math.min(RULES.duneMinZ - 0.5, cow.z + rng.range(2.5, 4.5));
        } else {
          cow.grazeTargetX = clamp(def.homeX + rng.range(-4.5, 4.5), -RULES.beachHalfX + 2.5, RULES.beachHalfX - 2.5);
          cow.grazeTargetZ = clamp(def.homeZ + rng.range(-3.0, 3.2), RULES.duneMaxZ + 0.8, RULES.dryMaxZ - 0.8);
        }
        cow.grazeWait = rng.range(1.2, 3.2);
      }
    }
  }

  function updateRivals(dt: number): void {
    for (const rival of sim.rivals) {
      if (rival.state === "hidden") continue;
      const def = RIVALS[rival.kind];
      if (rival.reloadTimer > 0) rival.reloadTimer = Math.max(0, rival.reloadTimer - dt);
      if (rival.blastFlashTimer > 0) rival.blastFlashTimer = Math.max(0, rival.blastFlashTimer - dt);

      const distToPlayer = Math.hypot(player.x - rival.x, player.z - rival.z);

      if (rival.state === "aim") {
        rival.aimTimer -= dt;
        const playerAngle = Math.atan2(player.x - rival.x, player.z - rival.z);
        if (rival.aimTimer > def.lockSeconds) {
          rival.aimLocked = false;
          rival.aimYaw = moveTowardAngle(rival.aimYaw, playerAngle, dt * 0.95);
        } else {
          rival.aimLocked = true;
        }
        rival.yaw = rival.aimYaw;

        if (rival.aimTimer <= 0) {
          rival.blastFlashTimer = 0.28;
          rival.blastYaw = rival.aimYaw;
          rival.reloadTimer = def.reloadSeconds;
          rival.state = rival.carrying ? "deliver" : "forage";
          rival.aimLocked = false;
          sim.events.push({ type: "shotgunBlast", rival: rival.kind, x: rival.x, z: rival.z, yaw: rival.aimYaw });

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

            if (player.carrying.length > 0 && sim.foods.length < RULES.maxFoodOnBeach + 2) {
              const dropped = player.carrying.pop()!;
              pushFood(
                dropped,
                clamp(player.x + nx * 1.4, -RULES.beachHalfX + 1.5, RULES.beachHalfX - 1.5),
                clamp(player.z + nz * 1.4, RULES.duneMinZ + 1.5, RULES.dryMaxZ - 0.5),
              );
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

      const anotherRivalAiming = sim.rivals.some((o) => o !== rival && o.state === "aim");
      if (
        sim.beachElapsed >= RULES.firstShotgunGraceSeconds &&
        rival.reloadTimer <= 0 &&
        !anotherRivalAiming &&
        distToPlayer <= def.aimRange &&
        player.invulnTimer <= 0 &&
        sim.chapter !== "gate_open"
      ) {
        rival.state = "aim";
        rival.aimTimer = def.telegraphSeconds;
        rival.aimYaw = Math.atan2(player.x - rival.x, player.z - rival.z);
        rival.aimLocked = false;
        sim.events.push({ type: "shotgunWarn", rival: rival.kind, x: rival.x, z: rival.z });
        continue;
      }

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
          sim.rivalScore += Math.max(1, Math.round(food.points * RULES.rivalScoreFactor));
          sim.events.push({
            type: "rivalFeed",
            rival: rival.kind,
            cow: nearest.kind,
            cowName: nearest.name,
            food: foodKind,
            x: nearest.x,
            z: nearest.z,
          });
        }
        continue;
      }

      rival.state = "forage";
      let target = sim.foods.find((f) => f.id === rival.targetFoodId) ?? null;
      if (!target && sim.foods.length > 0) {
        let bestVal = Number.NEGATIVE_INFINITY;
        for (const item of sim.foods) {
          const fd = FOODS[item.kind];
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
