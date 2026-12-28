import { CALM, type BiomeDef } from "./types.ts";

export const storm: BiomeDef = {
  name: "Gas-giant storm moon",
  tag: "Cyclones under a banded giant. Helium-3 in the dust, glass where lightning lands.",
  gravity: 5.6,
  air: { density: 1.25, scale: 3200, scatter: 0x9c7448, glow: 0xffd088, haze: 0.34 },
  ground: { low: 0x543f2b, mid: 0x846842, high: 0xad9364, steep: 0x413428, accent: 0x537498, detail: "grit" },
  bands: [50, 460],
  glow: { color: 0x92beff, strength: 0.85 },
  sea: null,
  clouds: { cover: 0.46, height: 3000, color: 0xc6a472 },
  weather: { kind: "dust", amount: 0.8, color: 0xc9ab7c },
  hazards: { ...CALM, lightning: 7, wind: 17 },
  sound: { bed: "wind", root: -4, dark: 0.6 },
  scatter: [
    { kind: "spire", count: 5, scale: [0.8, 3.4], color: 0x7d6a4c, glow: 0x9fc4ff, far: true, solid: 1.3, slope: 0.6 },
    { kind: "rock", count: 26, scale: [0.3, 1.9], color: 0x7a674a, lean: true, forage: { chance: 0.09, drops: [{ item: "food", units: 1 }], gather: 1.45, regrow: 120 } },
    { kind: "dune", count: 9, scale: [0.7, 1.8], color: 0x9a855c, lean: true },
  ],
  fauna: [
    { kind: "skyray", count: 6, scale: [0.9, 1.35], color: 0x7a623c, accent: 0x4d749c, glow: 0x94c6ff, altitude: [5.5, 16.0], speed: 7.4 },
    { kind: "beetle", count: 5, scale: [0.8, 1.15], color: 0x6b5638, accent: 0xa68952, glow: 0x82b8ff, speed: 1.6 },
  ],
  deposits: [
    { item: "helium3", weight: 6, units: [4, 8] },
    { item: "lightglass", weight: 3, units: [3, 5] },
  ],
  guards: ["sentry"],
  floaters: 7,
  warning: "Strikes come on a rhythm. Move between them.",
};
