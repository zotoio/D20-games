import type { Chapter } from "../content/story.ts";

export type LoseReason = "pasture" | "herd" | "hearts" | "tide";

export type SimEvent =
  | {
      readonly type: "brush";
      readonly cowName: string;
      readonly isCalf: boolean;
      readonly groomed: number;
      readonly value: number;
      readonly x: number;
      readonly z: number;
      readonly coatHex: number;
    }
  | { readonly type: "snort"; readonly cowName: string; readonly isCalf: boolean; readonly x: number; readonly z: number }
  | {
      readonly type: "feed";
      readonly cowName: string;
      readonly isCalf: boolean;
      readonly bonus: number;
      readonly x: number;
      readonly z: number;
    }
  | { readonly type: "pickupFood" }
  | { readonly type: "pickupSeed" }
  | { readonly type: "plant"; readonly restored: number; readonly goal: number; readonly x: number; readonly z: number }
  | { readonly type: "dodge"; readonly close: boolean; readonly x: number; readonly z: number }
  | { readonly type: "taunt"; readonly provoked: boolean }
  | { readonly type: "rageCharge"; readonly droppedSeeds: number; readonly x: number; readonly z: number }
  | { readonly type: "mowerBonk"; readonly destroyed: boolean; readonly heavy: boolean; readonly x: number; readonly z: number }
  | { readonly type: "rivalCrash"; readonly bonus: number; readonly x: number; readonly z: number }
  | { readonly type: "crateBreak"; readonly x: number; readonly z: number }
  | { readonly type: "shotgunWarn"; readonly rivalName: string }
  | { readonly type: "shotgunBlast"; readonly x: number; readonly z: number; readonly yaw: number }
  | { readonly type: "gullChase"; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: "chapter"; readonly chapter: Chapter }
  | { readonly type: "finalWave" }
  | { readonly type: "gateOpen" }
  | { readonly type: "hurt"; readonly heartsLeft: number }
  | { readonly type: "win"; readonly fairValue: number; readonly score: number }
  | { readonly type: "lose"; readonly reason: LoseReason };
