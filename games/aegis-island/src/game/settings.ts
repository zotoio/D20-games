import { z } from "zod";
import { ACTIONS, DEFAULT_KEYS, isBindable, type Action, type KeyMap } from "../content/keys.ts";
import { DEFS, ROOM_TABS, SETTING_IDS, defOf, type SettingId, type Settings, type TabId } from "../content/settings/index.ts";
import { PRESETS, type Preset } from "../content/settings/presets.ts";

export const SETTINGS_KEY = "isle-of-aegis.settings.v1";
export const MAX_SETTINGS_BYTES = 32 * 1024;

const cloneKeys = (k: KeyMap): KeyMap => Object.fromEntries(ACTIONS.map((a) => [a, [...k[a]]])) as unknown as KeyMap;

export function defaultSettings(): Settings {
  return { ...Object.fromEntries(SETTING_IDS.map((id) => [id, defOf(id).def])), keys: cloneKeys(DEFAULT_KEYS) } as Settings;
}

/** OS-level reduced motion. Camera bob and weapon sway honour this even if sliders stay up. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function motionGain(slider: number): number {
  return prefersReducedMotion() ? 0 : slider;
}

const FIELD = new Map<SettingId, z.ZodType>(
  SETTING_IDS.map((id) => {
    const d = defOf(id);
    if (d.kind === "range") return [id, z.number().finite().min(d.min).max(d.max)];
    if (d.kind === "toggle") return [id, z.boolean()];
    return [id, z.enum(d.options.map((o) => o[0]) as [string, ...string[]])];
  }),
);
const slot = z.string().refine(isBindable).nullable();
const keyPair = z.tuple([slot, slot]);

/**
 * Reads settings from storage or a file. Each value is checked on its own, so one bad or missing
 * entry falls back to its default without throwing the rest away. `kept` counts what was usable.
 */
export function mergeSettings(raw: unknown): { settings: Settings; kept: number } {
  const out = defaultSettings();
  let kept = 0;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { settings: out, kept };
  const src = raw as Record<string, unknown>;
  for (const id of SETTING_IDS) {
    if (!Object.hasOwn(src, id)) continue;
    const r = FIELD.get(id)!.safeParse(src[id]);
    if (!r.success) continue;
    (out as Record<string, unknown>)[id] = r.data;
    kept++;
  }
  // The first release had one switch for shake and head bob.
  if (typeof src.shake === "boolean" && !Object.hasOwn(src, "cameraShake")) {
    out.cameraShake = out.headBob = src.shake ? 1 : 0;
    kept++;
  }
  if (typeof src.keys === "object" && src.keys !== null) {
    const keys = src.keys as Record<string, unknown>;
    const used = new Set<string>();
    const next = cloneKeys(DEFAULT_KEYS);
    for (const a of ACTIONS) {
      const r = keyPair.safeParse(Object.hasOwn(keys, a) ? keys[a] : null);
      if (!r.success) continue;
      next[a] = [r.data[0], r.data[1]];
      kept++;
    }
    for (const a of ACTIONS) for (const i of [0, 1] as const) {
      const c = next[a][i];
      if (c && used.has(c)) next[a][i] = null;
      else if (c) used.add(c);
    }
    if (!next.pause[0] && !next.pause[1]) next.pause = [...DEFAULT_KEYS.pause];
    out.keys = next;
  }
  return { settings: out, kept };
}

export function parseSettings(text: string): { ok: true; settings: Settings; kept: number } | { ok: false; error: string } {
  if (text.length > MAX_SETTINGS_BYTES) return { ok: false, error: "That file is too large to be a settings file." };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  const r = mergeSettings(raw);
  return r.kept ? { ok: true, ...r } : { ok: false, error: "That file has no Isle of Aegis settings in it." };
}

/** Whether this browser has been here before. Blocked storage counts as a first visit. */
export function hasSettings(): boolean {
  try {
    return localStorage.getItem(SETTINGS_KEY) !== null;
  } catch {
    return false;
  }
}

export function readSettings(): Settings {
  try {
    return mergeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null")).settings;
  } catch {
    return defaultSettings();
  }
}

export function writeSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Private windows can block storage. Settings then last for the session only.
  }
}

/** What actually applies: your settings alone, or with the shared tabs at their defaults in a room. */
export function effective(s: Settings, online: boolean): Settings {
  if (!online) return s;
  const out: Record<string, unknown> = { ...s };
  for (const id of SETTING_IDS) if (ROOM_TABS.has(DEFS[id].tab)) out[id] = DEFS[id].def;
  out.slowMotion = 1;
  return out as Settings;
}

export function resetTab(s: Settings, tab: TabId): Settings {
  const out: Record<string, unknown> = { ...s };
  for (const id of SETTING_IDS) if (DEFS[id].tab === tab) out[id] = DEFS[id].def;
  if (tab === "keys") out.keys = cloneKeys(DEFAULT_KEYS);
  return out as Settings;
}

/** Binds a key and takes it away from whatever used it before. Returns the action that lost it. */
export function bindKey(s: Settings, action: Action, index: 0 | 1, code: string | null): { settings: Settings; lost: Action | null } {
  const keys = cloneKeys(s.keys);
  let lost: Action | null = null;
  if (code) for (const a of ACTIONS) for (const i of [0, 1] as const) {
    if (keys[a][i] !== code || (a === action && i === index)) continue;
    keys[a][i] = null;
    if (a !== action) lost = a;
  }
  keys[action][index] = code;
  // Without a pause key there is no way back to this screen.
  if (!keys.pause[0] && !keys.pause[1]) keys.pause = [...DEFAULT_KEYS.pause];
  return { settings: { ...s, keys }, lost };
}

export function applyPreset(s: Settings, p: Preset): Settings {
  return { ...resetTab(s, p.tab), ...p.values };
}

/** The preset a tab currently matches exactly, if any. */
export function matchPreset(s: Settings, tab: TabId): string | null {
  return PRESETS.find((p) => p.tab === tab && SETTING_IDS.every((id) => DEFS[id].tab !== tab || s[id] === ((p.values as Record<string, unknown>)[id] ?? DEFS[id].def)))?.id ?? null;
}
