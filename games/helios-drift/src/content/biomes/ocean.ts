import { CALM, type BiomeDef } from "./types.ts";

export const ocean: BiomeDef = {
  name: "Frozen subsurface ocean",
  tag: "Ice sheets over a black sea. Pearls in the fissures, if the ice holds.",
  gravity: 7.1,
  air: { density: 0.78, scale: 2200, scatter: 0x6296c2, glow: 0xe6e4e0, haze: 0.44 },
  ground: { low: 0x326574, mid: 0xcfe0e8, high: 0xf2f7fa, steep: 0x6a98ac, accent: 0x24828a, detail: "ice" },
  bands: [-6, 260],
  glow: { color: 0x2bc2b8, strength: 0.8 },
  sea: { level: -34, kind: "water", color: 0x041d28 },
  clouds: { cover: 0.5, height: 2100, color: 0xe2eaf0 },
  weather: { kind: "snow", amount: 1, color: 0xffffff },
  hazards: { ...CALM, cold: 0.95, iceLimit: 130, geysers: 3.5, wind: 9 },
  sound: { bed: "wind", root: 0, dark: 0.3 },
  scatter: [
    { kind: "spike", count: 16, scale: [0.6, 3.2], color: 0xc6dbe2, far: true, solid: 0.5 },
    { kind: "slab", count: 12, scale: [0.6, 2.6], color: 0xb9d2da, glow: 0x2fb7b0, lean: true, forage: { chance: 0.16, drops: [{ item: "organics", units: 1 }], gather: 1.5, regrow: 100 } },
    { kind: "rock", count: 8, scale: [0.3, 1.2], color: 0xa5bcc4, lean: true },
  ],
  fauna: [
    { kind: "skyray", count: 6, scale: [0.8, 1.25], color: 0x38889e, accent: 0x9bd2e0, glow: 0x4ae8dc, altitude: [4.5, 13.0], speed: 5.6 },
    { kind: "crawler", count: 6, scale: [0.8, 1.15], color: 0x2b6e7c, accent: 0x7cb8c8, glow: 0x3ce0d4, speed: 1.7 },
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
