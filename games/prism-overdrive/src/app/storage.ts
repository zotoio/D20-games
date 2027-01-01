import { type Campaign, MOST as MOST_PURSE } from "@demos/campaign";
import { z } from "zod";
import { CIRCUIT_IDS, type CircuitId } from "../content/circuits.ts";
import { CRAFT_IDS } from "../content/crafts.ts";
import { clampLevels, COMFORT_IDS, EFFECT_IDS, EFFECTS } from "../content/effects.ts";
import { firstSettings, SEED_LENGTH, type Settings } from "../content/settings.ts";
import { SHOP, UPGRADE_IDS, type UpgradeId } from "../content/shop.ts";
import { STAGES } from "../content/tour.ts";
import { type Lap, LapSchema } from "../game/ghost.ts";

const SETTINGS = "prism-overdrive/settings";
const LAPS = "prism-overdrive/laps";
const TOUR = "prism-overdrive/tour";
/** Laps kept, newest first. A lap is about 10 kB. */
const MOST = 12;

export type Tour = Campaign<UpgradeId>;

const oneOf = (ids: readonly string[]) => z.enum(ids as [string, ...string[]]);
const SettingsSchema = z.strictObject({
  comfort: oneOf(COMFORT_IDS),
  levels: z.strictObject(Object.fromEntries(EFFECT_IDS.map((id) => [id, z.number().min(EFFECTS[id].min).max(EFFECTS[id].max)]))),
  volume: z.number().min(0).max(1),
  muted: z.boolean(),
  circuit: oneOf(CIRCUIT_IDS),
  craft: oneOf(CRAFT_IDS),
  seeds: z.strictObject(Object.fromEntries(CIRCUIT_IDS.map((id) => [id, z.string().max(SEED_LENGTH)]))),
  bloodWasm: z.boolean().default(false),
});
const LapsSchema = z.array(LapSchema).max(MOST);
const TourSchema = z.strictObject({
  version: z.literal(1),
  seed: z.number().int().min(0).max(4294967295),
  phase: z.number().int().min(0).max(9999),
  stage: z.number().int().min(0).max(STAGES.length - 1),
  points: z.number().int().min(0).max(MOST_PURSE),
  bonus: z.number().int().min(0).max(MOST_PURSE),
  levels: z.strictObject(Object.fromEntries(UPGRADE_IDS.map((id) => [id, z.number().int().min(0).max(SHOP[id].prices.length)]))),
  shop: z.boolean(),
});

function read(name: string): string {
  try {
    return localStorage.getItem(name) ?? "";
  } catch {
    return "";
  }
}
function write(name: string, value: unknown): boolean {
  try {
    localStorage.setItem(name, JSON.stringify(value));
    return true;
  } catch {
    // Storage is full or switched off. The game plays on and simply forgets.
    return false;
  }
}
function remove(name: string): void {
  try {
    localStorage.removeItem(name);
  } catch {
    // Ignore when storage is switched off.
  }
}
function parse<T>(schema: z.ZodType<T>, text: string): T | null {
  try {
    const r = schema.safeParse(JSON.parse(text));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Null unless every part of it is what the game itself would have written. */
export function parseSettings(text: string): Settings | null {
  const s = parse(SettingsSchema, text) as Settings | null;
  return s && { ...s, levels: clampLevels(s.levels, s.comfort) };
}
export const parseLaps = (text: string): Lap[] => parse(LapsSchema, text) ?? [];
export const parseTour = (text: string): Tour | null => parse(TourSchema, text) as Tour | null;

/** Someone who has asked their system for less motion starts on the calmest preset. */
export const readSettings = (): Settings => parseSettings(read(SETTINGS)) ?? firstSettings(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "low" : "balanced");
export const writeSettings = (s: Settings): boolean => write(SETTINGS, s);
export const readTour = (): Tour | null => parseTour(read(TOUR));
export const writeTour = (t: Tour): boolean => TourSchema.safeParse(t).success && write(TOUR, t);
export const clearTour = (): void => remove(TOUR);

const isFor = (l: Lap, circuit: CircuitId, seed: number) => l.circuit === circuit && l.seed === seed;
export const bestLap = (circuit: CircuitId, seed: number): Lap | null => parseLaps(read(LAPS)).find((l) => isFor(l, circuit, seed)) ?? null;

/** Keeps a lap if it is the best one for its road. Returns whether it was. */
export function keepLap(lap: Lap): boolean {
  if (!LapSchema.safeParse(lap).success) return false;
  const laps = parseLaps(read(LAPS));
  const circuit = lap.circuit as CircuitId;
  const old = laps.find((l) => isFor(l, circuit, lap.seed));
  if (old && old.time <= lap.time) return false;
  write(LAPS, [lap, ...laps.filter((l) => l !== old)].slice(0, MOST));
  return true;
}
