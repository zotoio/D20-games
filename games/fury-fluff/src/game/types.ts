import type { MowerKind, ObstacleKind, RivalKind } from "../content/entities.ts";

export interface SimInput {
  moveX: number;
  moveZ: number;
  dodge: boolean;
  charge: boolean;
  taunt: boolean;
  calm: boolean;
}

export const EMPTY_INPUT: SimInput = {
  moveX: 0,
  moveZ: 0,
  dodge: false,
  charge: false,
  taunt: false,
  calm: false,
};

export type GameOverState = "" | "win" | "lose";
export type RoundPhase = "restore" | "final_wave";
export type LoseReason = "" | "garden_destroyed" | "player_knocked_out";

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  facingX: number;
  facingZ: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  anger: number;
  seeds: number;
  puffScale: number;
  dodgeTimer: number;
  dodgeCooldown: number;
  dodgeDirX: number;
  dodgeDirZ: number;
  nearDodgeAwarded: boolean;
  chargeTimer: number;
  chargeDirX: number;
  chargeDirZ: number;
  chargeHits: number;
  tauntCooldown: number;
  tauntPulseTimer: number;
  calmFocus: boolean;
  plantingPatchId: number | null;
}

export interface PatchState {
  id: number;
  x: number;
  z: number;
  radius: number;
  state: "damaged" | "restored";
  plantProgress: number;
  shredProgress: number;
}

export interface SeedPodState {
  id: number;
  x: number;
  z: number;
  graceTimer: number;
  sproutIndex: number;
  bobPhase: number;
}

export interface ObstacleState {
  id: number;
  kind: ObstacleKind;
  x: number;
  z: number;
  radius: number;
  height: number;
  broken: boolean;
}

export interface MowerState {
  id: number;
  kind: MowerKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  radius: number;
  hp: number;
  maxHp: number;
  stunTimer: number;
  hitFlash: number;
  tumbleTimer: number;
  tumbleVx: number;
  tumbleVz: number;
  chewingGarden: boolean;
}

export type RivalAiState = "prowl" | "telegraph" | "charge" | "dizzy" | "cooldown";

export interface RivalState {
  id: number;
  kind: RivalKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  state: RivalAiState;
  stateTimer: number;
  dirX: number;
  dirZ: number;
  startX: number;
  startZ: number;
  chargeLeft: number;
  hitPlayerThisCharge: boolean;
  prowlTargetX: number;
  prowlTargetZ: number;
}

export type SimEvent =
  | { kind: "seed_pickup"; x: number; z: number; held: number }
  | { kind: "seed_scatter"; x: number; z: number; count: number }
  | { kind: "plant"; x: number; z: number; restored: number; goal: number }
  | { kind: "dodge"; x: number; z: number; closeCall: boolean }
  | { kind: "taunt"; x: number; z: number; provoked: number }
  | { kind: "puff_charge"; x: number; z: number; angerSpent: number }
  | { kind: "mower_bonk"; x: number; z: number; destroyed: boolean; mowerKind: MowerKind }
  | { kind: "rival_crash"; x: number; z: number; mowerDestroyed: boolean }
  | { kind: "crate_break"; x: number; z: number; seedsDropped: number }
  | { kind: "garden_hit"; x: number; z: number; gardenHp: number }
  | { kind: "patch_shred"; x: number; z: number }
  | { kind: "player_hurt"; x: number; z: number; hp: number }
  | { kind: "final_wave" }
  | { kind: "win"; score: number; time: number }
  | { kind: "lose"; reason: LoseReason; score: number; time: number };

export interface SimStats {
  mowersBonked: number;
  rivalCrashes: number;
  cratesBroken: number;
  closeDodges: number;
  seedsScattered: number;
}

export interface FuryFluffSim {
  readonly seed: number;
  time: number;
  over: GameOverState;
  loseReason: LoseReason;
  phase: RoundPhase;
  score: number;
  hits: number;
  gardenHp: number;
  gardenMaxHp: number;
  restoredCount: number;
  restoredGoal: number;
  tutorialStep: number;
  readonly player: PlayerState;
  readonly patches: PatchState[];
  readonly seeds: SeedPodState[];
  readonly obstacles: ObstacleState[];
  readonly mowers: MowerState[];
  readonly tumbledMowers: MowerState[];
  readonly rivals: RivalState[];
  readonly stats: SimStats;
  step(dt: number, input?: Partial<SimInput>): void;
  drainEvents(): SimEvent[];
}
