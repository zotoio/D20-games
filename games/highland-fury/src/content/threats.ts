import { idsOf, table } from "@demos/core";
import { PALETTE } from "./palette.ts";

export type MowerArchetype = "mower" | "leafBlower" | "hedgeShears";

export interface MowerDef {
  readonly label: string;
  readonly archetype: MowerArchetype;
  readonly radius: number;
  readonly speed: number;
  readonly maxHp: number;
  readonly pastureDps: number;
  readonly scoreValue: number;
  readonly seedDrops: number;
  readonly bodyHex: number;
  readonly trimHex: number;
  readonly isHeavy: boolean;
  /** Swirling wind cone push radius for Brass Leaf-Blower Buggies (0 if none). */
  readonly windPushRadius: number;
  readonly windPushForce: number;
  /** True if this weird contraption re-tangles / snips Highland cow wool! */
  readonly tanglesWool: boolean;
  /** True if this contraption actively hunts the cow with the highest groomed bangs! */
  readonly huntsBangs: boolean;
}

export const MOWERS = table({
  trimmer: {
    label: "Robo-Trimmer",
    archetype: "mower" as const,
    radius: 0.78,
    speed: 3.1,
    maxHp: 1,
    pastureDps: 4.6,
    scoreValue: 22,
    seedDrops: 1,
    bodyHex: PALETTE.mowerTinHex,
    trimHex: PALETTE.mowerWheelRustHex,
    isHeavy: false,
    windPushRadius: 0,
    windPushForce: 0,
    tanglesWool: false,
    huntsBangs: false,
  },
  mulcher: {
    label: "Mega-Mulcher",
    archetype: "mower" as const,
    radius: 1.12,
    speed: 2.35,
    maxHp: 2,
    pastureDps: 6.8,
    scoreValue: 48,
    seedDrops: 2,
    bodyHex: PALETTE.mowerHeavyTinHex,
    trimHex: PALETTE.mowerWheelRustHex,
    isHeavy: true,
    windPushRadius: 0,
    windPushForce: 0,
    tanglesWool: false,
    huntsBangs: false,
  },
  leafBlower: {
    label: "Brass Leaf-Blower Buggy",
    archetype: "leafBlower" as const,
    radius: 0.92,
    speed: 2.95,
    maxHp: 2,
    pastureDps: 3.4,
    scoreValue: 38,
    seedDrops: 1,
    bodyHex: 0xc28f38,
    trimHex: 0x6b4520,
    isHeavy: false,
    windPushRadius: 5.4,
    windPushForce: 6.2,
    tanglesWool: true,
    huntsBangs: false,
  },
  hedgeShears: {
    label: "Over-Engineered Hedge-Shears",
    archetype: "hedgeShears" as const,
    radius: 0.84,
    speed: 3.6,
    maxHp: 1,
    pastureDps: 3.0,
    scoreValue: 36,
    seedDrops: 1,
    bodyHex: 0x4b5359,
    trimHex: 0xc94238,
    isHeavy: false,
    windPushRadius: 0,
    windPushForce: 0,
    tanglesWool: true,
    huntsBangs: true,
  },
});

export type MowerKind = keyof typeof MOWERS;
export const MOWER_KINDS: readonly MowerKind[] = idsOf(MOWERS);

export interface RivalFarmerDef {
  readonly name: string;
  readonly coatHex: number;
  readonly hatHex: number;
  readonly spawnX: number;
  readonly spawnZ: number;
  readonly speed: number;
  readonly aimDuration: number;
  readonly shotCooldown: number;
  readonly shotRange: number;
  readonly shotHalfAngle: number;
  readonly fairPointsPerFeed: number;
}

export const RIVAL_FARMERS = table({
  jed: {
    name: "Rival Jed",
    coatHex: PALETTE.rivalCoatA,
    hatHex: PALETTE.tweedCapHex,
    spawnX: -12.5,
    spawnZ: 4.0,
    speed: 3.4,
    aimDuration: 1.18,
    shotCooldown: 6.2,
    shotRange: 9.2,
    shotHalfAngle: 0.3,
    fairPointsPerFeed: 9,
  },
  mae: {
    name: "Rival Mae",
    coatHex: PALETTE.rivalCoatB,
    hatHex: PALETTE.knitOatHex,
    spawnX: 12.5,
    spawnZ: 4.6,
    speed: 3.65,
    aimDuration: 1.08,
    shotCooldown: 5.8,
    shotRange: 9.4,
    shotHalfAngle: 0.3,
    fairPointsPerFeed: 10,
  },
});

export type RivalFarmerKind = keyof typeof RIVAL_FARMERS;
export const RIVAL_FARMER_KINDS: readonly RivalFarmerKind[] = idsOf(RIVAL_FARMERS);

export interface RivalBullDef {
  readonly name: string;
  readonly coatHex: number;
  readonly woolAccentHex: number;
  /** Natural RGB multiplier tinting the cloned photorealistic wool-felt GLB coat. */
  readonly glbCoatTint: readonly [number, number, number];
  /** Overall body scale (slightly larger than G1 founders). */
  readonly scale: number;
  /** Broader bull proportion multiplier `[widthX, heightY, lengthZ]` (also widens horn span). */
  readonly glbProportion: readonly [number, number, number];
  readonly radius: number;
  readonly prowlSpeed: number;
  readonly chargeSpeed: number;
  readonly telegraphTime: number;
  readonly chargeTime: number;
  readonly dizzyTime: number;
  readonly crashBonusScore: number;
  readonly crashSeedDrops: number;
}

export const RIVAL_BULLS = table({
  barnacle: {
    name: "Barnacle",
    coatHex: PALETTE.rivalBullHex,
    woolAccentHex: PALETTE.coatCinnamonHex,
    glbCoatTint: PALETTE.glbTintDarkPeat,
    scale: 1.24,
    glbProportion: [1.16, 1.06, 1.1] as readonly [number, number, number],
    radius: 0.92,
    prowlSpeed: 3.2,
    chargeSpeed: 13.4,
    telegraphTime: 1.12,
    chargeTime: 0.92,
    dizzyTime: 2.8,
    crashBonusScore: 36,
    crashSeedDrops: 2,
  },
});

export type RivalBullKind = keyof typeof RIVAL_BULLS;
export const RIVAL_BULL_KINDS: readonly RivalBullKind[] = idsOf(RIVAL_BULLS);

export interface ObstacleDef {
  readonly label: string;
  readonly radius: number;
  readonly breakable: boolean;
  readonly seedDrops: number;
  readonly foodDrops: number;
  readonly hex: number;
}

export const OBSTACLES = table({
  crate: {
    label: "Mulch Crate",
    radius: 0.92,
    breakable: true,
    seedDrops: 2,
    foodDrops: 1,
    hex: PALETTE.crateWoodHex,
  },
  stone: {
    label: "Mossy Basalt",
    radius: 1.05,
    breakable: false,
    seedDrops: 0,
    foodDrops: 0,
    hex: PALETTE.mossStoneHex,
  },
});

export type ObstacleKind = keyof typeof OBSTACLES;
export const OBSTACLE_KINDS: readonly ObstacleKind[] = idsOf(OBSTACLES);
