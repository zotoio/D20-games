import { CALM, type BiomeDef } from "./types.ts";

export const wasteland: BiomeDef = {
  name: "Radioactive wasteland",
  tag: "A dead megacity. Isotopes in the craters, reactors in the ruins.",
  gravity: 9.6,
  air: { density: 0.95, scale: 2500, scatter: 0x86906a, glow: 0xe8c070, haze: 0.4 },
  ground: { low: 0x3b3a2b, mid: 0x5b5640, high: 0x767056, steep: 0x37342b, accent: 0x5a6a2a, detail: "grit" },
  bands: [25, 380],
  glow: { color: 0xa8e03a, strength: 1.6 },
  sea: null,
  clouds: { cover: 0.5, height: 2400, color: 0x9a9468 },
  weather: { kind: "dust", amount: 0.5, color: 0xb0a874 },
  hazards: { ...CALM, radiation: 1.1, scramble: 0.85 },
  sound: { bed: "static", root: -3, dark: 0.9 },
  scatter: [
    { kind: "tower", count: 5, scale: [0.6, 2.3], color: 0x5d5a4e, far: true, solid: 6.5, slope: 0.4 },
    { kind: "rebar", count: 16, scale: [0.6, 1.8], color: 0x625c4c, solid: 0.8 },
    { kind: "slab", count: 24, scale: [0.4, 2.2], color: 0x6b6656, lean: true },
    { kind: "rock", count: 14, scale: [0.3, 1.3], color: 0x55503f, lean: true },
  ],
  deposits: [
    { item: "enriched", weight: 5, units: [4, 7] },
    { item: "salvage", weight: 4, units: [3, 6] },
    { item: "core", weight: 1, units: [1, 2] },
  ],
  guards: ["walker", "walker", "sentry"],
  floaters: 0,
  warning: "Fallout pockets blind the radar. Watch the dosimeter instead.",
};
