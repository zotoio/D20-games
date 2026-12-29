import { munsell, toHex } from "@demos/core";

/** Semantic Munsell grey-box colours: floor, garden, reward, danger, and characters stay visually distinct. */
const c = (notation: string): number => Number.parseInt(toHex(munsell(notation)).slice(1), 16);

export const PALETTE = {
  skyBg: c("5BG 2.2/2"),
  meadowFloor: c("5GY 5.2/4"),
  meadowRim: c("5GY 3.4/3"),
  gardenLush: c("2.5G 6.4/8"),
  gardenHurt: c("10YR 5.4/6"),
  gardenBlossom: c("5Y 8.2/10"),

  patchDamaged: c("7.5YR 4.0/4"),
  patchDamagedRim: c("7.5YR 5.4/6"),
  patchRestored: c("5GY 6.8/9"),
  patchBloom: c("5Y 8.5/11"),

  seedGold: c("5Y 8.6/12"),
  seedGlow: c("2.5Y 9.0/10"),

  playerCalm: c("10YR 9.0/2"),
  playerAngry: c("7.5R 6.0/13"),
  playerBrow: c("5R 4.8/14"),
  playerEye: c("N 1.2/0"),

  mowerSteel: c("5B 4.4/2"),
  mowerHeavy: c("5PB 3.2/3"),
  mowerDanger: c("5R 5.6/14"),
  mowerBlade: c("N 7.8/0"),

  rivalGrump: c("10P 6.0/10"),
  rivalBristle: c("2.5RP 5.6/12"),
  telegraphRed: c("5R 6.2/14"),
  dizzyStar: c("5Y 8.8/12"),

  crateWood: c("7.5YR 6.0/6"),
  hedgeWall: c("7.5GY 4.4/6"),
} as const;

export type PaletteKey = keyof typeof PALETTE;
