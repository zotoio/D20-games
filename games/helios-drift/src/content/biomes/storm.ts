import { CALM, type BiomeDef } from "./types.ts";

export const storm: BiomeDef = {
  name: "Gas-giant storm moon",
  tag: "Cyclones under a banded giant. Helium-3 in the dust, glass where lightning lands.",
  gravity: 5.6,
  air: { density: 1.3, scale: 3200, scatter: 0xa9845a, glow: 0xffd9a0, haze: 0.45 },
  ground: { low: 0x5c4a35, mid: 0x86704c, high: 0xa9956c, steep: 0x4a3f33, accent: 0x5f7896, detail: "grit" },
  bands: [50, 460],
  glow: { color: 0x9fc4ff, strength: 0.8 },
  sea: null,
  clouds: { cover: 0.66, height: 3000, color: 0xc9ab7c },
  weather: { kind: "dust", amount: 0.8, color: 0xc9ab7c },
  hazards: { ...CALM, lightning: 7, wind: 17 },
  sound: { bed: "wind", root: -4, dark: 0.6 },
  scatter: [
    { kind: "spire", count: 5, scale: [0.8, 3.4], color: 0x7d6a4c, glow: 0x9fc4ff, far: true, solid: 1.3, slope: 0.6 },
    { kind: "rock", count: 26, scale: [0.3, 1.9], color: 0x7a674a, lean: true },
    { kind: "dune", count: 9, scale: [0.7, 1.8], color: 0x9a855c, lean: true },
  ],
  deposits: [
    { item: "helium3", weight: 6, units: [4, 8] },
    { item: "lightglass", weight: 3, units: [3, 5] },
  ],
  guards: ["sentry"],
  floaters: 7,
  warning: "Strikes come on a rhythm. Move between them.",
};
