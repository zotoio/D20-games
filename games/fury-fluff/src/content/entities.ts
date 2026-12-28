import { idsOf, table } from "@demos/core";

export interface MowerRow {
  readonly label: string;
  readonly radius: number;
  readonly height: number;
  readonly speed: number;
  readonly hp: number;
  readonly gardenDps: number;
  readonly playerDamage: number;
  readonly seedDrop: number;
  readonly score: number;
  readonly colourKey: "mowerSteel" | "mowerHeavy";
}

export const MOWERS = table({
  trimmer: {
    label: "Robo-Trimmer",
    radius: 0.82,
    height: 0.56,
    speed: 3.15,
    hp: 1,
    gardenDps: 9.5,
    playerDamage: 1,
    seedDrop: 1,
    score: 160,
    colourKey: "mowerSteel",
  },
  mulcher: {
    label: "Mega-Mulcher",
    radius: 1.22,
    height: 0.86,
    speed: 2.35,
    hp: 2,
    gardenDps: 15.0,
    playerDamage: 1,
    seedDrop: 2,
    score: 360,
    colourKey: "mowerHeavy",
  },
} satisfies Record<string, MowerRow>);
export type MowerKind = keyof typeof MOWERS;
export const MOWER_IDS = idsOf(MOWERS);

export interface RivalRow {
  readonly label: string;
  readonly radius: number;
  readonly prowlSpeed: number;
  readonly provokeRange: number;
  readonly telegraphSec: number;
  readonly chargeSpeed: number;
  readonly chargeDist: number;
  readonly dizzySec: number;
  readonly cooldownSec: number;
  readonly crashDamage: number;
  readonly crashScore: number;
  readonly colourKey: "rivalGrump" | "rivalBristle";
}

export const RIVALS = table({
  grump: {
    label: "Grump Puff",
    radius: 0.68,
    prowlSpeed: 2.6,
    provokeRange: 6.2,
    telegraphSec: 0.85,
    chargeSpeed: 15.5,
    chargeDist: 11.5,
    dizzySec: 2.8,
    cooldownSec: 1.7,
    crashDamage: 2,
    crashScore: 340,
    colourKey: "rivalGrump",
  },
  bristle: {
    label: "Bristle Ball",
    radius: 0.82,
    prowlSpeed: 2.2,
    provokeRange: 7.0,
    telegraphSec: 0.95,
    chargeSpeed: 16.5,
    chargeDist: 13.0,
    dizzySec: 3.1,
    cooldownSec: 1.9,
    crashDamage: 2,
    crashScore: 400,
    colourKey: "rivalBristle",
  },
} satisfies Record<string, RivalRow>);
export type RivalKind = keyof typeof RIVALS;
export const RIVAL_IDS = idsOf(RIVALS);

export interface ObstacleRow {
  readonly label: string;
  readonly radius: number;
  readonly height: number;
  readonly seedDrop: number;
  readonly score: number;
  readonly colourKey: "crateWood" | "hedgeWall";
}

export const OBSTACLES = table({
  crate: {
    label: "Mulch Crate",
    radius: 0.95,
    height: 0.9,
    seedDrop: 2,
    score: 95,
    colourKey: "crateWood",
  },
  hedgerow: {
    label: "Bramble Block",
    radius: 1.15,
    height: 1.05,
    seedDrop: 3,
    score: 120,
    colourKey: "hedgeWall",
  },
} satisfies Record<string, ObstacleRow>);
export type ObstacleKind = keyof typeof OBSTACLES;
export const OBSTACLE_IDS = idsOf(OBSTACLES);
