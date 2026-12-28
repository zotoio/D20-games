import { CALM, type BiomeDef } from "./types.ts";

export const crystal: BiomeDef = {
  name: "Crystalline ice moon",
  tag: "Low gravity and clear glaciers. Isotopes in the ice, wrecks on it.",
  gravity: 2.6,
  air: { density: 0.09, scale: 1500, scatter: 0x4e7cb8, glow: 0xd8b6dc, haze: 0.02 },
  ground: { low: 0x5c7f99, mid: 0xb6cfdc, high: 0xe6eff4, steep: 0x6c899e, accent: 0x826cb8, detail: "ice" },
  bands: [30, 420],
  glow: { color: 0x9a82dc, strength: 0.58 },
  sea: null,
  clouds: null,
  weather: { kind: "snow", amount: 0.12, color: 0xdfeaf2 },
  hazards: { ...CALM, cold: 0.35 },
  sound: { bed: "glass", root: 5, dark: 0.1 },
  scatter: [
    { kind: "shard", count: 11, scale: [0.7, 4.2], color: 0xa9c8da, glow: 0x8f7fd6, far: true, solid: 0.8, slope: 0.7 },
    { kind: "rock", count: 16, scale: [0.3, 1.6], color: 0xa9bac4, lean: true, forage: { chance: 0.08, drops: [{ item: "organics", units: 1 }], gather: 1.55, regrow: 140 } },
    { kind: "spike", count: 14, scale: [0.4, 1.4], color: 0xcfe0e8, solid: 0.35 },
  ],
  fauna: [
    { kind: "crawler", count: 8, scale: [0.85, 1.3], color: 0x5c8ab8, accent: 0x8e6cd8, glow: 0x7ce6ff, speed: 1.9 },
    { kind: "skyray", count: 5, scale: [0.75, 1.15], color: 0x80a8d0, accent: 0x9878dc, glow: 0xb6d8ff, altitude: [5.0, 14.0], speed: 5.4 },
  ],
  deposits: [
    { item: "cryoisotope", weight: 7, units: [5, 9] },
    { item: "nickel", weight: 2, units: [5, 9] },
    { item: "scrap", weight: 2, units: [5, 8] },
  ],
  guards: ["walker"],
  floaters: 0,
  warning: "Minus 140. The suit heater can hold this for a while.",
};
