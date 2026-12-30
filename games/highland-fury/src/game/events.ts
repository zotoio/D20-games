import type { Chapter } from "../content/story.ts";
import type { GlamourTier } from "../content/glamour.ts";
import type { BrushKind, MutationKind, WeirdAnomalyKind } from "../content/weird.ts";

export type LoseReason = "pasture" | "herd" | "hearts" | "tide";

export type SimEvent =
  | {
      readonly type: "brush";
      readonly cowName: string;
      readonly isCalf: boolean;
      readonly brushKind: BrushKind;
      readonly groomed: number;
      readonly value: number;
      readonly combo: number;
      readonly x: number;
      readonly z: number;
      readonly coatHex: number;
      readonly glamourTier: GlamourTier;
    }
  | {
      readonly type: "glamour";
      readonly cowName: string;
      readonly glamourTier: GlamourTier;
      readonly x: number;
      readonly z: number;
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
  | {
      readonly type: "mutation";
      readonly cowName: string;
      readonly mutation: MutationKind;
      readonly inherited: boolean;
      readonly x: number;
      readonly z: number;
    }
  | {
      readonly type: "calfBloom";
      readonly calfName: string;
      readonly parentName: string;
      readonly x: number;
      readonly z: number;
    }
  | {
      readonly type: "staticZap";
      readonly fromX: number;
      readonly fromZ: number;
      readonly toX: number;
      readonly toZ: number;
    }
  | {
      readonly type: "mooShockwave";
      readonly cowCount: number;
      readonly hits: number;
      readonly x: number;
      readonly z: number;
    }
  | {
      readonly type: "brushSwap";
      readonly brushKind: BrushKind;
    }
  | {
      readonly type: "weirdAnomaly";
      readonly anomaly: WeirdAnomalyKind;
      readonly wave: number;
    }
  | {
      readonly type: "bossSpringBreak";
      readonly springsLeft: number;
      readonly maxSprings: number;
      readonly dazzled: boolean;
      readonly x: number;
      readonly z: number;
    }
  | {
      readonly type: "bossDefeated";
      readonly x: number;
      readonly z: number;
    }
  | { readonly type: "bossRibbon"; readonly x: number; readonly z: number }
  | { readonly type: "woolTangled"; readonly cowName: string; readonly x: number; readonly z: number }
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
