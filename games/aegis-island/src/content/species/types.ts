import type { BiomeId } from "../biomes.ts";
import type { Span } from "../units.ts";

/** Skeleton families. Each one has its own mesh builder, gait and way of moving. */
export type Plan = "beast" | "hopper" | "strider" | "crawler" | "flyer" | "fish" | "serpent" | "jelly";
export type Habitat = "ground" | "shore" | "water" | "air" | "cave" | "caveAir";
export type Active = "day" | "night" | "any";
/** shy runs from everything, calm only from close danger, defensive fights when hurt or crowded, hunter attacks. */
export type Temper = "shy" | "calm" | "defensive" | "hunter";
export type Pattern = "plain" | "stripes" | "spots" | "bands" | "saddle" | "marbled";
export type Voice = "chirp" | "squeak" | "growl" | "grunt" | "hiss" | "click" | "croak" | "bleat" | "screech" | "hum" | "buzz";
/** Hue in turns, saturation and lightness. */
export type Hsl = readonly [h: number, s: number, l: number];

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
  /** Feathery gills in place of ears. */
  gills?: boolean;
  /** Thick tail, dark at the tip. */
  brush?: boolean;
  tuft?: boolean;
  /** Glides instead of flapping, and how high it likes to fly. */
  soars?: boolean;
  cruise?: number;
}

export interface SpeciesDef {
  id: string;
  name: string;
  plan: Plan;
  habitat: Habitat;
  active: Active;
  /** Fondness for rain, from -1 (hides) to 1 (comes out for it). */
  rain: number;
  temper: Temper;
  group: Span;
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

/** Fills in the proportions a species does not mention. */
export const body = (len: number, girth: number, leg: number, o: Partial<Body> = {}): Body => ({ len, girth, leg, neck: 0.3, head: 0.16, snout: 0.16, tail: 0.3, ear: 0, horn: 0, spike: 0, wing: 0, eye: 0.03, ...o });

export const ACTIVE_WORDS: Record<Active, string> = { day: "Day", night: "Night", any: "Day and night" };
export const TEMPER_WORDS: Record<Temper, string> = { shy: "Runs from you", calm: "Ignores you unless you crowd it", defensive: "Fights back", hunter: "Hunts you" };
export const HABITAT_WORDS: Record<Habitat, string> = { ground: "Open ground", shore: "Beaches", water: "Shallow water", air: "In the air", cave: "Inside the caves", caveAir: "Cave air" };

export type Species = SpeciesDef & { biome: BiomeId };
