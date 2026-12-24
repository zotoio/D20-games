export type TabId = "difficulty" | "world" | "wildlife" | "graphics" | "controls" | "keys" | "audio" | "hud" | "access";

export const TABS: readonly (readonly [TabId, string, string])[] = [
  ["difficulty", "Difficulty", "How hard the machines push, and how much you can take."],
  ["world", "Time and weather", "The clock, the sky and everything that falls out of it."],
  ["wildlife", "Wildlife", "How many creatures there are and how they treat you."],
  ["graphics", "Graphics", "Trade detail for speed, or tune the picture."],
  ["controls", "Mouse and camera", "Aiming, field of view and vehicle camera."],
  ["keys", "Keys", "Two keys per action. Click one, then press the new key."],
  ["audio", "Sound", "Separate levels for everything you can hear."],
  ["hud", "HUD", "Show only what you want on screen."],
  ["access", "Accessibility", "Motion, flashes, colour, text and aim help."],
];

/** Shared rooms run these tabs at their defaults, so nobody plays an easier island than anyone else. */
export const ROOM_TABS: ReadonlySet<TabId> = new Set(["difficulty", "world"]);

export type Show = (v: number) => string;
export interface RangeDef { kind: "range"; label: string; note?: string; def: number; min: number; max: number; step: number; show: Show }
export interface ToggleDef { kind: "toggle"; label: string; note?: string; def: boolean }
export interface ChoiceDef<T extends string> { kind: "choice"; label: string; note?: string; def: T; options: readonly (readonly [T, string])[] }
export type AnyDef = RangeDef | ToggleDef | ChoiceDef<string>;
export interface Place { tab: TabId; section: string }

export const pct: Show = (v) => `${Math.round(v * 100)}%`;
export const times: Show = (v) => `x${v.toFixed(2).replace(/0$/, "")}`;
export const whole: Show = (v) => String(Math.round(v));
export const secs: Show = (v) => `${Math.round(v * 10) / 10} s`;
export const mins: Show = (v) => `${v} min`;
export const metres: Show = (v) => `${Math.round(v)} m`;
export const orOff = (f: Show): Show => (v) => (v === 0 ? "Off" : f(v));
export const clock: Show = (h) => {
  const m = Math.round(h * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export const range = (label: string, def: number, min: number, max: number, step: number, show: Show, note?: string): RangeDef => ({ kind: "range", label, def, min, max, step, show, note });
export const toggle = (label: string, def: boolean, note?: string): ToggleDef => ({ kind: "toggle", label, def, note });
export const choice = <const T extends string>(label: string, def: NoInfer<T>, options: readonly (readonly [T, string])[], note?: string): ChoiceDef<T> => ({ kind: "choice", label, def, options, note });

/** Files a group of settings under one section of a tab. */
export function put<T extends Record<string, AnyDef>>(tab: TabId, section: string, defs: T): { [K in keyof T]: T[K] & Place } {
  return Object.fromEntries(Object.entries(defs).map(([k, d]) => [k, { ...d, tab, section }])) as unknown as { [K in keyof T]: T[K] & Place };
}
