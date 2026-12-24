import { body, type SpeciesDef } from "./types.ts";

export const VOLCANO: readonly SpeciesDef[] = [
  {
    id: "ember-skink", name: "Ember skink", plan: "beast", habitat: "ground", active: "day", rain: -0.6, temper: "shy", group: [2, 5], hp: 20, bite: 0, walk: 1, run: 6.4, sight: 13, common: 1.3, voice: "hiss",
    body: body(0.62, 0.1, 0.12, { neck: 0.08, head: 0.1, snout: 0.12, tail: 0.78, eye: 0.014, spike: 0.07 }), form: { low: true }, hide: [0.03, 0.16, 0.13], mark: [0.045, 0.95, 0.5], glow: [0.045, 1, 0.52], swing: 0.06, patterns: ["stripes", "bands", "spots"],
    note: "Basks beside open vents until its markings light up, then hunts on the stored heat.",
  },
  {
    id: "ash-vulture", name: "Ash vulture", plan: "flyer", habitat: "air", active: "day", rain: -0.3, temper: "calm", group: [2, 5], hp: 34, bite: 0, walk: 0.7, run: 10, sight: 28, common: 1, voice: "screech",
    body: body(0.72, 0.19, 0.24, { neck: 0.26, head: 0.09, snout: 0.13, tail: 0.32, wing: 1.35, eye: 0.013 }), form: { soars: true, cruise: 26, beak: 0.13, fan: true }, hide: [0.05, 0.1, 0.16], mark: [0.02, 0.6, 0.4], glow: null, swing: 0.06, patterns: ["bands", "saddle", "plain"],
    note: "Circles the crater on rising heat and hardly ever flaps.",
  },
  {
    id: "magma-beetle", name: "Magma beetle", plan: "crawler", habitat: "ground", active: "any", rain: -0.4, temper: "defensive", group: [1, 4], hp: 85, bite: 12, walk: 0.6, run: 3.4, sight: 9, common: 1, voice: "click",
    body: body(0.82, 0.28, 0.34, { horn: 0.36, eye: 0.026 }), form: { legs: 3, shell: true }, hide: [0.02, 0.18, 0.1], mark: [0.04, 0.9, 0.46], glow: [0.04, 1, 0.5], swing: 0.06, patterns: ["marbled", "bands", "stripes"],
    note: "Molten seams show between its plates. It rolls hot stones home to its burrow.",
  },
  {
    id: "basalt-ox", name: "Basalt ox", plan: "beast", habitat: "ground", active: "any", rain: 0, temper: "defensive", group: [2, 4], hp: 190, bite: 22, walk: 0.8, run: 6.2, sight: 17, common: 0.7, voice: "grunt",
    body: body(1.6, 0.46, 0.74, { neck: 0.32, head: 0.26, snout: 0.26, tail: 0.5, ear: 0.13, horn: 0.6, eye: 0.02, spike: 0.12 }), form: { tuft: true }, hide: [0.05, 0.08, 0.15], mark: [0.06, 0.2, 0.34], glow: [0.05, 1, 0.5], swing: 0.04, patterns: ["marbled", "plain", "saddle"],
    note: "Hide like cooled lava. A herd on the move sounds like the mountain waking up.",
  },
  {
    id: "cinder-wyrm", name: "Cinder wyrm", plan: "serpent", habitat: "ground", active: "night", rain: -0.8, temper: "hunter", group: [1, 1], hp: 95, bite: 18, walk: 1, run: 5.8, sight: 17, common: 0.55, voice: "hiss",
    body: body(4.2, 0.15, 0, { head: 0.2, snout: 0.2, eye: 0.024, spike: 0.13, horn: 0.2 }), form: { hood: true }, hide: [0.01, 0.24, 0.11], mark: [0.05, 0.95, 0.5], glow: [0.04, 1, 0.52], swing: 0.05, patterns: ["bands", "stripes", "saddle"],
    note: "Swims through loose ash. At night the glow gives it away, and it knows it.",
  },
  {
    id: "soot-hopper", name: "Soot hopper", plan: "hopper", habitat: "ground", active: "any", rain: -0.2, temper: "shy", group: [3, 6], hp: 14, bite: 0, walk: 1.7, run: 7.8, sight: 17, common: 1.2, voice: "squeak",
    body: body(0.34, 0.13, 0.32, { neck: 0.06, head: 0.1, snout: 0.09, tail: 0.5, ear: 0.24, eye: 0.02 }), form: {}, hide: [0.06, 0.12, 0.24], mark: [0.07, 0.34, 0.6], glow: null, swing: 0.06, patterns: ["saddle", "plain", "bands"],
    note: "Thumps the ground before a tremor. Worth listening to.",
  },
];
