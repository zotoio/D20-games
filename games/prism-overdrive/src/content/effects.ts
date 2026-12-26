import { idsOf, table, type Table } from "@demos/core";

/**
 * The Effects Lab. Each row is one slider, with the most each comfort preset will let through.
 * The default, the validation, the drawer and the clamp all come from here.
 */
export interface EffectDef {
  name: string;
  group: "Lens" | "World" | "Motion";
  min: number;
  max: number;
  step: number;
  /** Starting value under each preset. */
  start: Readonly<Record<ComfortId, number>>;
  /** Ceiling under each preset. */
  cap: Readonly<Record<ComfortId, number>>;
}

export const COMFORT_IDS = ["full", "balanced", "low"] as const;
export type ComfortId = (typeof COMFORT_IDS)[number];
export const COMFORT: Readonly<Record<ComfortId, { name: string; line: string; /** Share of the light that comes in beats and bursts that gets through. */ flash: number; shake: number }>> = {
  full: { name: "Full Kaleidoscope", line: "Everything on", flash: 1, shake: 1 },
  balanced: { name: "Balanced", line: "Strong colour, steady centre", flash: 0.6, shake: 0.55 },
  low: { name: "Low Flash", line: "No pulsing light, no shake, slow colour", flash: 0, shake: 0 },
};

const row = (name: string, group: EffectDef["group"], max: number, start: [number, number, number], cap: [number, number, number], step = 0.05, min = 0): EffectDef => ({
  name, group, min, max, step,
  start: { full: start[0], balanced: start[1], low: start[2] },
  cap: { full: cap[0], balanced: cap[1], low: cap[2] },
});

const ROWS = {
  bloom: row("Bloom", "Lens", 2, [1.1, 0.8, 0.45], [2, 1.4, 0.6]),
  aberration: row("Chromatic aberration", "Lens", 2, [1.2, 0.7, 0.15], [2, 1.2, 0.25]),
  kaleidoscope: row("Kaleidoscope", "Lens", 1, [0.85, 0.5, 0.1], [1, 0.7, 0.15]),
  hueSpeed: row("Hue shift speed", "Lens", 2, [1, 0.6, 0.15], [2, 1.2, 0.2]),
  vignette: row("Warp vignette", "Lens", 1, [0.6, 0.5, 0.35], [1, 1, 0.5]),
  exposure: row("Exposure", "Lens", 1.6, [1, 1, 0.95], [1.4, 1.4, 1.1], 0.05, 0.6),
  audio: row("Audio reactivity", "World", 2, [1.3, 0.9, 0.3], [2, 1.4, 0.35]),
  waves: row("Water waves", "World", 2, [1.1, 1, 0.7], [2, 2, 1]),
  foliage: row("Foliage", "World", 1, [1, 0.8, 0.8], [1, 1, 1]),
  aurora: row("Aurora", "World", 2, [1.2, 0.9, 0.5], [2, 1.5, 0.7]),
  reflections: row("Reflections", "World", 2, [1.1, 1, 0.9], [2, 2, 1.5]),
  particles: row("Particles", "Motion", 1, [1, 0.75, 0.35], [1, 1, 0.5]),
  trails: row("Drift trails", "Motion", 1.5, [1.2, 1, 0.7], [1.5, 1.5, 0.8]),
  speedLines: row("Speed lines", "Motion", 1, [0.9, 0.5, 0.1], [1, 0.8, 0.15]),
  fov: row("Field of view", "Motion", 100, [78, 72, 68], [100, 95, 80], 1, 55),
  fovKick: row("Speed zoom", "Motion", 1, [1, 0.7, 0.15], [1, 1, 0.25]),
} satisfies Record<string, EffectDef>;

export type EffectId = keyof typeof ROWS;
export const EFFECTS: Table<EffectId, EffectDef> = table<EffectId, EffectDef>(ROWS);
export const EFFECT_IDS = idsOf(EFFECTS);
export type EffectLevels = Record<EffectId, number>;

export const startLevels = (comfort: ComfortId): EffectLevels => Object.fromEntries(EFFECT_IDS.map((id) => [id, EFFECTS[id].start[comfort]])) as EffectLevels;

/** What the picture may use: the player's levels, held under the preset's ceiling. Rubbish becomes the starting value. */
export function clampLevels(levels: Readonly<Partial<EffectLevels>>, comfort: ComfortId): EffectLevels {
  return Object.fromEntries(
    EFFECT_IDS.map((id) => {
      const d = EFFECTS[id];
      const v = levels[id];
      return [id, typeof v === "number" && Number.isFinite(v) ? Math.min(d.cap[comfort], d.max, Math.max(d.min, v)) : d.start[comfort]];
    }),
  ) as EffectLevels;
}
