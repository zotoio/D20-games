import { CALM, type BiomeDef } from "./types.ts";

export const shards: BiomeDef = {
  name: "Shattered asteroid ring",
  tag: "A broken moon. Metal in the rocks, dead stations between them.",
  gravity: 0,
  air: { density: 0, scale: 1, scatter: 0x000000, glow: 0x000000, haze: 0 },
  ground: { low: 0x3d3831, mid: 0x5a5248, high: 0x756a5b, steep: 0x332e29, accent: 0x8a5f3c, detail: "rock" },
  bands: [0, 1],
  glow: { color: 0x000000, strength: 0 },
  sea: null,
  clouds: null,
  weather: { kind: "none", amount: 0, color: 0xffffff },
  hazards: CALM,
  sound: { bed: "static", root: -2, dark: 0.4 },
  scatter: [],
  deposits: [
    { item: "nickel", weight: 7, units: [6, 14] },
    { item: "platinum", weight: 3, units: [3, 7] },
    { item: "titanium", weight: 2, units: [4, 9] },
  ],
  guards: ["drone", "raider"],
  floaters: 0,
  warning: "Vacuum. Thrusters only, and nothing to stop you but the rocks.",
};
