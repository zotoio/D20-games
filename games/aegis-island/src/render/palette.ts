/**
 * Munsell-derived palette (see design/game-brief.md). Two opposed hues carry meaning:
 * 10R/5YR reds and oranges belong to AEGIS and heat, 5BG teals belong to people.
 * 5Y marks loot. Everything else stays on low-chroma neutrals.
 */
export const PAL = {
  aegis: 0xff4b2b, // 10R 6/14
  aegisDeep: 0x9c2f1c, // 10R 4/10
  ember: 0xff7f33, // 5YR 7/14
  human: 0x3fd0c0, // 5BG 8/8
  humanDeep: 0x2c6f6a, // 5BG 4/6
  loot: 0xf0c35a, // 5Y 8/8
  violet: 0x9a7bff, // 7.5PB 6/12, caves only
  bone: 0xd9d4c6, // 5Y 8.5/1
  steel: 0x8b9396, // 5B 6/1
  slate: 0x4a5256, // 5B 3.5/1
  graphite: 0x23272a, // N2
  olive: 0x5f6647, // 5GY 4/2
  rust: 0x8a5236, // 5YR 4/6
} as const;
