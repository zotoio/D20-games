import { SeededRng, clamp01, hashString } from "@demos/core";
import type { Body, Pattern, Species } from "../content/species/index.ts";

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

/** Share of a species that is out right now, 0..1. `night` runs 0 to 1 and `rain` 0 to 1. */
export function activity(s: Species, night: number, rain: number, bodyClock: boolean): number {
  const indoors = s.habitat === "cave" || s.habitat === "caveAir";
  const hour = !bodyClock || s.active === "any" || indoors ? 1 : s.active === "night" ? night : 1 - night;
  const wet = indoors || s.habitat === "water" ? 1 : 1 + s.rain * Math.min(1, rain);
  return clamp01(hour) * Math.max(0, wet);
}
