import { body, type SpeciesDef } from "./types.ts";

export const RAINFOREST: readonly SpeciesDef[] = [
  {
    id: "moss-tapir", name: "Moss tapir", plan: "beast", habitat: "ground", active: "day", rain: 0.5, temper: "calm", group: [2, 5], hp: 90, bite: 0, walk: 0.9, run: 5.2, sight: 15, common: 1.1, voice: "grunt",
    body: body(1.24, 0.32, 0.52, { neck: 0.26, head: 0.2, snout: 0.36, tail: 0.1, ear: 0.12, eye: 0.02 }), form: {}, hide: [0.08, 0.07, 0.06], mark: [0.14, 0.12, 0.1], glow: null, swing: 0.1, patterns: ["saddle", "spots", "stripes"],
    note: "Moss grows on its back in the wet months. The herd grazes in a ring.",
  },
  {
    id: "thornback", name: "Thornback", plan: "beast", habitat: "ground", active: "any", rain: 0.2, temper: "defensive", group: [1, 3], hp: 110, bite: 16, walk: 1.1, run: 7.2, sight: 14, common: 0.7, voice: "grunt",
    body: body(1.1, 0.33, 0.42, { neck: 0.2, head: 0.22, snout: 0.26, tail: 0.18, ear: 0.1, eye: 0.017, spike: 0.24 }), form: { tusks: true }, hide: [0.06, 0.24, 0.17], mark: [0.09, 0.44, 0.4], glow: null, swing: 0.05, patterns: ["stripes", "marbled", "plain"],
    note: "Lowers its head, scrapes the ground once, then charges. The scrape is the only warning.",
  },
  {
    id: "plume-glider", name: "Plume glider", plan: "flyer", habitat: "air", active: "day", rain: -0.2, temper: "shy", group: [3, 7], hp: 12, bite: 0, walk: 0.6, run: 9, sight: 18, common: 1.1, voice: "screech",
    body: body(0.4, 0.1, 0.09, { neck: 0.09, head: 0.085, snout: 0.09, tail: 0.62, wing: 0.55, eye: 0.014, ear: 0.1 }), form: { beak: 0.09, fan: true }, hide: [0.34, 0.76, 0.36], mark: [0.02, 0.85, 0.46], glow: null, swing: 0.5, patterns: ["bands", "saddle", "spots"],
    note: "No two flocks wear the same colours. Loud at dawn.",
  },
  {
    id: "pond-leaper", name: "Pond leaper", plan: "hopper", habitat: "ground", active: "any", rain: 1, temper: "shy", group: [2, 6], hp: 14, bite: 0, walk: 1.4, run: 6, sight: 9, common: 1.1, voice: "croak",
    body: body(0.36, 0.16, 0.26, { neck: 0.02, head: 0.15, snout: 0.07, tail: 0, eye: 0.045 }), form: { low: true }, hide: [0.3, 0.66, 0.34], mark: [0.13, 0.86, 0.5], glow: null, swing: 0.45, patterns: ["spots", "stripes", "marbled"],
    note: "Sings before rain and will not stop during it.",
  },
  {
    id: "jade-mantis", name: "Jade mantis", plan: "crawler", habitat: "ground", active: "day", rain: -0.3, temper: "hunter", group: [1, 1], hp: 60, bite: 14, walk: 0.8, run: 6.8, sight: 16, common: 0.55, voice: "hiss",
    body: body(1.05, 0.15, 0.66, { neck: 0.4, head: 0.14, eye: 0.06, spike: 0.05 }), form: { legs: 3, scythes: true, antennae: true }, hide: [0.33, 0.52, 0.32], mark: [0.18, 0.62, 0.56], glow: null, swing: 0.2, patterns: ["bands", "plain", "stripes"],
    note: "Waits among the ferns with its arms folded. As tall as your chest when it stands.",
  },
  {
    id: "vine-serpent", name: "Vine serpent", plan: "serpent", habitat: "ground", active: "night", rain: 0.4, temper: "defensive", group: [1, 2], hp: 45, bite: 12, walk: 0.8, run: 4.4, sight: 10, common: 0.7, voice: "hiss",
    body: body(3.1, 0.09, 0, { head: 0.12, snout: 0.12, eye: 0.018, spike: 0.03 }), form: {}, hide: [0.29, 0.52, 0.24], mark: [0.13, 0.7, 0.44], glow: null, swing: 0.35, patterns: ["bands", "saddle", "stripes"],
    note: "Hangs like a vine by day and hunts the forest floor after dark.",
  },
  {
    id: "fernstrider", name: "Fernstrider", plan: "strider", habitat: "ground", active: "day", rain: 0, temper: "calm", group: [2, 4], hp: 70, bite: 0, walk: 1.4, run: 9.6, sight: 24, common: 0.8, voice: "chirp",
    body: body(0.92, 0.27, 0.92, { neck: 0.62, head: 0.13, snout: 0.16, tail: 0.44, horn: 0.18, eye: 0.02 }), form: { beak: 0.16, fan: true }, hide: [0.52, 0.34, 0.2], mark: [0.07, 0.8, 0.46], glow: null, swing: 0.4, patterns: ["saddle", "stripes", "spots"],
    note: "The crest flushes with colour when it is alarmed. Outruns a sprinting human easily.",
  },
];
