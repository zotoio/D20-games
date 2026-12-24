import { clamp01, damp, hash2, lerp, smoothstep } from "@demos/core";
import { BIOMES, type BiomeId } from "../content/biomes.ts";
import { FIRST_WEATHER, WEATHERS, WEATHER_FIELDS, WEATHER_KINDS, type Weather, type WeatherKind } from "../content/weather.ts";

/** Seconds one spell lasts at normal pace, and how much of it is spent changing from the last one. */
export const SPELL = 240;
const BLEND = 0.3;

const chance = (k: WeatherKind, roughness: number) => WEATHERS[k].chance.fair + WEATHERS[k].chance.foul * roughness;

export function kindAt(seed: number, spell: number, roughness: number): WeatherKind {
  if (spell <= 0) return FIRST_WEATHER;
  let total = 0;
  for (const k of WEATHER_KINDS) total += chance(k, roughness);
  let r = hash2(spell % 65521, Math.floor(spell / 65521) + 77, seed) * total;
  for (const k of WEATHER_KINDS) {
    r -= chance(k, roughness);
    if (r < 0) return k;
  }
  return WEATHER_KINDS[0]!;
}

/** Island-wide weather at a moment, before any biome changes it. Same seed and clock, same sky. */
export function weatherAt(seed: number, clock: number, roughness: number): Weather {
  const spell = Math.floor(clock / SPELL);
  const f = smoothstep(0, BLEND, clock / SPELL - spell);
  const a = WEATHERS[kindAt(seed, spell - 1, roughness)].sky;
  const b = WEATHERS[kindAt(seed, spell, roughness)].sky;
  const out = {} as Weather;
  for (const k of WEATHER_FIELDS) out[k] = lerp(a[k], b[k], f);
  return out;
}

/** What that weather turns into over one biome. */
export const inBiome = (w: Weather, biome: BiomeId): Weather => ({ ...w, ...BIOMES[biome].climate(w) });

/** Names what a sky looks like, for the HUD. */
export function describe(w: Weather): WeatherKind {
  if (w.bolt > 0.35) return "storm";
  if (w.ash > 0.3 && w.ash > w.rain) return "ash";
  if (w.rain > 0.12) return "rain";
  if (w.fog > 0.45) return "fog";
  return w.cloud > 0.72 ? "overcast" : w.cloud > 0.3 ? "cloudy" : "clear";
}

/** Decides whether lightning hits during one second, and where it lands relative to the viewer. */
export function strikeAt(seed: number, second: number, rate: number): { angle: number; distance: number } | null {
  const s = Math.floor(second);
  const [lo, hi] = [s % 65521, Math.floor(s / 65521)];
  if (hash2(lo, hi + 5, seed) >= rate * 0.16) return null;
  return { angle: hash2(lo, hi + 11, seed) * Math.PI * 2, distance: 140 + hash2(lo, hi + 23, seed) ** 1.6 * 1100 };
}

export interface ClimateRules {
  mode: "dynamic" | WeatherKind;
  pace: number;
  roughness: number;
  rainfall: number;
  wind: number;
  haze: number;
  cloud: number;
  lightning: number;
  puddles: number;
}

export const DEFAULT_CLIMATE: ClimateRules = { mode: "dynamic", pace: 1, roughness: 1, rainfall: 1, wind: 1, haze: 1, cloud: 1, lightning: 1, puddles: 1 };

/** Runs the weather for one island and keeps the slower things it leaves behind, such as wet ground. */
export class Climate {
  clock = 0;
  /** 0 dry, 1 soaked. */
  wet = 0;
  now: Weather = { ...WEATHERS[FIRST_WEATHER].sky };
  rules: ClimateRules = DEFAULT_CLIMATE;
  private readonly seed: number;
  private started = false;
  private lastSecond = -1;

  constructor(seed: number) {
    this.seed = seed;
  }

  get kind(): WeatherKind {
    return describe(this.now);
  }

  /** `wall` replaces the island clock with shared time in seconds when playing online. */
  update(dt: number, biome: BiomeId, wall: number | null = null): void {
    const r = this.rules;
    this.clock = wall ?? this.clock + dt * r.pace;
    const base = inBiome(r.mode === "dynamic" ? weatherAt(this.seed, this.clock, r.roughness) : WEATHERS[r.mode].sky, biome);
    base.cloud = clamp01(base.cloud * r.cloud);
    base.fog *= r.haze;
    base.bolt *= r.lightning;
    base.wind *= r.wind;
    const rain = base.rain;
    base.rain = rain * r.rainfall;
    base.ash *= r.rainfall;
    const snap = !this.started;
    for (const k of WEATHER_FIELDS) this.now[k] = snap ? base[k] : damp(this.now[k], base[k], 0.45, dt);
    const soaked = clamp01(rain * 1.5) * (r.rainfall > 0 ? r.puddles : 0);
    if (snap) this.wet = soaked;
    else this.wet += (soaked - this.wet) * (1 - Math.exp(-dt / (soaked > this.wet ? 18 : 80)));
    if (this.wet < 0.004) this.wet = 0;
    this.started = true;
  }

  /** Jumps straight to the current rules instead of easing, after a setting changes or a save loads. */
  settle(): void {
    this.started = false;
  }

  /** At most one strike per second, taken from the clock so it repeats for the same island. */
  strike(): { angle: number; distance: number } | null {
    const s = Math.floor(this.rules.mode === "dynamic" ? this.clock / this.rules.pace : this.clock);
    if (s === this.lastSecond) return null;
    this.lastSecond = s;
    return this.now.bolt > 0.25 ? strikeAt(this.seed, s, this.now.bolt) : null;
  }

  /** The next change of weather and the seconds until it starts. */
  forecast(): { kind: WeatherKind; seconds: number } | null {
    if (this.rules.mode !== "dynamic") return null;
    const spell = Math.floor(this.clock / SPELL);
    const here = kindAt(this.seed, spell, this.rules.roughness);
    for (let i = 1; i <= 12; i++) {
      const kind = kindAt(this.seed, spell + i, this.rules.roughness);
      if (kind !== here) return { kind, seconds: ((spell + i) * SPELL - this.clock) / this.rules.pace };
    }
    return null;
  }
}

/** How far a machine or animal can see in this weather, as a share of its normal range. */
export const visibility = (w: Weather): number => clamp01(1 - Math.min(1, w.fog) * 0.55 - Math.min(1, w.rain) * 0.18 - Math.min(1, w.ash) * 0.15);
/** How far a noise carries, as a share of normal. */
export const carry = (w: Weather): number => clamp01(1 - Math.min(1, w.rain) * 0.45 - clamp01((w.wind - 1) / 3) * 0.2);
/** Tyre grip on open ground. */
export const traction = (wet: number): number => 1 - clamp01(wet) * 0.32;

/** Lit share of the moon for a phase from 0 (new) through 0.5 (full) and back to 1. */
export const moonLit = (phase: number): number => 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
