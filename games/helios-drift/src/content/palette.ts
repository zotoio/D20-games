/** Colours that carry meaning, with their Munsell notation. Everything else in the game stays at or below chroma 4. */
export const SIGNAL = {
  /** 7.5YR 7/12. The ship speaking. */
  instrument: 0xf2a33c,
  /** 7.5YR 4/7 */
  instrumentDim: 0x8a5a1e,
  /** 5PB 6/8 */
  friendly: 0x6fa8d6,
  /** 5GY 7/10 */
  resource: 0x8fc24a,
  /** 7.5R 5/14 */
  hostile: 0xe0473a,
  /** 5P 6/10 */
  hazard: 0xb58be0,
  /** 5Y 9/1 */
  text: 0xece6da,
} as const;
export type SignalId = keyof typeof SIGNAL;

/** Ship and station paint. */
export const PAINT = {
  bone: 0xc9c3b4,
  ash: 0x8b8a84,
  slate: 0x4a4f54,
  graphite: 0x24272a,
  ink: 0x121416,
  steel: 0x9aa0a3,
  brass: 0x8f7443,
  rust: 0x7a4a31,
  ochre: 0xa8792f,
  olive: 0x5d6048,
  clay: 0x8c5a44,
  navy: 0x2f3c4c,
  pad: 0x6d675c,
  deck: 0x3b3e40,
  warn: 0xc99a2a,
} as const;

export const css = (hex: number, alpha = 1): string => `rgba(${hex >> 16}, ${(hex >> 8) & 255}, ${hex & 255}, ${alpha})`;
