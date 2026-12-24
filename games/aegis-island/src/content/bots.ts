import type { Span } from "./units.ts";
import type { WeaponId } from "./weapons.ts";

export type BotTeam = "resistance" | "corsair";

export interface CrewDef {
  names: readonly string[];
  suit: number;
  armor: number;
  pack: boolean;
  tag: string;
}

export const CREWS: Readonly<Record<BotTeam, CrewDef>> = {
  resistance: { names: ["Halloran", "Imre", "Quist", "Tolu", "Vesna", "Sefton"], suit: 0x4f5a45, armor: 0x2c6f6a, pack: false, tag: "#7fe6da" },
  corsair: { names: ["Rook", "Magpie", "Saltlick", "Brasso", "Nettle", "Hex", "Kipper", "Dredge"], suit: 0x54443a, armor: 0x8a5236, pack: true, tag: "#f0c35a" },
};

/** How a bot handles a weapon. Bots do not use the player's damage numbers. */
export interface BotArm {
  weapon: WeaponId;
  /** Distance it tries to fight from. */
  near: number;
  /** Shots in a row, and the pause before the next string. */
  burst: number | Span;
  pause: number | Span;
  every: number;
  damage: number;
  pellets: number;
  error: number;
}

const RIFLE: BotArm = { weapon: "rifle", near: 20, burst: [4, 9], pause: [0.5, 1.2], every: 0.115, damage: 7, pellets: 1, error: 0.03 };
const SCATTER: BotArm = { weapon: "scatter", near: 9, burst: 1, pause: 1, every: 0.9, damage: 8, pellets: 6, error: 0.07 };
/** Handed out in this order. */
export const BOT_ARMS: readonly BotArm[] = [RIFLE, RIFLE, SCATTER];
