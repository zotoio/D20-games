import { CALM, type BiomeDef } from "./types.ts";

export const jungle: BiomeDef = {
  name: "Bioluminescent jungle",
  tag: "Dense canopy under permanent fog. Living samples sell for more than ore.",
  gravity: 8.4,
  air: { density: 1.35, scale: 2800, scatter: 0x32827f, glow: 0xd99e68, haze: 0.56 },
  ground: { low: 0x142b26, mid: 0x224b36, high: 0x4a6648, steep: 0x222c2a, accent: 0x762f5a, detail: "grit" },
  bands: [40, 520],
  glow: { color: 0xe4529a, strength: 1.75 },
  sea: { level: -28, kind: "water", color: 0x0d363c },
  clouds: { cover: 0.54, height: 2600, color: 0xb2cec6 },
  weather: { kind: "spores", amount: 0.72, color: 0xf486c2 },
  hazards: { ...CALM, lightning: 2.4 },
  sound: { bed: "life", root: 3, dark: 0.2 },
  scatter: [
    { kind: "canopy", count: 14, scale: [0.8, 1.75], color: 0x24583d, glow: 0x36e4b8, far: true, solid: 0.55, slope: 0.5 },
    { kind: "fern", count: 96, scale: [0.6, 1.75], color: 0x266b46, slope: 0.6 },
    { kind: "spore", count: 28, scale: [0.4, 1.9], color: 0x7c345e, glow: 0xf45ea8, solid: 0.25 },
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
