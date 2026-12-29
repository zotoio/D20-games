import { munsell, toHex, toRgba } from "@demos/core";

const hex = (notation: string): number => Number.parseInt(toHex(munsell(notation)).slice(1), 16);
const css = (notation: string): string => toHex(munsell(notation));
const rgba = (notation: string, alpha: number): string => toRgba(munsell(notation), alpha);

/**
 * Munsell-harmonised "Organic, hq wierd" wool-felt / stop-motion coastal palette
 * matching Andrew's approved reference aesthetic (`org1.jpg`).
 * High-roughness matte wool, knit fabric, weathered driftwood, galvanized matte tin,
 * mossy turf, warm coastal sand, and soft overcast sea-mist daylight — zero glossy plastic.
 */
export const PALETTE = {
  // Overcast-Coastal Daylight & Sea Mist
  skyHex: hex("5B 7.8/1.4"),
  fogHex: hex("5BG 7.6/1.2"),
  sunHex: hex("7.5YR 9.4/2.2"),
  hemiSkyHex: hex("5B 8.6/1.4"),
  hemiGroundHex: hex("2.5Y 4.8/2.8"),
  rimLightHex: hex("10YR 9.0/2.6"),

  // Coastal Terrain (Mossy Turf, Torn Peat, Warm Golden Sand, Slate Ocean)
  farmDirtHex: hex("7.5YR 4.4/3.2"),
  pathStoneHex: hex("5GY 4.6/1.6"),
  turfHex: hex("5GY 4.6/4.2"),
  turfLushHex: hex("2.5GY 5.4/5.2"),
  scarredEarthHex: hex("5YR 3.4/3.4"),
  centralHeartHex: hex("2.5GY 6.0/6.2"),
  drySandHex: hex("10YR 7.4/3.4"),
  wetSandHex: hex("10YR 5.4/3.2"),
  oceanHex: hex("5BG 4.6/3.2"),
  foamHex: hex("5BG 8.8/0.8"),

  // Handcrafted Coastal Props (Driftwood, Shingle Shacks, Knit & Wool)
  driftwoodHex: hex("10YR 5.6/2.0"),
  shackWoodHex: hex("7.5YR 4.4/2.6"),
  shingleHex: hex("5PB 4.2/1.0"),
  barnWoodHex: hex("5YR 3.8/3.4"),
  mossStoneHex: hex("7.5GY 4.2/2.6"),
  crateWoodHex: hex("7.5YR 5.2/4.2"),
  goldenBellHex: hex("2.5Y 7.8/9.2"),
  seedGoldHex: hex("5Y 8.2/10.0"),
  seedGlowHex: hex("2.5Y 8.6/8.6"),
  brushWoodHex: hex("5YR 3.4/4.0"),
  brushBristleHex: hex("7.5YR 4.6/4.4"),
  knitOatHex: hex("10YR 7.2/1.8"),
  tweedCapHex: hex("7.5YR 3.6/1.4"),

  // Highland Cow Wool-Felt Coats (Ginger, Cinnamon, Burnt-Sienna, Honey-Blonde, Dark Highland Peat)
  coatGingerHex: hex("5YR 4.8/8.4"),
  coatCinnamonHex: hex("5YR 3.8/6.2"),
  coatSiennaHex: hex("5YR 4.4/7.2"),
  coatHoneyHex: hex("10YR 6.8/5.6"),
  coatCreamHex: hex("10YR 7.8/3.4"),
  coatDarkPeatHex: hex("5YR 2.5/3.0"),
  // Natural multiplicative RGB tints applied to cloned HQ wool-felt `highland-cow.glb` coats
  // (preserves baked TRELLIS.2 wool fibers across warm ginger, russet, wheaten, cream & dark peat)
  glbTintGinger: [1.0, 1.0, 1.0] as readonly [number, number, number],
  glbTintRusset: [0.82, 0.64, 0.54] as readonly [number, number, number],
  glbTintSienna: [0.92, 0.76, 0.64] as readonly [number, number, number],
  glbTintWheaten: [1.24, 1.34, 1.2] as readonly [number, number, number],
  glbTintCream: [1.32, 1.4, 1.42] as readonly [number, number, number],
  glbTintDarkPeat: [0.46, 0.34, 0.27] as readonly [number, number, number],
  snoutBlushHex: hex("5YR 7.6/3.2"),
  eyeWhiteHex: hex("5Y 9.4/0.4"),
  eyePupilHex: hex("N 1.2/"),
  hornBaseHex: hex("2.5Y 8.2/2.0"),
  hornTipHex: hex("5YR 2.2/1.0"),
  hoofHex: hex("N 2.0/"),

  // Scrappy Weathered-Tin Robotic Mowers & Stop-Motion Rivals
  mowerTinHex: hex("5B 6.8/1.0"),
  mowerHeavyTinHex: hex("7.5YR 5.8/2.4"),
  mowerWheelRustHex: hex("5YR 4.8/8.6"),
  mowerLedRedHex: hex("5R 5.4/13.0"),
  mowerHandleHex: hex("N 2.2/"),
  rivalCoatA: hex("5PB 4.0/3.2"),
  rivalCoatB: hex("2.5R 4.2/4.6"),
  rivalSkinHex: hex("5YR 7.8/4.2"),
  rivalBullHex: hex("5YR 2.5/3.0"),
  telegraphRedHex: hex("5R 5.4/11.0"),
  shotgunConeHex: hex("7.5R 5.8/9.5"),
  gullWhiteHex: hex("5Y 9.2/0.6"),
  gullWingHex: hex("5PB 4.6/1.4"),
  gullBeakHex: hex("7.5YR 6.8/10.0"),

  // UI CSS strings
  css: {
    bgDeep: rgba("5BG 1.6/1.2", 0.88),
    bgPanel: rgba("7.5YR 2.2/1.4", 0.86),
    borderSoft: rgba("10YR 7.6/2.2", 0.28),
    textMain: css("10YR 9.2/1.0"),
    textMuted: css("10YR 7.4/1.8"),
    accentWool: css("5YR 5.8/8.4"),
    accentGold: css("2.5Y 7.8/9.2"),
    accentMoss: css("5GY 6.2/5.6"),
    accentDanger: css("5R 5.8/10.5"),
    accentRage: css("7.5R 6.0/11.0"),
  },
} as const;
