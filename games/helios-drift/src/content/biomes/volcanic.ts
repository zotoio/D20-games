import { CALM, type BiomeDef } from "./types.ts";

export const volcanic: BiomeDef = {
  name: "Volcanic forge",
  tag: "Basalt ridges over open magma. Heavy metals at the vents.",
  gravity: 11.2,
  air: { density: 0.8, scale: 2600, scatter: 0x764239, glow: 0xff7430, haze: 0.28 },
  ground: { low: 0x1e1918, mid: 0x312824, high: 0x483b34, steep: 0x171312, accent: 0x7d3b1e, detail: "rock" },
  bands: [60, 700],
  glow: { color: 0xff5a14, strength: 4.8 },
  sea: { level: -36, kind: "lava", color: 0xff4a10 },
  clouds: { cover: 0.48, height: 3400, color: 0x413530 },
  weather: { kind: "ash", amount: 0.7, color: 0x9a8f88 },
  hazards: { ...CALM, heat: 1.25, geysers: 2 },
  sound: { bed: "lava", root: -5, dark: 0.7 },
  scatter: [
    { kind: "column", count: 9, scale: [0.7, 2.6], color: 0x35302e, far: true, solid: 1.5, slope: 0.5 },
    { kind: "rock", count: 34, scale: [0.25, 1.8], color: 0x3d3531, lean: true, forage: { chance: 0.07, drops: [{ item: "organics", units: 1 }], gather: 1.6, regrow: 130 } },
    { kind: "slab", count: 9, scale: [0.6, 1.8], color: 0x2c2725, glow: 0xff5a14, lean: true },
  ],
  fauna: [
    { kind: "beetle", count: 8, scale: [0.85, 1.32], color: 0x2d2422, accent: 0x8a4826, glow: 0xff6e1a, speed: 1.5 },
    { kind: "skyray", count: 5, scale: [0.8, 1.2], color: 0x382822, accent: 0x9e4b22, glow: 0xff842a, altitude: [5.5, 15.0], speed: 5.8 },
  ],
  deposits: [
    { item: "titanium", weight: 6, units: [5, 9] },
    { item: "iridium", weight: 3, units: [3, 6] },
    { item: "nickel", weight: 2, units: [6, 10] },
  ],
  guards: ["sentry"],
  floaters: 0,
  warning: "Ground heat is cooking the suit. Keep trips short.",
};
