import { SeededRng, clamp01, hashString } from "@demos/core";
import type { BiomeId } from "./types.ts";

/** Skeleton families. Each one has its own mesh builder, gait and way of moving. */
export type Plan = "beast" | "hopper" | "strider" | "crawler" | "flyer" | "fish" | "serpent" | "jelly";
export type Habitat = "ground" | "shore" | "water" | "air" | "cave" | "caveAir";
export type Active = "day" | "night" | "any";
/** shy runs from everything, calm only from close danger, defensive fights when hurt or crowded, hunter attacks. */
export type Temper = "shy" | "calm" | "defensive" | "hunter";
export type Pattern = "plain" | "stripes" | "spots" | "bands" | "saddle" | "marbled";
export type Voice = "chirp" | "squeak" | "growl" | "grunt" | "hiss" | "click" | "croak" | "bleat" | "screech" | "hum" | "buzz";
type Hsl = readonly [h: number, s: number, l: number];

/** Resting proportions in metres. A builder reads the ones its plan uses. */
export interface Body {
  len: number;
  girth: number;
  leg: number;
  neck: number;
  head: number;
  snout: number;
  tail: number;
  ear: number;
  horn: number;
  spike: number;
  wing: number;
  eye: number;
}

/** Fixed features that make a species recognisable whatever its variant. */
export interface Form {
  legs?: 3 | 4;
  shell?: boolean;
  claws?: boolean;
  scythes?: boolean;
  tusks?: boolean;
  beak?: number;
  antennae?: boolean;
  crystals?: boolean;
  bat?: boolean;
  moth?: boolean;
  hood?: boolean;
  low?: boolean;
  fan?: boolean;
  wide?: number;
}

export interface Species {
  id: string;
  name: string;
  biome: BiomeId;
  plan: Plan;
  habitat: Habitat;
  active: Active;
  /** Fondness for rain, from -1 (hides) to 1 (comes out for it). */
  rain: number;
  temper: Temper;
  group: readonly [number, number];
  hp: number;
  bite: number;
  walk: number;
  run: number;
  sight: number;
  /** How often it turns up compared with its neighbours. */
  common: number;
  voice: Voice;
  body: Body;
  form: Form;
  hide: Hsl;
  mark: Hsl;
  glow: Hsl | null;
  /** Hue swing across variants, in turns. */
  swing: number;
  patterns: readonly Pattern[];
  note: string;
}

const body = (len: number, girth: number, leg: number, o: Partial<Body> = {}): Body => ({ len, girth, leg, neck: 0.3, head: 0.16, snout: 0.16, tail: 0.3, ear: 0, horn: 0, spike: 0, wing: 0, eye: 0.03, ...o });

export const SPECIES: readonly Species[] = [
  // ---- Coast ---------------------------------------------------------------
  {
    id: "strand-crab", name: "Strand crab", biome: "coast", plan: "crawler", habitat: "shore", active: "any", rain: 0.6, temper: "defensive", group: [2, 6], hp: 26, bite: 6, walk: 0.8, run: 3.4, sight: 11, common: 1.2, voice: "click",
    body: body(0.34, 0.2, 0.3, { eye: 0.03, spike: 0.05 }), form: { legs: 3, claws: true, wide: 1.6 }, hide: [0.03, 0.62, 0.36], mark: [0.1, 0.5, 0.7], glow: null, swing: 0.1, patterns: ["spots", "marbled", "plain"],
    note: "Walks sideways along the tide line and raises both claws at anything taller than itself.",
  },
  {
    id: "sailwing", name: "Sailwing", biome: "coast", plan: "flyer", habitat: "air", active: "day", rain: -0.7, temper: "shy", group: [4, 9], hp: 14, bite: 0, walk: 0.7, run: 11, sight: 26, common: 1.2, voice: "screech",
    body: body(0.42, 0.11, 0.12, { neck: 0.12, head: 0.08, snout: 0.13, tail: 0.24, wing: 0.95, eye: 0.014 }), form: { beak: 0.13, fan: true }, hide: [0.12, 0.08, 0.84], mark: [0.58, 0.16, 0.26], glow: null, swing: 0.05, patterns: ["saddle", "bands", "plain"],
    note: "Rides the wind off the cliffs in loose flocks and comes down to pick over the sand.",
  },
  {
    id: "reef-darter", name: "Reef darter", biome: "coast", plan: "fish", habitat: "water", active: "any", rain: 0, temper: "shy", group: [6, 12], hp: 6, bite: 0, walk: 1.1, run: 6, sight: 9, common: 1, voice: "click",
    body: body(0.5, 0.1, 0, { tail: 0.2, spike: 0.1, eye: 0.022 }), form: {}, hide: [0.52, 0.72, 0.42], mark: [0.12, 0.85, 0.56], glow: null, swing: 0.4, patterns: ["bands", "stripes", "spots"],
    note: "Schools in the shallows. The whole group turns at once when a shadow crosses it.",
  },
  {
    id: "shellback", name: "Shellback", biome: "coast", plan: "beast", habitat: "shore", active: "day", rain: 0.4, temper: "calm", group: [1, 3], hp: 120, bite: 0, walk: 0.35, run: 0.8, sight: 7, common: 0.7, voice: "grunt",
    body: body(0.9, 0.3, 0.26, { neck: 0.26, head: 0.12, snout: 0.1, tail: 0.16, eye: 0.018, spike: 0.05 }), form: { shell: true, low: true }, hide: [0.17, 0.26, 0.32], mark: [0.09, 0.4, 0.3], glow: null, swing: 0.08, patterns: ["marbled", "spots", "bands"],
    note: "Older than the Citadel. It pulls in its head and waits for trouble to get bored.",
  },
  {
    id: "tide-stalker", name: "Tide stalker", biome: "coast", plan: "strider", habitat: "shore", active: "any", rain: 0.2, temper: "calm", group: [1, 3], hp: 40, bite: 5, walk: 0.9, run: 6.6, sight: 20, common: 0.8, voice: "croak",
    body: body(0.62, 0.17, 0.95, { neck: 0.72, head: 0.09, snout: 0.3, tail: 0.2, eye: 0.016 }), form: { beak: 0.3, fan: true }, hide: [0.57, 0.16, 0.5], mark: [0.6, 0.3, 0.16], glow: null, swing: 0.08, patterns: ["saddle", "stripes", "plain"],
    note: "Stands so still in the surf that crabs shelter under it. That is the idea.",
  },
  {
    id: "brine-lantern", name: "Brine lantern", biome: "coast", plan: "jelly", habitat: "water", active: "night", rain: 0, temper: "defensive", group: [3, 7], hp: 16, bite: 7, walk: 0.35, run: 0.8, sight: 4, common: 1, voice: "hum",
    body: body(0.5, 0.26, 0, { tail: 0.95 }), form: {}, hide: [0.52, 0.4, 0.6], mark: [0.45, 0.7, 0.66], glow: [0.5, 0.9, 0.6], swing: 0.3, patterns: ["bands", "spots", "plain"],
    note: "Rises after dark and pulses in time with its neighbours. The threads sting.",
  },

  // ---- Citadel -------------------------------------------------------------
  {
    id: "wire-rat", name: "Wire rat", biome: "city", plan: "beast", habitat: "ground", active: "night", rain: 0.1, temper: "shy", group: [3, 7], hp: 10, bite: 0, walk: 1, run: 5.6, sight: 11, common: 1.3, voice: "squeak",
    body: body(0.32, 0.085, 0.08, { neck: 0.05, head: 0.06, snout: 0.09, tail: 0.42, ear: 0.06, eye: 0.013 }), form: { low: true }, hide: [0.07, 0.14, 0.26], mark: [0.03, 0.4, 0.55], glow: null, swing: 0.08, patterns: ["saddle", "plain", "marbled"],
    note: "Nests in cable runs and lines them with stripped insulation.",
  },
  {
    id: "slate-dove", name: "Slate dove", biome: "city", plan: "flyer", habitat: "air", active: "day", rain: -0.5, temper: "shy", group: [6, 12], hp: 9, bite: 0, walk: 0.6, run: 10, sight: 14, common: 1.3, voice: "chirp",
    body: body(0.3, 0.09, 0.07, { neck: 0.09, head: 0.055, snout: 0.05, tail: 0.18, wing: 0.42, eye: 0.011 }), form: { beak: 0.05, fan: true }, hide: [0.6, 0.12, 0.42], mark: [0.82, 0.3, 0.32], glow: null, swing: 0.25, patterns: ["bands", "saddle", "spots"],
    note: "Has learned that the machines never look down. Eats well in the plazas.",
  },
  {
    id: "alley-hound", name: "Alley hound", biome: "city", plan: "beast", habitat: "ground", active: "any", rain: 0, temper: "hunter", group: [2, 4], hp: 48, bite: 9, walk: 1.6, run: 7.6, sight: 24, common: 0.7, voice: "growl",
    body: body(0.86, 0.17, 0.52, { neck: 0.26, head: 0.13, snout: 0.2, tail: 0.42, ear: 0.12, eye: 0.017, spike: 0.05 }), form: {}, hide: [0.08, 0.2, 0.24], mark: [0.07, 0.42, 0.42], glow: null, swing: 0.05, patterns: ["saddle", "stripes", "marbled"],
    note: "Descended from guard dogs. Works in small packs and circles before it commits.",
  },
  {
    id: "duct-roach", name: "Duct roach", biome: "city", plan: "crawler", habitat: "ground", active: "night", rain: 0.3, temper: "shy", group: [3, 8], hp: 12, bite: 0, walk: 1.2, run: 5, sight: 8, common: 1, voice: "click",
    body: body(0.42, 0.11, 0.18, { eye: 0.02 }), form: { legs: 3, antennae: true, shell: true }, hide: [0.05, 0.5, 0.17], mark: [0.09, 0.6, 0.4], glow: null, swing: 0.07, patterns: ["bands", "plain", "stripes"],
    note: "As long as a forearm and quite harmless, which nobody believes the first time.",
  },
  {
    id: "stilt-fox", name: "Stilt fox", biome: "city", plan: "beast", habitat: "ground", active: "day", rain: -0.2, temper: "shy", group: [1, 2], hp: 30, bite: 0, walk: 1.3, run: 8.4, sight: 24, common: 0.7, voice: "bleat",
    body: body(0.66, 0.12, 0.7, { neck: 0.3, head: 0.1, snout: 0.17, tail: 0.6, ear: 0.2, eye: 0.017 }), form: {}, hide: [0.055, 0.62, 0.38], mark: [0.05, 0.3, 0.12], glow: null, swing: 0.06, patterns: ["saddle", "bands", "spots"],
    note: "Long legs for stepping over kerbs and rubble. Watches people from two streets away.",
  },
  {
    id: "lamp-moth", name: "Lamp moth", biome: "city", plan: "flyer", habitat: "air", active: "night", rain: -0.8, temper: "calm", group: [3, 8], hp: 5, bite: 0, walk: 0.4, run: 3.4, sight: 6, common: 1.1, voice: "buzz",
    body: body(0.22, 0.05, 0.05, { neck: 0.02, head: 0.035, snout: 0.02, tail: 0.02, wing: 0.34, eye: 0.014 }), form: { moth: true, antennae: true }, hide: [0.1, 0.24, 0.56], mark: [0.04, 0.6, 0.3], glow: [0.09, 0.9, 0.6], swing: 0.4, patterns: ["spots", "bands", "marbled"],
    note: "Gathers under street lights. When the Citadel goes dark it lights itself.",
  },

  // ---- Rainforest ----------------------------------------------------------
  {
    id: "moss-tapir", name: "Moss tapir", biome: "rainforest", plan: "beast", habitat: "ground", active: "day", rain: 0.5, temper: "calm", group: [2, 5], hp: 90, bite: 0, walk: 0.9, run: 5.2, sight: 15, common: 1.1, voice: "grunt",
    body: body(1.24, 0.32, 0.52, { neck: 0.26, head: 0.2, snout: 0.36, tail: 0.1, ear: 0.12, eye: 0.02 }), form: {}, hide: [0.24, 0.26, 0.2], mark: [0.15, 0.24, 0.62], glow: null, swing: 0.1, patterns: ["saddle", "spots", "stripes"],
    note: "Moss grows on its back in the wet months. The herd grazes in a ring.",
  },
  {
    id: "thornback", name: "Thornback", biome: "rainforest", plan: "beast", habitat: "ground", active: "any", rain: 0.2, temper: "defensive", group: [1, 3], hp: 110, bite: 16, walk: 1.1, run: 7.2, sight: 14, common: 0.7, voice: "grunt",
    body: body(1.1, 0.33, 0.42, { neck: 0.2, head: 0.22, snout: 0.26, tail: 0.18, ear: 0.1, eye: 0.017, spike: 0.24 }), form: { tusks: true }, hide: [0.06, 0.24, 0.17], mark: [0.09, 0.44, 0.4], glow: null, swing: 0.05, patterns: ["stripes", "marbled", "plain"],
    note: "Lowers its head, scrapes the ground once, then charges. The scrape is the only warning.",
  },
  {
    id: "plume-glider", name: "Plume glider", biome: "rainforest", plan: "flyer", habitat: "air", active: "day", rain: -0.2, temper: "shy", group: [3, 7], hp: 12, bite: 0, walk: 0.6, run: 9, sight: 18, common: 1.1, voice: "screech",
    body: body(0.4, 0.1, 0.09, { neck: 0.09, head: 0.085, snout: 0.09, tail: 0.62, wing: 0.55, eye: 0.014, ear: 0.1 }), form: { beak: 0.09, fan: true }, hide: [0.34, 0.76, 0.36], mark: [0.02, 0.85, 0.46], glow: null, swing: 0.5, patterns: ["bands", "saddle", "spots"],
    note: "No two flocks wear the same colours. Loud at dawn.",
  },
  {
    id: "pond-leaper", name: "Pond leaper", biome: "rainforest", plan: "hopper", habitat: "ground", active: "any", rain: 1, temper: "shy", group: [2, 6], hp: 14, bite: 0, walk: 1.4, run: 6, sight: 9, common: 1.1, voice: "croak",
    body: body(0.36, 0.16, 0.26, { neck: 0.02, head: 0.15, snout: 0.07, tail: 0, eye: 0.045 }), form: { low: true }, hide: [0.3, 0.66, 0.34], mark: [0.13, 0.86, 0.5], glow: null, swing: 0.45, patterns: ["spots", "stripes", "marbled"],
    note: "Sings before rain and will not stop during it.",
  },
  {
    id: "jade-mantis", name: "Jade mantis", biome: "rainforest", plan: "crawler", habitat: "ground", active: "day", rain: -0.3, temper: "hunter", group: [1, 1], hp: 60, bite: 14, walk: 0.8, run: 6.8, sight: 16, common: 0.55, voice: "hiss",
    body: body(1.05, 0.15, 0.66, { neck: 0.4, head: 0.14, eye: 0.06, spike: 0.05 }), form: { legs: 3, scythes: true, antennae: true }, hide: [0.33, 0.52, 0.32], mark: [0.18, 0.62, 0.56], glow: null, swing: 0.2, patterns: ["bands", "plain", "stripes"],
    note: "Waits among the ferns with its arms folded. As tall as your chest when it stands.",
  },
  {
    id: "vine-serpent", name: "Vine serpent", biome: "rainforest", plan: "serpent", habitat: "ground", active: "night", rain: 0.4, temper: "defensive", group: [1, 2], hp: 45, bite: 12, walk: 0.8, run: 4.4, sight: 10, common: 0.7, voice: "hiss",
    body: body(3.1, 0.09, 0, { head: 0.12, snout: 0.12, eye: 0.018, spike: 0.03 }), form: {}, hide: [0.29, 0.52, 0.24], mark: [0.13, 0.7, 0.44], glow: null, swing: 0.35, patterns: ["bands", "saddle", "stripes"],
    note: "Hangs like a vine by day and hunts the forest floor after dark.",
  },
  {
    id: "fernstrider", name: "Fernstrider", biome: "rainforest", plan: "strider", habitat: "ground", active: "day", rain: 0, temper: "calm", group: [2, 4], hp: 70, bite: 0, walk: 1.4, run: 9.6, sight: 24, common: 0.8, voice: "chirp",
    body: body(0.92, 0.27, 0.92, { neck: 0.62, head: 0.13, snout: 0.16, tail: 0.44, horn: 0.18, eye: 0.02 }), form: { beak: 0.16, fan: true }, hide: [0.52, 0.34, 0.2], mark: [0.07, 0.8, 0.46], glow: null, swing: 0.4, patterns: ["saddle", "stripes", "spots"],
    note: "The crest flushes with colour when it is alarmed. Outruns a sprinting human easily.",
  },

  // ---- Highlands and caves ---------------------------------------------------
  {
    id: "ridge-ram", name: "Ridge ram", biome: "caves", plan: "beast", habitat: "ground", active: "day", rain: -0.1, temper: "defensive", group: [3, 6], hp: 80, bite: 13, walk: 1.1, run: 7, sight: 24, common: 1.2, voice: "bleat",
    body: body(1, 0.28, 0.6, { neck: 0.36, head: 0.15, snout: 0.18, tail: 0.1, ear: 0.1, horn: 0.5, eye: 0.018 }), form: {}, hide: [0.09, 0.18, 0.56], mark: [0.07, 0.3, 0.24], glow: null, swing: 0.05, patterns: ["saddle", "plain", "marbled"],
    note: "The horns keep growing. Old rams carry their history in a full curl.",
  },
  {
    id: "hollow-bat", name: "Hollow bat", biome: "caves", plan: "flyer", habitat: "caveAir", active: "any", rain: 0, temper: "shy", group: [5, 10], hp: 8, bite: 0, walk: 0.4, run: 8, sight: 9, common: 1.2, voice: "squeak",
    body: body(0.24, 0.075, 0.04, { neck: 0.03, head: 0.06, snout: 0.045, tail: 0.04, ear: 0.13, wing: 0.56, eye: 0.008 }), form: { bat: true }, hide: [0.93, 0.12, 0.2], mark: [0.02, 0.4, 0.38], glow: null, swing: 0.12, patterns: ["plain", "bands", "marbled"],
    note: "Leaves by both mouths at dusk. Follow the stream of them to find a way in.",
  },
  {
    id: "blind-newt", name: "Blind newt", biome: "caves", plan: "beast", habitat: "cave", active: "any", rain: 0, temper: "shy", group: [2, 4], hp: 18, bite: 0, walk: 0.6, run: 3.2, sight: 6, common: 1, voice: "croak",
    body: body(0.62, 0.11, 0.1, { neck: 0.05, head: 0.12, snout: 0.09, tail: 0.6, ear: 0.13, eye: 0.004, spike: 0.05 }), form: { low: true }, hide: [0.97, 0.32, 0.74], mark: [0.95, 0.6, 0.5], glow: [0.93, 0.8, 0.62], swing: 0.12, patterns: ["spots", "plain", "stripes"],
    note: "Pale, eyeless and completely unbothered by your lamp. The gills glow when it breathes.",
  },
  {
    id: "shard-crawler", name: "Shard crawler", biome: "caves", plan: "crawler", habitat: "cave", active: "any", rain: 0, temper: "defensive", group: [1, 3], hp: 70, bite: 10, walk: 0.5, run: 2.6, sight: 7, common: 1, voice: "click",
    body: body(0.66, 0.22, 0.32, { spike: 0.26, eye: 0.024 }), form: { legs: 4, crystals: true, shell: true }, hide: [0.62, 0.14, 0.2], mark: [0.7, 0.36, 0.56], glow: [0.72, 0.85, 0.66], swing: 0.35, patterns: ["marbled", "plain", "bands"],
    note: "Eats crystal and wears what it cannot digest. Easily mistaken for the scenery.",
  },
  {
    id: "pale-weaver", name: "Pale weaver", biome: "caves", plan: "crawler", habitat: "cave", active: "any", rain: 0, temper: "hunter", group: [1, 2], hp: 55, bite: 12, walk: 0.9, run: 5.4, sight: 13, common: 0.6, voice: "hiss",
    body: body(0.78, 0.2, 0.68, { eye: 0.028, spike: 0.03 }), form: { legs: 4 }, hide: [0.1, 0.12, 0.62], mark: [0.99, 0.5, 0.34], glow: null, swing: 0.1, patterns: ["spots", "stripes", "bands"],
    note: "Feels your footsteps through the floor long before it sees you.",
  },
  {
    id: "drift-lantern", name: "Drift lantern", biome: "caves", plan: "jelly", habitat: "caveAir", active: "any", rain: 0, temper: "calm", group: [2, 6], hp: 14, bite: 0, walk: 0.3, run: 0.7, sight: 4, common: 1, voice: "hum",
    body: body(0.44, 0.24, 0, { tail: 0.7 }), form: {}, hide: [0.76, 0.4, 0.58], mark: [0.7, 0.7, 0.7], glow: [0.74, 0.95, 0.68], swing: 0.4, patterns: ["bands", "plain", "spots"],
    note: "Floats on warm air from the deep galleries. Miners once steered by them.",
  },

  // ---- Volcano ---------------------------------------------------------------
  {
    id: "ember-skink", name: "Ember skink", biome: "volcano", plan: "beast", habitat: "ground", active: "day", rain: -0.6, temper: "shy", group: [2, 5], hp: 20, bite: 0, walk: 1, run: 6.4, sight: 13, common: 1.3, voice: "hiss",
    body: body(0.62, 0.1, 0.12, { neck: 0.08, head: 0.1, snout: 0.12, tail: 0.78, eye: 0.014, spike: 0.07 }), form: { low: true }, hide: [0.03, 0.16, 0.13], mark: [0.045, 0.95, 0.5], glow: [0.045, 1, 0.52], swing: 0.06, patterns: ["stripes", "bands", "spots"],
    note: "Basks beside open vents until its markings light up, then hunts on the stored heat.",
  },
  {
    id: "ash-vulture", name: "Ash vulture", biome: "volcano", plan: "flyer", habitat: "air", active: "day", rain: -0.3, temper: "calm", group: [2, 5], hp: 34, bite: 0, walk: 0.7, run: 10, sight: 28, common: 1, voice: "screech",
    body: body(0.72, 0.19, 0.24, { neck: 0.26, head: 0.09, snout: 0.13, tail: 0.32, wing: 1.35, eye: 0.013 }), form: { beak: 0.13, fan: true }, hide: [0.05, 0.1, 0.16], mark: [0.02, 0.6, 0.4], glow: null, swing: 0.06, patterns: ["bands", "saddle", "plain"],
    note: "Circles the crater on rising heat and hardly ever flaps.",
  },
  {
    id: "magma-beetle", name: "Magma beetle", biome: "volcano", plan: "crawler", habitat: "ground", active: "any", rain: -0.4, temper: "defensive", group: [1, 4], hp: 85, bite: 12, walk: 0.6, run: 3.4, sight: 9, common: 1, voice: "click",
    body: body(0.82, 0.28, 0.34, { horn: 0.36, eye: 0.026 }), form: { legs: 3, shell: true }, hide: [0.02, 0.18, 0.1], mark: [0.04, 0.9, 0.46], glow: [0.04, 1, 0.5], swing: 0.06, patterns: ["marbled", "bands", "stripes"],
    note: "Molten seams show between its plates. It rolls hot stones home to its burrow.",
  },
  {
    id: "basalt-ox", name: "Basalt ox", biome: "volcano", plan: "beast", habitat: "ground", active: "any", rain: 0, temper: "defensive", group: [2, 4], hp: 190, bite: 22, walk: 0.8, run: 6.2, sight: 17, common: 0.7, voice: "grunt",
    body: body(1.6, 0.46, 0.74, { neck: 0.32, head: 0.26, snout: 0.26, tail: 0.5, ear: 0.13, horn: 0.6, eye: 0.02, spike: 0.12 }), form: {}, hide: [0.05, 0.08, 0.15], mark: [0.06, 0.2, 0.34], glow: [0.05, 1, 0.5], swing: 0.04, patterns: ["marbled", "plain", "saddle"],
    note: "Hide like cooled lava. A herd on the move sounds like the mountain waking up.",
  },
  {
    id: "cinder-wyrm", name: "Cinder wyrm", biome: "volcano", plan: "serpent", habitat: "ground", active: "night", rain: -0.8, temper: "hunter", group: [1, 1], hp: 95, bite: 18, walk: 1, run: 5.8, sight: 17, common: 0.55, voice: "hiss",
    body: body(4.2, 0.15, 0, { head: 0.2, snout: 0.2, eye: 0.024, spike: 0.13, horn: 0.2 }), form: { hood: true }, hide: [0.01, 0.24, 0.11], mark: [0.05, 0.95, 0.5], glow: [0.04, 1, 0.52], swing: 0.05, patterns: ["bands", "stripes", "saddle"],
    note: "Swims through loose ash. At night the glow gives it away, and it knows it.",
  },
  {
    id: "soot-hopper", name: "Soot hopper", biome: "volcano", plan: "hopper", habitat: "ground", active: "any", rain: -0.2, temper: "shy", group: [3, 6], hp: 14, bite: 0, walk: 1.7, run: 7.8, sight: 17, common: 1.2, voice: "squeak",
    body: body(0.34, 0.13, 0.32, { neck: 0.06, head: 0.1, snout: 0.09, tail: 0.5, ear: 0.24, eye: 0.02 }), form: {}, hide: [0.06, 0.12, 0.24], mark: [0.07, 0.34, 0.6], glow: null, swing: 0.06, patterns: ["saddle", "plain", "bands"],
    note: "Thumps the ground before a tremor. Worth listening to.",
  },
];

export const SPECIES_BY_ID: ReadonlyMap<string, Species> = new Map(SPECIES.map((s) => [s.id, s]));
export const speciesOf = (biome: BiomeId): readonly Species[] => SPECIES.filter((s) => s.biome === biome);

export interface Genome {
  species: Species;
  variant: number;
  /** `species-variant`, used by the field guide and as a mesh key. */
  key: string;
  name: string;
  rare: boolean;
  scale: number;
  body: Body;
  hide: number;
  belly: number;
  mark: number;
  horn: number;
  glow: number;
  /** 0 for species that do not light up. */
  shine: number;
  pattern: Pattern;
  patternScale: number;
  patternStrength: number;
  /** -1 sweeps horns back, 1 sweeps them forward. */
  hornCurl: number;
  hornPairs: number;
  spikes: number;
  fur: number;
  hp: number;
  speed: number;
  /** Above 1 is braver than the species average. */
  nerve: number;
  /** Playback rate of its call. */
  pitch: number;
}

export function hslToHex(h: number, s: number, l: number): number {
  const hue = ((h % 1) + 1) % 1;
  const a = clamp01(s) * Math.min(clamp01(l), 1 - clamp01(l));
  const f = (n: number) => {
    const k = (n + hue * 12) % 12;
    return Math.round(clamp01(clamp01(l) - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

const PATTERN_WORD: Record<Pattern, readonly string[]> = {
  plain: ["Dusky", "Plain", "Smoke"], stripes: ["Striped", "Barred", "Tiger"], spots: ["Spotted", "Freckled", "Star"],
  bands: ["Banded", "Ringed", "Belted"], saddle: ["Saddled", "Mantled", "Hooded"], marbled: ["Marbled", "Mottled", "Clouded"],
};
const HUES: readonly (readonly [number, string])[] = [[0.03, "red"], [0.1, "amber"], [0.17, "gold"], [0.28, "moss"], [0.42, "green"], [0.55, "teal"], [0.68, "blue"], [0.8, "violet"], [0.94, "rose"], [1.01, "red"]];

function tone(h: number, s: number, l: number): string {
  if (l > 0.72) return "pale";
  if (s < 0.14) return l < 0.2 ? "black" : l < 0.45 ? "grey" : "silver";
  if (l < 0.13) return "dark";
  const hue = ((h % 1) + 1) % 1;
  if (hue > 0.03 && hue < 0.12 && l < 0.42) return l < 0.2 ? "umber" : l < 0.32 ? "russet" : "tawny";
  return HUES.find(([top]) => hue < top)![1];
}

const SPARE_WORDS: readonly string[] = ["Lesser", "Greater", "Northern", "Southern", "Old", "Far"];

/**
 * Breeds one variant. The same island, species, index and strength always give the same animal.
 * `strength` of 0 returns the plain species and larger values stray further from it.
 * No two variants of a species share a name on one island.
 */
export function breed(worldSeed: number, species: Species, variant: number, strength = 1): Genome {
  const taken = new Set<string>();
  for (let v = 0; ; v++) {
    const g = cast(worldSeed, species, v, strength);
    if (strength > 0 && taken.has(g.name)) {
      const rest = g.name.slice(g.name.indexOf(" "));
      g.name = [...PATTERN_WORD[g.pattern], ...SPARE_WORDS].map((w) => w + rest).find((n) => !taken.has(n)) ?? g.name;
    }
    if (v >= variant) return g;
    taken.add(g.name);
  }
}

function cast(worldSeed: number, species: Species, variant: number, strength: number): Genome {
  const r = new SeededRng((worldSeed ^ hashString(species.id) ^ Math.imul(variant + 1, 0x9e3779b1)) >>> 0);
  const k = strength;
  const rare = k > 0 && r.next() < 0.12;
  /** Symmetric multiplier, so 0.3 gives values from about 0.77 to 1.3. */
  const vary = (amount: number) => Math.exp((r.next() + r.next() - 1) * amount * k * (rare ? 1.5 : 1));
  const b = species.body;
  const scale = vary(0.34) * (rare && r.chance(0.35) ? 1.35 : 1);
  const next: Body = {
    len: b.len * vary(0.26), girth: b.girth * vary(0.3), leg: b.leg * vary(0.32), neck: b.neck * vary(0.42), head: b.head * vary(0.24), snout: b.snout * vary(0.4),
    tail: b.tail * vary(0.6), ear: b.ear * vary(0.7), horn: b.horn * vary(0.7), spike: b.spike * vary(0.9), wing: b.wing * vary(0.26), eye: b.eye * vary(0.3),
  };
  const morph = rare ? r.pick(["pale", "black", "vivid"] as const) : "usual";
  const turn = (r.next() - 0.5) * species.swing * k * (rare ? 1.5 : 1);
  let [h, s, l] = species.hide;
  h += turn;
  s *= vary(0.6);
  l *= vary(0.5);
  let [mh, ms, ml] = species.mark;
  mh += turn * 0.6 + (r.next() - 0.5) * species.swing * 0.7 * k;
  ml *= vary(0.4);
  if (morph === "pale") [s, l, ms, ml] = [s * 0.25, 0.84, ms * 0.6, 0.7];
  if (morph === "black") [s, l, ml] = [s * 0.5, 0.06, ml * 0.8];
  if (morph === "vivid") [s, ms] = [Math.min(1, s * 1.8 + 0.2), Math.min(1, ms * 1.5 + 0.2)];
  s = clamp01(s);
  l = Math.min(0.88, Math.max(0.05, l));
  ms = clamp01(ms);
  ml = Math.min(0.85, Math.max(0.08, ml));
  // The first variant always wears the pattern the species is known for.
  const pattern = variant === 0 || k === 0 ? species.patterns[0]! : r.pick(species.patterns);
  const glowHue = species.glow ? species.glow[0] + turn * 0.7 : 0;
  const words = [r.pick(PATTERN_WORD[pattern])];
  if (scale > 1.24) words[0] = "Giant";
  else if (scale < 0.8) words[0] = "Dwarf";
  else if (b.horn > 0 && next.horn > b.horn * 1.4) words[0] = "Longhorn";
  else if (b.spike > 0.06 && next.spike > b.spike * 1.55) words[0] = "Crested";
  else if ((species.plan === "beast" || species.plan === "hopper" || species.plan === "flyer") && next.tail > b.tail * 1.5) words[0] = "Longtail";
  const colour = morph === "pale" ? "ghost" : morph === "black" ? "midnight" : morph === "vivid" ? "royal" : l < 0.2 && ms > 0.4 && ml > 0.25 && pattern !== "plain" ? tone(mh, ms, ml) : tone(h, s, l);
  const base = species.name.toLowerCase();
  const said = base.includes(colour) ? "" : `${colour} `;
  return {
    species,
    variant,
    key: `${species.id}-${variant}`,
    name: k === 0 ? species.name : `${words[0]} ${said}${base}`,
    rare,
    scale,
    body: next,
    hide: hslToHex(h, s, l),
    belly: hslToHex(h + 0.02, s * 0.6, Math.min(0.9, l * 1.35 + 0.16)),
    mark: hslToHex(mh, ms, ml),
    horn: hslToHex(0.1, 0.2 * vary(0.5), 0.42 * vary(0.6)),
    glow: species.glow ? hslToHex(glowHue, species.glow[1], species.glow[2]) : 0,
    shine: species.glow ? vary(0.6) * (morph === "vivid" ? 1.5 : 1) : 0,
    pattern,
    patternScale: vary(0.7),
    patternStrength: 0.55 + r.next() * 0.45,
    hornCurl: r.range(-1, 1) * Math.min(1, k),
    hornPairs: b.horn > 0 && k > 0 && r.chance(0.16 * k) ? 2 : 1,
    spikes: Math.round(7 + (r.next() - 0.5) * 6 * k),
    fur: r.next(),
    hp: Math.round(species.hp * scale ** 1.6),
    speed: vary(0.2) / Math.sqrt(scale),
    nerve: vary(0.5),
    pitch: Math.min(1.9, Math.max(0.55, vary(0.12) / scale ** 0.7)),
  };
}

export const ACTIVE_WORDS: Record<Active, string> = { day: "Day", night: "Night", any: "Day and night" };
export const TEMPER_WORDS: Record<Temper, string> = { shy: "Runs from you", calm: "Ignores you unless you crowd it", defensive: "Fights back", hunter: "Hunts you" };
export const HABITAT_WORDS: Record<Habitat, string> = { ground: "Open ground", shore: "Beaches", water: "Shallow water", air: "In the air", cave: "Inside the caves", caveAir: "Cave air" };

/** Share of a species that is out right now, 0..1. `night` runs 0 to 1 and `rain` 0 to 1. */
export function activity(s: Species, night: number, rain: number, bodyClock: boolean): number {
  const indoors = s.habitat === "cave" || s.habitat === "caveAir";
  const hour = !bodyClock || s.active === "any" || indoors ? 1 : s.active === "night" ? night : 1 - night;
  const wet = indoors || s.habitat === "water" ? 1 : 1 + s.rain * Math.min(1, rain);
  return clamp01(hour) * Math.max(0, wet);
}
