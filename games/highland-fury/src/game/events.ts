import type { Chapter } from "../content/story.ts";

export type LoseReason = "pasture" | "herd" | "hearts" | "tide";

export type SimEvent =
  | { readonly type: "brush"; readonly cowName: string; readonly groomed: number; readonly value: number }
  | { readonly type: "snort"; readonly cowName: string }
  | { readonly type: "feed"; readonly cowName: string; readonly bonus: number }
  | { readonly type: "pickupFood" }
  | { readonly type: "pickupSeed" }
  | { readonly type: "plant"; readonly restored: number; readonly goal: number }
  | { readonly type: "dodge"; readonly close: boolean }
  | { readonly type: "taunt"; readonly provoked: boolean }
  | { readonly type: "rageCharge"; readonly droppedSeeds: number }
  | { readonly type: "mowerBonk"; readonly destroyed: boolean; readonly heavy: boolean }
  | { readonly type: "rivalCrash"; readonly bonus: number }
  | { readonly type: "crateBreak" }
  | { readonly type: "shotgunWarn"; readonly rivalName: string }
  | { readonly type: "shotgunBlast" }
  | { readonly type: "gullChase" }
  | { readonly type: "chapter"; readonly chapter: Chapter }
  | { readonly type: "finalWave" }
  | { readonly type: "gateOpen" }
  | { readonly type: "hurt"; readonly heartsLeft: number }
  | { readonly type: "win"; readonly fairValue: number; readonly score: number }
  | { readonly type: "lose"; readonly reason: LoseReason };
