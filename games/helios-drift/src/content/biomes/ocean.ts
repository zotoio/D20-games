import { CALM, type BiomeDef } from "./types.ts";

export const ocean: BiomeDef = {
  name: "Frozen subsurface ocean",
  tag: "Ice sheets over a black sea. Pearls in the fissures, if the ice holds.",
  gravity: 7.1,
  air: { density: 0.8, scale: 2200, scatter: 0x6f9cc4, glow: 0xe4e0dc, haze: 0.55 },
  ground: { low: 0x3f6f78, mid: 0xd5e0e4, high: 0xf0f3f3, steep: 0x7fa6b4, accent: 0x2f7c80, detail: "ice" },
  bands: [-6, 260],
  glow: { color: 0x2fb7b0, strength: 0.7 },
  sea: { level: -34, kind: "water", color: 0x06222a },
  clouds: { cover: 0.55, height: 2100, color: 0xdfe6ea },
  weather: { kind: "snow", amount: 1, color: 0xffffff },
  hazards: { ...CALM, cold: 0.95, iceLimit: 130, geysers: 3.5, wind: 9 },
  sound: { bed: "wind", root: 0, dark: 0.3 },
  scatter: [
    { kind: "spike", count: 16, scale: [0.6, 3.2], color: 0xc6dbe2, far: true, solid: 0.5 },
    { kind: "slab", count: 12, scale: [0.6, 2.6], color: 0xb9d2da, glow: 0x2fb7b0, lean: true },
    { kind: "rock", count: 8, scale: [0.3, 1.2], color: 0xa5bcc4, lean: true },
  ],
  deposits: [
    { item: "hydrate", weight: 6, units: [5, 9] },
    { item: "pearl", weight: 2, units: [2, 4] },
    { item: "cryoisotope", weight: 2, units: [4, 7] },
  ],
  guards: ["walker", "sentry"],
  floaters: 0,
  warning: "Whiteout. The sheet flexes under anything heavier than a Dart.",
};
