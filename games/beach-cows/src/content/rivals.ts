import { idsOf } from "@demos/core";

export interface RivalDef {
  readonly name: string;
  /** Spawn position on the beach, in metres. */
  readonly spawnX: number;
  readonly spawnZ: number;
  /** Patrol / forage movement speed, in m/s. */
  readonly speed: number;
  /** Distance at which the rival will stop to aim their shotgun at the player, in metres. */
  readonly aimRange: number;
  /** Effective cone length of the shotgun blast puff, in metres. */
  readonly blastRange: number;
  /** Half-angle of the shotgun warning cone, in radians. */
  readonly coneHalfAngle: number;
  /** Total telegraph duration before firing, in seconds. */
  readonly telegraphSeconds: number;
  /** Final locked-aim portion of the telegraph where aim stops tracking so the player can dodge, in seconds. */
  readonly lockSeconds: number;
  /** Reload / cool-down time after firing before aiming again, in seconds. */
  readonly reloadSeconds: number;
  /** Preference multiplier for chasing high-value wet-zone food (0..1). */
  readonly greed: number;
  /** Grey-box jacket/body colour (hex). */
  readonly coatColor: number;
  /** Grey-box hat colour (hex). */
  readonly hatColor: number;
}

/** Computer-controlled competing farmers carrying stylized non-graphic shotguns. */
export const RIVALS = {
  jed: {
    name: "Rival Jed",
    spawnX: -13.5,
    spawnZ: -7.2,
    speed: 4.8,
    aimRange: 7.8,
    blastRange: 8.8,
    coneHalfAngle: 0.26,
    telegraphSeconds: 1.05,
    lockSeconds: 0.5,
    reloadSeconds: 3.8,
    greed: 0.85,
    coatColor: 0xc24938,
    hatColor: 0x6b4b32,
  },
  mae: {
    name: "Rival Mae",
    spawnX: 13.5,
    spawnZ: -6.8,
    speed: 5.0,
    aimRange: 7.6,
    blastRange: 8.6,
    coneHalfAngle: 0.26,
    telegraphSeconds: 1.05,
    lockSeconds: 0.5,
    reloadSeconds: 4.0,
    greed: 0.65,
    coatColor: 0x9c3d5e,
    hatColor: 0x5c432d,
  },
} as const satisfies Record<string, RivalDef>;

export type RivalKind = keyof typeof RIVALS;
export const RIVAL_KINDS: readonly RivalKind[] = idsOf(RIVALS);
