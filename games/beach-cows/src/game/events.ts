import type { CowKind } from "../content/cows.ts";
import type { FoodKind } from "../content/foods.ts";
import type { RivalKind } from "../content/rivals.ts";
import type { Chapter } from "../content/story.ts";

export type LoseReason = "cows-wandered" | "shotgun-knockout" | "tide-deadline" | "outfed-by-rivals" | "";

export type SimEvent =
  | { readonly type: "pickup"; readonly food: FoodKind; readonly x: number; readonly z: number }
  | { readonly type: "feed"; readonly cow: CowKind; readonly food: FoodKind; readonly points: number; readonly rescue: boolean; readonly x: number; readonly z: number }
  | { readonly type: "rivalFeed"; readonly rival: RivalKind; readonly cow: CowKind; readonly food: FoodKind; readonly x: number; readonly z: number }
  | { readonly type: "dash"; readonly x: number; readonly z: number }
  | { readonly type: "cowChase"; readonly cow: CowKind; readonly x: number; readonly z: number }
  | { readonly type: "gullSteal"; readonly food: FoodKind; readonly x: number; readonly z: number }
  | { readonly type: "tideWash"; readonly food: FoodKind; readonly x: number; readonly z: number }
  | { readonly type: "shotgunWarn"; readonly rival: RivalKind; readonly x: number; readonly z: number }
  | { readonly type: "shotgunBlast"; readonly rival: RivalKind; readonly x: number; readonly z: number; readonly yaw: number }
  | { readonly type: "playerHit"; readonly rival: RivalKind; readonly heartsLeft: number; readonly x: number; readonly z: number }
  | { readonly type: "cowLost"; readonly cow: CowKind; readonly x: number; readonly z: number }
  | { readonly type: "chapter"; readonly chapter: Chapter }
  | { readonly type: "gateOpened"; readonly x: number; readonly z: number }
  | { readonly type: "roundEnd"; readonly result: "win" | "lose"; readonly score: number; readonly reason: LoseReason };
