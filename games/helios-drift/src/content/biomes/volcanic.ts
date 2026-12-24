import { CALM, type BiomeDef } from "./types.ts";

export const volcanic: BiomeDef = {
  name: "Volcanic forge",
  tag: "Basalt ridges over open magma. Heavy metals at the vents.",
  gravity: 11.2,
  air: { density: 0.8, scale: 2600, scatter: 0x7a4a42, glow: 0xff7a3a, haze: 0.3 },
  ground: { low: 0x2a2422, mid: 0x3a312d, high: 0x4b4039, steep: 0x1f1b1a, accent: 0x6b3a22, detail: "rock" },
  bands: [60, 700],
  glow: { color: 0xff5a14, strength: 5 },
  sea: { level: -36, kind: "lava", color: 0xff4a10 },
  clouds: { cover: 0.52, height: 3400, color: 0x4a3c37 },
  weather: { kind: "ash", amount: 0.7, color: 0x9a8f88 },
  hazards: { ...CALM, heat: 1.25, geysers: 2 },
  sound: { bed: "lava", root: -5, dark: 0.7 },
  scatter: [
    { kind: "column", count: 9, scale: [0.7, 2.6], color: 0x35302e, far: true, solid: 1.5, slope: 0.5 },
    { kind: "rock", count: 34, scale: [0.25, 1.8], color: 0x3d3531, lean: true },
    { kind: "slab", count: 9, scale: [0.6, 1.8], color: 0x2c2725, glow: 0xff5a14, lean: true },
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
