export type ArmsLook = "tactical" | "eva" | "skin" | "charcoal" | "aegis";

export interface ArmsPalette {
  glove: number;
  carbon: number;
  cuff: number;
  roughness: number;
}

export const LOOKS: Record<ArmsLook, ArmsPalette> = {
  tactical: { glove: 0xc4b49a, carbon: 0x8d959c, cuff: 0x6d7564, roughness: 0.72 },
  eva: { glove: 0xe4edf2, carbon: 0xb7c6d2, cuff: 0x8aa0b4, roughness: 0.58 },
  skin: { glove: 0xe2b48c, carbon: 0xc49a78, cuff: 0xd8c4ae, roughness: 0.66 },
  charcoal: { glove: 0xe8c8a4, carbon: 0xd8c4ae, cuff: 0x3d4652, roughness: 0.74 },
  aegis: { glove: 0x3a4148, carbon: 0x6a7380, cuff: 0x121614, roughness: 0.62 },
};

/**
 * The authored leather/fabric albedos sit near 0.25 sRGB, so a 1.0 tint reads as
 * a dark blob. These lifts put each look back on its palette without washing
 * the normal-map detail.
 */
export const LOOK_LIFT: Record<ArmsLook, readonly [number, number, number]> = {
  tactical: [2.55, 2.42, 2.28],
  eva: [2.85, 2.92, 3.00],
  skin: [2.72, 2.48, 2.22],
  charcoal: [2.35, 2.18, 1.98],
  aegis: [1.55, 1.58, 1.64],
};
