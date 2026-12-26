import type { CraftId } from "./crafts.ts";

export interface RivalDef {
  name: string;
  craft: CraftId;
  /** Share of the craft's own pace this pilot can hold. */
  skill: number;
  /** 0 keeps out of the way, 1 leans on people and takes every shortcut. */
  nerve: number;
  /** Where on the road they like to be, -1 to 1 of the half width. */
  lane: number;
  /** How ready they are to drift. */
  style: number;
  paint: { hull: number; trim: number; glow: number };
}

export const RIVALS: readonly RivalDef[] = [
  { name: "Vesper", craft: "quicksilver", skill: 1, nerve: 0.55, lane: -0.1, style: 0.6, paint: { hull: 0x7b1fa2, trim: 0x12051c, glow: 0xd28bff } },
  { name: "Ochre", craft: "monolith", skill: 0.985, nerve: 0.95, lane: 0.25, style: 0.3, paint: { hull: 0xb5530f, trim: 0x1c0d04, glow: 0xffb14a } },
  { name: "Lumen", craft: "halcyon", skill: 0.97, nerve: 0.4, lane: -0.35, style: 0.7, paint: { hull: 0xe9f4d0, trim: 0x274012, glow: 0xc6ff5e } },
  { name: "Mantis", craft: "morpho", skill: 0.955, nerve: 0.75, lane: 0.4, style: 1, paint: { hull: 0x0f8f4d, trim: 0x03210f, glow: 0x5dffa1 } },
  { name: "Coral", craft: "morpho", skill: 0.935, nerve: 0.3, lane: 0.05, style: 0.85, paint: { hull: 0xff5a4f, trim: 0x33070a, glow: 0xffa08a } },
  { name: "Tarn", craft: "halcyon", skill: 0.915, nerve: 0.15, lane: -0.5, style: 0.4, paint: { hull: 0x1f6fa8, trim: 0x041624, glow: 0x79d3ff } },
];
