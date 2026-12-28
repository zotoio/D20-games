import type { BodyId } from "../content/bodies.ts";
import type { CommodityId } from "../content/commodities.ts";
import type { EnemyId } from "../content/enemies.ts";
import type { SubsystemId } from "../content/faults.ts";
import type { GuideFact } from "../content/guide.ts";
import type { StationId } from "../content/stations.ts";
import type { EncounterId } from "../content/travel.ts";
import type { V3 } from "../world/vec.ts";

export type Tone = "info" | "good" | "warn" | "alarm";
export type BurstKind = "spark" | "ore" | "dust" | "explosion" | "shield" | "splash" | "steam" | "lightning" | "crack";
/** Screens the game can ask for. The app decides how they look. */
export type ScreenId = "nav" | "scan" | "station" | "cargo" | "power" | "refine" | "wreck";

export interface GameEvents {
  /** A line for the player. */
  notice: { text: string; tone: Tone };
  fact: GuideFact;
  open: ScreenId;
  /** Something to see, in the space of the current place. */
  burst: { kind: BurstKind; pos: V3; up?: V3; size: number; color?: number };
  /** Something to hear. Without a position it is heard from everywhere. */
  sound: { name: string; pos?: V3; gain?: number };
  /** 0 to 1. */
  shake: number;
  flash: number;
  shot: { hostile: boolean };
  hurt: number;
  arrived: BodyId;
  departed: BodyId;
  landed: { slope: number };
  liftoff: null;
  docked: StationId;
  undocked: StationId;
  scanned: { body: BodyId; fresh: number };
  mined: { item: CommodityId; units: number };
  foraged: { id: string };
  sold: { item: CommodityId; units: number; credits: number };
  killed: { enemy: EnemyId; pos: V3 };
  fault: SubsystemId;
  repaired: SubsystemId;
  encounter: EncounterId;
  /** The ship or the pilot was lost and brought back. */
  rescued: { cause: string; fee: number; lost: number };
  /** A good moment to write a save. */
  checkpoint: null;
}
