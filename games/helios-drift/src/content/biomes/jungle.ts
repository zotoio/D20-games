import { CALM, type BiomeDef } from "./types.ts";

export const jungle: BiomeDef = {
  name: "Bioluminescent jungle",
  tag: "Dense canopy under permanent fog. Living samples sell for more than ore.",
  gravity: 8.4,
  air: { density: 1.5, scale: 2800, scatter: 0x3f8a86, glow: 0xd9a06a, haze: 0.8 },
  ground: { low: 0x1b2f2a, mid: 0x2c4a36, high: 0x5d6a4e, steep: 0x2b3330, accent: 0x6a3357, detail: "grit" },
  bands: [40, 520],
  glow: { color: 0xe0569c, strength: 1.5 },
  sea: { level: -28, kind: "water", color: 0x12383c },
  clouds: { cover: 0.6, height: 2600, color: 0xa9c4bd },
  weather: { kind: "spores", amount: 0.6, color: 0xf08ac0 },
  hazards: { ...CALM, lightning: 2.4 },
  sound: { bed: "life", root: 3, dark: 0.2 },
  scatter: [
    { kind: "canopy", count: 13, scale: [0.8, 1.7], color: 0x2f5a42, glow: 0x3fd8b0, far: true, solid: 0.55, slope: 0.5 },
    { kind: "fern", count: 90, scale: [0.6, 1.7], color: 0x2f6a48, slope: 0.6 },
    { kind: "spore", count: 26, scale: [0.4, 1.9], color: 0x7a3a60, glow: 0xf065a8, solid: 0.25 },
    { kind: "rock", count: 9, scale: [0.4, 1.7], color: 0x37423c, lean: true },
  ],
  deposits: [
    { item: "organics", weight: 6, units: [5, 9] },
    { item: "biosample", weight: 3, units: [3, 5] },
  ],
  guards: ["walker"],
  floaters: 0,
  warning: "Storm cells overhead. Stay off the ridgelines when the air crackles.",
};
