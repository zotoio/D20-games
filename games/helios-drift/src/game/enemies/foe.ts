import type { SeededRng } from "@demos/core";
import { Quaternion, Vector3 } from "three";
import { ENEMIES, type EnemyDef, type EnemyId } from "../../content/enemies.ts";

export class Foe {
  readonly kind: EnemyId;
  readonly def: EnemyDef;
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  readonly quat = new Quaternion();
  readonly home = new Vector3();
  /** Up where it stands. */
  readonly up = new Vector3(0, 1, 0);
  hull: number;
  shield: number;
  /** Seconds since it was last hit. */
  calm = 10;
  awake = false;
  /** Shots left in the burst, and seconds until the next one. */
  burst = 0;
  cool = 1;
  muzzle = 0;
  age = 0;
  dead = false;
  /** Written into the save when it dies, so it stays dead. */
  readonly grave: string | null;
  /** Whatever its brain needs to remember. */
  phase = 0;
  side: 1 | -1;
  readonly rng: SeededRng;
  /** How far along a walk it is, for the legs. */
  stride = 0;

  constructor(kind: EnemyId, pos: Vector3, rng: SeededRng, grave: string | null = null) {
    this.rng = rng;
    this.kind = kind;
    this.def = ENEMIES[kind];
    this.pos.copy(pos);
    this.home.copy(pos);
    this.hull = this.def.hull;
    this.shield = this.def.shield;
    this.burst = this.def.burst[0];
    this.grave = grave;
    this.side = rng.next() < 0.5 ? 1 : -1;
  }

  get forward(): Vector3 {
    return new Vector3(0, 0, -1).applyQuaternion(this.quat);
  }
}

/** What a brain is told and what it can do. */
export interface Senses {
  dt: number;
  target: Vector3;
  targetVel: Vector3;
  distance: number;
  /** Direction to lead a shot at the target. */
  aim: Vector3;
  /** Turns towards a direction at the foe's own rate. */
  face(dir: Vector3): void;
  /** Speeds up towards a velocity at the foe's own rate. */
  go(vel: Vector3): void;
  /** True when it may shoot: pointing the right way and in range. */
  sights: boolean;
  shoot(): void;
}

export type Brain = (f: Foe, s: Senses) => void;
