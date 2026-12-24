import { body, type SpeciesDef } from "./types.ts";

export const CAVES: readonly SpeciesDef[] = [
  {
    id: "ridge-ram", name: "Ridge ram", plan: "beast", habitat: "ground", active: "day", rain: -0.1, temper: "defensive", group: [3, 6], hp: 80, bite: 13, walk: 1.1, run: 7, sight: 24, common: 1.2, voice: "bleat",
    body: body(1, 0.28, 0.6, { neck: 0.36, head: 0.15, snout: 0.18, tail: 0.1, ear: 0.1, horn: 0.5, eye: 0.018 }), form: {}, hide: [0.09, 0.18, 0.56], mark: [0.07, 0.3, 0.24], glow: null, swing: 0.05, patterns: ["saddle", "plain", "marbled"],
    note: "The horns keep growing. Old rams carry their history in a full curl.",
  },
  {
    id: "hollow-bat", name: "Hollow bat", plan: "flyer", habitat: "caveAir", active: "any", rain: 0, temper: "shy", group: [5, 10], hp: 8, bite: 0, walk: 0.4, run: 8, sight: 9, common: 1.2, voice: "squeak",
    body: body(0.24, 0.075, 0.04, { neck: 0.03, head: 0.06, snout: 0.045, tail: 0.04, ear: 0.13, wing: 0.56, eye: 0.008 }), form: { bat: true }, hide: [0.93, 0.12, 0.2], mark: [0.02, 0.4, 0.38], glow: null, swing: 0.12, patterns: ["plain", "bands", "marbled"],
    note: "Leaves by both mouths at dusk. Follow the stream of them to find a way in.",
  },
  {
    id: "blind-newt", name: "Blind newt", plan: "beast", habitat: "cave", active: "any", rain: 0, temper: "shy", group: [2, 4], hp: 18, bite: 0, walk: 0.6, run: 3.2, sight: 6, common: 1, voice: "croak",
    body: body(0.62, 0.11, 0.1, { neck: 0.05, head: 0.12, snout: 0.09, tail: 0.6, ear: 0.13, eye: 0.004, spike: 0.05 }), form: { gills: true, low: true }, hide: [0.97, 0.32, 0.74], mark: [0.95, 0.6, 0.5], glow: [0.93, 0.8, 0.62], swing: 0.12, patterns: ["spots", "plain", "stripes"],
    note: "Pale, eyeless and completely unbothered by your lamp. The gills glow when it breathes.",
  },
  {
    id: "shard-crawler", name: "Shard crawler", plan: "crawler", habitat: "cave", active: "any", rain: 0, temper: "defensive", group: [1, 3], hp: 70, bite: 10, walk: 0.5, run: 2.6, sight: 7, common: 1, voice: "click",
    body: body(0.66, 0.22, 0.32, { spike: 0.26, eye: 0.024 }), form: { legs: 4, crystals: true, shell: true }, hide: [0.62, 0.14, 0.2], mark: [0.7, 0.36, 0.56], glow: [0.72, 0.85, 0.66], swing: 0.35, patterns: ["marbled", "plain", "bands"],
    note: "Eats crystal and wears what it cannot digest. Easily mistaken for the scenery.",
  },
  {
    id: "pale-weaver", name: "Pale weaver", plan: "crawler", habitat: "cave", active: "any", rain: 0, temper: "hunter", group: [1, 2], hp: 55, bite: 12, walk: 0.9, run: 5.4, sight: 13, common: 0.6, voice: "hiss",
    body: body(0.78, 0.2, 0.68, { eye: 0.028, spike: 0.03 }), form: { legs: 4 }, hide: [0.1, 0.12, 0.62], mark: [0.99, 0.5, 0.34], glow: null, swing: 0.1, patterns: ["spots", "stripes", "bands"],
    note: "Feels your footsteps through the floor long before it sees you.",
  },
  {
    id: "drift-lantern", name: "Drift lantern", plan: "jelly", habitat: "caveAir", active: "any", rain: 0, temper: "calm", group: [2, 6], hp: 14, bite: 0, walk: 0.3, run: 0.7, sight: 4, common: 1, voice: "hum",
    body: body(0.44, 0.24, 0, { tail: 0.7 }), form: {}, hide: [0.76, 0.4, 0.58], mark: [0.7, 0.7, 0.7], glow: [0.74, 0.95, 0.68], swing: 0.4, patterns: ["bands", "plain", "spots"],
    note: "Floats on warm air from the deep galleries. Miners once steered by them.",
  },
];
