import { body, type SpeciesDef } from "./types.ts";

export const COAST: readonly SpeciesDef[] = [
  {
    id: "strand-crab", name: "Strand crab", plan: "crawler", habitat: "shore", active: "any", rain: 0.6, temper: "defensive", group: [2, 6], hp: 26, bite: 6, walk: 0.8, run: 3.4, sight: 11, common: 1.2, voice: "click",
    body: body(0.34, 0.2, 0.3, { eye: 0.03, spike: 0.05 }), form: { legs: 3, claws: true, wide: 1.6 }, hide: [0.03, 0.62, 0.36], mark: [0.1, 0.5, 0.7], glow: null, swing: 0.1, patterns: ["spots", "marbled", "plain"],
    note: "Walks sideways along the tide line and raises both claws at anything taller than itself.",
  },
  {
    id: "sailwing", name: "Sailwing", plan: "flyer", habitat: "air", active: "day", rain: -0.7, temper: "shy", group: [4, 9], hp: 14, bite: 0, walk: 0.7, run: 11, sight: 26, common: 1.2, voice: "screech",
    body: body(0.42, 0.11, 0.12, { neck: 0.12, head: 0.08, snout: 0.13, tail: 0.24, wing: 0.95, eye: 0.014 }), form: { soars: true, beak: 0.13, fan: true }, hide: [0.12, 0.08, 0.84], mark: [0.58, 0.16, 0.26], glow: null, swing: 0.05, patterns: ["saddle", "bands", "plain"],
    note: "Rides the wind off the cliffs in loose flocks and comes down to pick over the sand.",
  },
  {
    id: "reef-darter", name: "Reef darter", plan: "fish", habitat: "water", active: "any", rain: 0, temper: "shy", group: [6, 12], hp: 6, bite: 0, walk: 1.1, run: 6, sight: 9, common: 1, voice: "click",
    body: body(0.5, 0.1, 0, { tail: 0.2, spike: 0.1, eye: 0.022 }), form: {}, hide: [0.52, 0.72, 0.42], mark: [0.12, 0.85, 0.56], glow: null, swing: 0.4, patterns: ["bands", "stripes", "spots"],
    note: "Schools in the shallows. The whole group turns at once when a shadow crosses it.",
  },
  {
    id: "shellback", name: "Shellback", plan: "beast", habitat: "shore", active: "day", rain: 0.4, temper: "calm", group: [1, 3], hp: 120, bite: 0, walk: 0.35, run: 0.8, sight: 7, common: 0.7, voice: "grunt",
    body: body(0.9, 0.3, 0.26, { neck: 0.26, head: 0.12, snout: 0.1, tail: 0.16, eye: 0.018, spike: 0.05 }), form: { shell: true, low: true }, hide: [0.17, 0.26, 0.32], mark: [0.09, 0.4, 0.3], glow: null, swing: 0.08, patterns: ["marbled", "spots", "bands"],
    note: "Older than the Citadel. It pulls in its head and waits for trouble to get bored.",
  },
  {
    id: "tide-stalker", name: "Tide stalker", plan: "strider", habitat: "shore", active: "any", rain: 0.2, temper: "calm", group: [1, 3], hp: 40, bite: 5, walk: 0.9, run: 6.6, sight: 20, common: 0.8, voice: "croak",
    body: body(0.62, 0.17, 0.95, { neck: 0.72, head: 0.09, snout: 0.3, tail: 0.2, eye: 0.016 }), form: { beak: 0.3, fan: true }, hide: [0.57, 0.16, 0.5], mark: [0.6, 0.3, 0.16], glow: null, swing: 0.08, patterns: ["saddle", "stripes", "plain"],
    note: "Stands so still in the surf that crabs shelter under it. That is the idea.",
  },
  {
    id: "brine-lantern", name: "Brine lantern", plan: "jelly", habitat: "water", active: "night", rain: 0, temper: "defensive", group: [3, 7], hp: 16, bite: 7, walk: 0.35, run: 0.8, sight: 4, common: 1, voice: "hum",
    body: body(0.5, 0.26, 0, { tail: 0.95 }), form: {}, hide: [0.52, 0.4, 0.6], mark: [0.45, 0.7, 0.66], glow: [0.5, 0.9, 0.6], swing: 0.3, patterns: ["bands", "spots", "plain"],
    note: "Rises after dark and pulses in time with its neighbours. The threads sting.",
  },
];
