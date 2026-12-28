import { CALM, type BiomeDef } from "./types.ts";

export const wasteland: BiomeDef = {
  name: "Radioactive wasteland",
  tag: "A dead megacity. Isotopes in the craters, reactors in the ruins.",
  gravity: 9.6,
  air: { density: 0.52, scale: 3100, scatter: 0xd4a46c, glow: 0xffce78, haze: 0.11 },
  ground: { low: 0x6c5b44, mid: 0xa28b68, high: 0xcab28c, steep: 0x5c5142, accent: 0x869844, detail: "grit" },
  bands: [25, 380],
  glow: { color: 0xb2ee40, strength: 1.75 },
  sea: null,
  clouds: { cover: 0.30, height: 2700, color: 0xdcc094 },
  weather: { kind: "dust", amount: 0.38, color: 0xd4b682 },
  hazards: { ...CALM, radiation: 1.1, scramble: 0.85 },
  sound: { bed: "static", root: -3, dark: 0.9 },
  scatter: [
    { kind: "tower", count: 6, scale: [0.65, 2.4], color: 0x888072, far: true, solid: 6.5, slope: 0.4 },
    { kind: "rebar", count: 18, scale: [0.65, 1.85], color: 0x867c6a, solid: 0.8 },
    { kind: "slab", count: 26, scale: [0.45, 2.25], color: 0x928978, lean: true, forage: { chance: 0.08, drops: [{ item: "food", units: 1 }], gather: 1.5, regrow: 125 } },
    { kind: "rock", count: 14, scale: [0.35, 1.35], color: 0x7a705e, lean: true },
  ],
  fauna: [
    { kind: "beetle", count: 6, scale: [0.8, 1.2], color: 0x424432, accent: 0x687236, glow: 0xa8e838, speed: 1.6 },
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
