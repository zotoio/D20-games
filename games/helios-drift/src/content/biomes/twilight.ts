import { CALM, type BiomeDef } from "./types.ts";

export const twilight: BiomeDef = {
  name: "Tidally locked twilight world",
  tag: "One side glass, one side ice. Safe in the dusk ring between them.",
  gravity: 9.3,
  air: { density: 0.7, scale: 2400, scatter: 0x7c5a88, glow: 0xff9250, haze: 0.24 },
  ground: { low: 0x54332a, mid: 0x7f4e3c, high: 0xb0846d, steep: 0x3e2a25, accent: 0x68acc0, detail: "grit" },
  bands: [40, 480],
  glow: { color: 0xffa860, strength: 0.4 },
  sea: null,
  clouds: { cover: 0.34, height: 2700, color: 0xd09a80 },
  weather: { kind: "dust", amount: 0.4, color: 0xd8a184 },
  hazards: { ...CALM, heat: 3.2, cold: 2.6, wind: 6 },
  sound: { bed: "wind", root: 2, dark: 0.4 },
  scatter: [
    { kind: "spire", count: 6, scale: [0.5, 2.6], color: 0x6a4a3c, far: true, solid: 1.3, slope: 0.6 },
    { kind: "shard", count: 6, scale: [0.4, 1.9], color: 0xc8b49a, glow: 0xffb070, solid: 0.8 },
    { kind: "rock", count: 28, scale: [0.3, 1.9], color: 0x6b4a3b, lean: true, forage: { chance: 0.1, drops: [{ item: "food", units: 1 }], gather: 1.4, regrow: 110 } },
    { kind: "dune", count: 7, scale: [0.7, 1.9], color: 0x86604a, lean: true },
  ],
  fauna: [
    { kind: "strider", count: 6, scale: [0.82, 1.18], color: 0x68486c, accent: 0xc2784e, glow: 0xffb268, speed: 2.2 },
    { kind: "crawler", count: 5, scale: [0.8, 1.15], color: 0x7e5446, accent: 0x6ea8bc, glow: 0xffaa58, speed: 1.8 },
  ],
  deposits: [
    { item: "silica", weight: 5, units: [5, 9], light: [0.2, 0.62] },
    { item: "nightcrystal", weight: 4, units: [3, 6], light: [-0.62, -0.2] },
    { item: "scrap", weight: 1, units: [5, 8] },
  ],
  guards: ["walker", "sentry"],
  floaters: 0,
  warning: "The terminator is behind you. Every metre from dusk costs more.",
};
