import { body, type SpeciesDef } from "./types.ts";

export const CITY: readonly SpeciesDef[] = [
  {
    id: "wire-rat", name: "Wire rat", plan: "beast", habitat: "ground", active: "night", rain: 0.1, temper: "shy", group: [3, 7], hp: 10, bite: 0, walk: 1, run: 5.6, sight: 11, common: 1.3, voice: "squeak",
    body: body(0.32, 0.085, 0.08, { neck: 0.05, head: 0.06, snout: 0.09, tail: 0.42, ear: 0.06, eye: 0.013 }), form: { low: true }, hide: [0.07, 0.14, 0.26], mark: [0.03, 0.4, 0.55], glow: null, swing: 0.08, patterns: ["saddle", "plain", "marbled"],
    note: "Nests in cable runs and lines them with stripped insulation.",
  },
  {
    id: "slate-dove", name: "Slate dove", plan: "flyer", habitat: "air", active: "day", rain: -0.5, temper: "shy", group: [6, 12], hp: 9, bite: 0, walk: 0.6, run: 10, sight: 14, common: 1.3, voice: "chirp",
    body: body(0.3, 0.09, 0.07, { neck: 0.09, head: 0.055, snout: 0.05, tail: 0.18, wing: 0.42, eye: 0.011 }), form: { beak: 0.05, fan: true }, hide: [0.6, 0.12, 0.42], mark: [0.82, 0.3, 0.32], glow: null, swing: 0.25, patterns: ["bands", "saddle", "spots"],
    note: "Has learned that the machines never look down. Eats well in the plazas.",
  },
  {
    id: "alley-hound", name: "Alley hound", plan: "beast", habitat: "ground", active: "any", rain: 0, temper: "hunter", group: [2, 4], hp: 48, bite: 9, walk: 1.6, run: 7.6, sight: 24, common: 0.7, voice: "growl",
    body: body(0.86, 0.17, 0.52, { neck: 0.26, head: 0.13, snout: 0.2, tail: 0.42, ear: 0.12, eye: 0.017, spike: 0.05 }), form: {}, hide: [0.08, 0.2, 0.24], mark: [0.07, 0.42, 0.42], glow: null, swing: 0.05, patterns: ["saddle", "stripes", "marbled"],
    note: "Descended from guard dogs. Works in small packs and circles before it commits.",
  },
  {
    id: "duct-roach", name: "Duct roach", plan: "crawler", habitat: "ground", active: "night", rain: 0.3, temper: "shy", group: [3, 8], hp: 12, bite: 0, walk: 1.2, run: 5, sight: 8, common: 1, voice: "click",
    body: body(0.42, 0.11, 0.18, { eye: 0.02 }), form: { legs: 3, antennae: true, shell: true }, hide: [0.05, 0.5, 0.17], mark: [0.09, 0.6, 0.4], glow: null, swing: 0.07, patterns: ["bands", "plain", "stripes"],
    note: "As long as a forearm and quite harmless, which nobody believes the first time.",
  },
  {
    id: "stilt-fox", name: "Stilt fox", plan: "beast", habitat: "ground", active: "day", rain: -0.2, temper: "shy", group: [1, 2], hp: 30, bite: 0, walk: 1.3, run: 8.4, sight: 24, common: 0.7, voice: "bleat",
    body: body(0.66, 0.12, 0.7, { neck: 0.3, head: 0.1, snout: 0.17, tail: 0.6, ear: 0.2, eye: 0.017 }), form: { brush: true }, hide: [0.055, 0.62, 0.38], mark: [0.05, 0.3, 0.12], glow: null, swing: 0.06, patterns: ["saddle", "bands", "spots"],
    note: "Long legs for stepping over kerbs and rubble. Watches people from two streets away.",
  },
  {
    id: "lamp-moth", name: "Lamp moth", plan: "flyer", habitat: "air", active: "night", rain: -0.8, temper: "calm", group: [3, 8], hp: 5, bite: 0, walk: 0.4, run: 3.4, sight: 6, common: 1.1, voice: "buzz",
    body: body(0.22, 0.05, 0.05, { neck: 0.02, head: 0.035, snout: 0.02, tail: 0.02, wing: 0.34, eye: 0.014 }), form: { moth: true, antennae: true }, hide: [0.1, 0.24, 0.56], mark: [0.04, 0.6, 0.3], glow: [0.09, 0.9, 0.6], swing: 0.4, patterns: ["spots", "bands", "marbled"],
    note: "Gathers under street lights. When the Citadel goes dark it lights itself.",
  },
];
