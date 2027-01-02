import { idsOf, table, type Table } from "@demos/core";
import type { Span, Vec3 } from "./units.ts";

/** How a machine holds itself up. Each one has its own movement and animation in game/enemies/chassis. */
export type ChassisId = "hover" | "biped" | "quadruped";

/** Fires a string of slow bolts from a joint on the model. */
export interface BurstAttack {
  kind: "burst";
  shots: number;
  /** Seconds between shots. */
  every: number;
  damage: number;
  speed: number;
  size: number;
  /** Aim error in radians. */
  error: number;
  flash: number;
  sound: "fire-drone" | "fire-mech";
  muzzle: { joint: string; at: Vec3 };
  /** Colour of the beam that marks its target while it winds up. */
  laser?: number;
}
/** Leaps at its target and claws. */
export interface PounceAttack {
  kind: "pounce";
  damage: number;
  lift: number;
  airtime: number;
  /** It runs straight in until it is this close. */
  closeTo: number;
}

/** Keeps a kind of machine scarce. */
export interface SpawnLimit {
  /** Most alive at once. */
  alive: number;
  /** Most posted at one garrison. */
  perPost: number;
  /** Seconds before another is sent after the player, counted from the last arrival or kill. */
  cooldown: number;
  /** The same wait during the final stand, where waves come quickly. */
  waveCooldown: number;
}

export interface EnemyDef {
  /** With its article, for "killed by an AEGIS drone". */
  noun: string;
  chassis: ChassisId;
  hp: number;
  r: number;
  h: number;
  /** Hits above this height count as critical. Null when there is no weak point. */
  head: number | null;
  speed: number;
  run: number;
  /** How quickly it reaches its speed. */
  thrust: number;
  /** Highest ledge it can climb. */
  step: number;
  /** Paces around its target instead of running. */
  steady: boolean;
  sight: number;
  /** Half angle of the vision cone. */
  cone: number;
  hearing: number;
  /** Distance it tries to fight from. */
  band: Span;
  /** Furthest it will start an attack from. */
  reach: number;
  windup: number;
  recover: Span;
  turn: number;
  attack: BurstAttack | PounceAttack;
  /** Armour plates that break off as it takes damage, and how high up they sit. */
  plates?: { count: number; at: number };
  wreck: { debris: number; scatter: number; blast: number; damage: number; loudness: number };
  /** What killing one does to the alert level. */
  alarm: number;
  /** How much one adds to combat pressure, out of 1. */
  heat: number;
  drops: { shardChance: number; shards: number; supplyChance: number };
  /** How far out it arrives when the nexus calls for help. */
  arrival: number;
  limit?: SpawnLimit;
}

const ROWS = {
  drone: {
    noun: "an AEGIS drone", chassis: "hover",
    hp: 36, r: 0.72, h: 0.9, head: null, speed: 4.5, run: 9.5, thrust: 5, step: 0.9, steady: false,
    sight: 62, cone: 1.05, hearing: 1, band: [12, 26], reach: 39, windup: 0.42, recover: [0.9, 1.7], turn: 5,
    attack: { kind: "burst", shots: 3, every: 0.13, damage: 7, speed: 46, size: 0.15, error: 0.022, flash: 0.7, sound: "fire-drone", muzzle: { joint: "body", at: [0, -0.25, -0.75] } },
    wreck: { debris: 11, scatter: 6, blast: 2.8, damage: 16, loudness: 0.7 },
    alarm: 0.07, heat: 0.34, drops: { shardChance: 0.12, shards: 1, supplyChance: 0.1 }, arrival: 34,
    limit: { alive: 3, perPost: 1, cooldown: 80, waveCooldown: 25 },
  },
  mech: {
    noun: "an AEGIS mech", chassis: "biped",
    hp: 160, r: 0.95, h: 3.7, head: 2.95, speed: 1.9, run: 3.6, thrust: 3, step: 0.7, steady: true,
    sight: 72, cone: 0.95, hearing: 0.8, band: [14, 34], reach: 51, windup: 0.95, recover: [1.3, 2.1], turn: 1.7,
    attack: { kind: "burst", shots: 9, every: 0.085, damage: 8, speed: 78, size: 0.13, error: 0.03, flash: 1.1, sound: "fire-mech", muzzle: { joint: "armR", at: [0.08, -0.26, -1.6] }, laser: 0xff3a1e },
    plates: { count: 2, at: 2.4 },
    wreck: { debris: 22, scatter: 8, blast: 5, damage: 45, loudness: 1.3 },
    alarm: 0.18, heat: 0.6, drops: { shardChance: 1, shards: 2, supplyChance: 0.6 }, arrival: 17,
  },
  stalker: {
    noun: "a stalker", chassis: "quadruped",
    hp: 70, r: 0.62, h: 1.35, head: null, speed: 3.4, run: 10.5, thrust: 5, step: 0.9, steady: false,
    sight: 44, cone: 1.35, hearing: 1.7, band: [5, 9], reach: 11, windup: 0.45, recover: [0.8, 1.4], turn: 7,
    attack: { kind: "pounce", damage: 24, lift: 4.4, airtime: 0.75, closeTo: 7.5 },
    wreck: { debris: 11, scatter: 6, blast: 2.8, damage: 16, loudness: 0.7 },
    alarm: 0.07, heat: 0.34, drops: { shardChance: 0.25, shards: 1, supplyChance: 0.1 }, arrival: 17,
  },
} satisfies Record<string, EnemyDef>;

export type EnemyKind = keyof typeof ROWS;
export const ENEMIES: Table<EnemyKind, EnemyDef> = table<EnemyKind, EnemyDef>(ROWS);
/** Multiplayer sends a kind as its index in this list, so new ones go at the end of the table. */
export const ENEMY_KINDS = idsOf(ENEMIES);

/** Pursuit squads by alert level, highest first. The first one at or below the level is sent. */
export const PURSUIT: readonly { level: number; squad: readonly EnemyKind[] }[] = [
  { level: 4, squad: ["mech", "stalker", "drone"] },
  { level: 3, squad: ["mech", "drone", "stalker"] },
  { level: 2, squad: ["stalker", "drone"] },
  { level: 0, squad: ["drone"] },
];
/** Waves at the final relay by shutdown progress, highest first. */
export const NEXUS_WAVES: readonly { above: number; squad: readonly EnemyKind[] }[] = [
  { above: 0.6, squad: ["mech", "drone", "stalker"] },
  { above: 0.25, squad: ["drone", "stalker"] },
  { above: -1, squad: ["drone", "stalker"] },
];
