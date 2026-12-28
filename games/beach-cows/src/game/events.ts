import type { CowKind } from "../content/cows.ts";
import type { FoodKind } from "../content/foods.ts";
import type { LineageTraitId } from "../content/lineage.ts";
import type { RivalKind } from "../content/rivals.ts";
import type { Chapter } from "../content/story.ts";

export type LoseReason = "cows-wandered" | "shotgun-knockout" | "tide-deadline" | "outfed-by-rivals" | "";

export type GlamourTier = "none" | "shades" | "crown";

export type SimEvent =
  | { readonly type: "pickup"; readonly food: FoodKind; readonly x: number; readonly z: number }
  | {
      readonly type: "feed";
      readonly cow: CowKind;
      readonly cowName: string;
      readonly food: FoodKind;
      readonly points: number;
      readonly rescue: boolean;
      readonly x: number;
      readonly z: number;
    }
  | {
      readonly type: "brush";
      readonly cowId: string;
      readonly cowName: string;
      readonly friendship: number;
      readonly gloss: number;
      readonly value: number;
      readonly combo: number;
      readonly glamourTier: GlamourTier;
      readonly newlyUnlockedTier: GlamourTier;
      readonly x: number;
      readonly z: number;
    }
  | {
      readonly type: "calfBorn";
      readonly calfId: string;
      readonly calfName: string;
      readonly generation: number;
      readonly parentNames: readonly [string, string];
      readonly trait: LineageTraitId;
      readonly value: number;
      readonly x: number;
      readonly z: number;
    }
  | { readonly type: "rivalFeed"; readonly rival: RivalKind; readonly cow: CowKind; readonly cowName: string; readonly food: FoodKind; readonly x: number; readonly z: number }
  | { readonly type: "dash"; readonly x: number; readonly z: number }
  | { readonly type: "cowChase"; readonly cow: CowKind; readonly cowName: string; readonly x: number; readonly z: number }
  | { readonly type: "gullSteal"; readonly food: FoodKind; readonly x: number; readonly z: number }
  | { readonly type: "tideWash"; readonly food: FoodKind; readonly x: number; readonly z: number }
  | { readonly type: "shotgunWarn"; readonly rival: RivalKind; readonly x: number; readonly z: number }
  | { readonly type: "shotgunBlast"; readonly rival: RivalKind; readonly x: number; readonly z: number; readonly yaw: number }
  | { readonly type: "playerHit"; readonly rival: RivalKind; readonly heartsLeft: number; readonly x: number; readonly z: number }
  | { readonly type: "cowLost"; readonly cow: CowKind; readonly cowName: string; readonly x: number; readonly z: number }
  | { readonly type: "chapter"; readonly chapter: Chapter }
  | { readonly type: "gateOpened"; readonly x: number; readonly z: number }
  | { readonly type: "roundEnd"; readonly result: "win" | "lose"; readonly score: number; readonly herdValue: number; readonly reason: LoseReason };
