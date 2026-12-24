import { z } from "zod";
import { ACTIONS, DEFAULT_KEYS, isBindable, type Action, type KeyMap } from "./keys.ts";

export const SETTINGS_KEY = "isle-of-aegis.settings.v1";
export const MAX_SETTINGS_BYTES = 32 * 1024;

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

type Show = (v: number) => string;
interface RangeDef { kind: "range"; label: string; note?: string; def: number; min: number; max: number; step: number; show: Show }
interface ToggleDef { kind: "toggle"; label: string; note?: string; def: boolean }
interface ChoiceDef<T extends string> { kind: "choice"; label: string; note?: string; def: T; options: readonly (readonly [T, string])[] }
type AnyDef = RangeDef | ToggleDef | ChoiceDef<string>;
interface Place { tab: TabId; section: string }

const pct: Show = (v) => `${Math.round(v * 100)}%`;
const times: Show = (v) => `x${v.toFixed(2).replace(/0$/, "")}`;
const whole: Show = (v) => String(Math.round(v));
const secs: Show = (v) => `${Math.round(v * 10) / 10} s`;
const mins: Show = (v) => `${v} min`;
const metres: Show = (v) => `${Math.round(v)} m`;
const orOff = (f: Show): Show => (v) => (v === 0 ? "Off" : f(v));
export const clock: Show = (h) => {
  const m = Math.round(h * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

const range = (label: string, def: number, min: number, max: number, step: number, show: Show, note?: string): RangeDef => ({ kind: "range", label, def, min, max, step, show, note });
const toggle = (label: string, def: boolean, note?: string): ToggleDef => ({ kind: "toggle", label, def, note });
const choice = <const T extends string>(label: string, def: NoInfer<T>, options: readonly (readonly [T, string])[], note?: string): ChoiceDef<T> => ({ kind: "choice", label, def, options, note });

function put<T extends Record<string, AnyDef>>(tab: TabId, section: string, defs: T): { [K in keyof T]: T[K] & Place } {
  return Object.fromEntries(Object.entries(defs).map(([k, d]) => [k, { ...d, tab, section }])) as unknown as { [K in keyof T]: T[K] & Place };
}

/** Every setting in the game. The schema, the defaults and the settings screen are all generated from this table. */
export const DEFS = {
  ...put("difficulty", "AEGIS machines", {
    enemyHealth: range("Machine health", 1, 0.3, 3, 0.1, times),
    enemyDamage: range("Machine damage", 1, 0, 3, 0.1, orOff(times)),
    enemySpeed: range("Machine speed", 1, 0.6, 1.5, 0.05, times),
    enemyAim: range("Machine accuracy", 1, 0.3, 2, 0.1, times),
    enemySight: range("Sight range", 1, 0.3, 2, 0.05, times),
    enemyHearing: range("Hearing range", 1, 0, 2, 0.05, orOff(times)),
    attackers: range("Attackers at once", 2, 1, 8, 1, whole, "How many may fire on one target together. Rises with the alert level"),
    enemyCap: range("Machines hunting you", 14, 4, 20, 1, whole, "Most that can be active before pursuit squads wait"),
    garrisonReturn: range("Garrisons return after", 0, 0, 30, 1, (v) => (v ? mins(v) : "Never"), "Minutes until a cleared post is manned again"),
  }),
  ...put("difficulty", "Alert", {
    alertGain: range("Alert gain", 1, 0, 3, 0.1, orOff(times)),
    alertDecay: range("Alert cools down", 1, 0, 4, 0.1, (v) => (v ? times(v) : "Never")),
    pursuit: range("Pursuit squads", 1, 0, 3, 0.1, orOff(times), "How often they are sent"),
  }),
  ...put("difficulty", "You", {
    playerDamage: range("Weapon damage", 1, 0.3, 3, 0.1, times),
    damageTaken: range("Damage taken", 1, 0, 3, 0.1, orOff(times)),
    healthRegen: range("Health regeneration", 0, 0, 10, 0.5, (v) => (v ? `${v} / s` : "Off")),
    shieldDelay: range("Shield recharge delay", 5, 1, 12, 0.5, secs),
    shieldRate: range("Shield recharge rate", 14, 0, 40, 1, (v) => (v ? `${v} / s` : "Off")),
    medHeal: range("Med-stim heals", 60, 20, 100, 5, whole),
    fallDamage: range("Fall damage", 1, 0, 2, 0.1, orOff(times)),
    lavaDamage: range("Lava damage", 1, 0, 3, 0.1, orOff(times)),
    respawnDelay: range("Respawn delay", 4, 1, 15, 1, secs),
    moveSpeed: range("Movement speed", 1, 0.7, 1.6, 0.05, times),
    jumpPower: range("Jump height", 1, 0.7, 2, 0.05, times),
    airJumps: range("Jump jets in the air", 1, 0, 4, 1, whole),
    infiniteAmmo: toggle("Endless reserve ammunition", false, "You still reload"),
    godMode: toggle("Cannot be hurt", false),
  }),
  ...put("difficulty", "Supplies and vehicles", {
    startKit: choice("Start new islands with", "rifle", [["rifle", "Rifle"], ["two", "Rifle, scattergun"], ["all", "Everything"]]),
    ammoDrops: range("Ammunition drops", 1, 0, 3, 0.1, orOff(times)),
    itemDrops: range("Item drops", 1, 0, 3, 0.1, orOff(times)),
    vehicleArmour: range("Vehicle armour", 1, 0.5, 4, 0.1, times),
    vehicleSpeed: range("Vehicle speed", 1, 0.6, 1.5, 0.05, times),
    endlessBoost: toggle("Endless vehicle boost", false),
  }),
  ...put("difficulty", "Relays, bots and saving", {
    hackSpeed: range("Breach sweep speed", 1, 0.3, 2, 0.05, times),
    hackTries: range("Breach mistakes allowed", 3, 1, 8, 1, whole),
    holdSeconds: range("Nexus shutdown time", 90, 20, 240, 10, secs),
    allyBots: range("Allied Chaos Bots", 3, 0, 6, 1, whole),
    corsairBots: range("Corsair Chaos Bots", 5, 0, 8, 1, whole),
    botRespawn: range("Bot respawn delay", 6, 1, 40, 1, secs),
    autosave: range("Autosave every", 30, 10, 300, 10, secs),
  }),

  ...put("world", "Clock", {
    timeFlows: toggle("Time passes", true, "Off freezes the sun where it is"),
    dayLength: range("Day length", 15, 1, 60, 1, mins),
    nightLength: range("Night length", 6, 1, 60, 1, mins),
    startHour: range("New islands start at", 8, 0, 23.5, 0.5, clock),
  }),
  ...put("world", "Night sky", {
    nightLight: range("Night brightness", 1, 0.2, 2, 0.05, pct),
    moon: choice("Moon", "cycle", [["cycle", "Changes nightly"], ["full", "Full"], ["half", "Half"], ["crescent", "Crescent"], ["new", "New"]]),
    stars: range("Stars", 1, 0, 2.5, 0.1, orOff(pct)),
  }),
  ...put("world", "Weather", {
    weather: choice("Weather", "dynamic", [["dynamic", "Changes"], ["clear", "Clear"], ["cloudy", "Cloudy"], ["overcast", "Overcast"], ["rain", "Rain"], ["storm", "Storm"], ["fog", "Fog"], ["ash", "Ashfall"]]),
    weatherPace: range("How fast it changes", 1, 0.25, 6, 0.25, times),
    roughness: range("Chance of bad weather", 1, 0, 2, 0.1, orOff(times)),
    weatherPlay: toggle("Weather affects play", true, "Rain hides noise, fog hides you, wet roads are slippery"),
  }),
  ...put("world", "Weather detail", {
    rainfall: range("Rain and ash amount", 1, 0, 1.5, 0.05, orOff(pct)),
    wind: range("Wind strength", 1, 0, 2.5, 0.1, orOff(times)),
    haze: range("Fog and haze", 1, 0, 2.5, 0.1, orOff(times)),
    cloudCover: range("Cloud cover", 1, 0, 1.5, 0.05, orOff(pct)),
    lightning: range("Lightning", 1, 0, 3, 0.1, orOff(times)),
    puddles: range("Wet ground and puddles", 1, 0, 1.5, 0.05, orOff(pct)),
  }),

  ...put("wildlife", "Population", {
    creatures: range("Creature numbers", 1, 0, 2.5, 0.1, orOff(pct)),
    variants: range("Variants per species", 6, 1, 12, 1, whole, "Each island breeds its own. New arrivals use the new number"),
    mutation: range("Variant strength", 1, 0, 1.6, 0.05, pct, "How far variants stray from their species"),
    creatureSize: range("Creature size", 1, 0.5, 2, 0.05, times),
    bodyClock: toggle("Day and night species", true, "Off lets every species out at any hour"),
  }),
  ...put("wildlife", "Behaviour", {
    temper: choice("Temper", "natural", [["tame", "Tame"], ["defensive", "Only if hurt"], ["natural", "Natural"], ["savage", "Savage"]]),
    wariness: range("Wariness", 1, 0, 2, 0.1, orOff(times), "How far away they notice you"),
    creatureHealth: range("Creature health", 1, 0.3, 3, 0.1, times),
    creatureDamage: range("Creature damage", 1, 0, 3, 0.1, orOff(times)),
    foodChain: toggle("Predators hunt other creatures", true),
    creatureDrops: toggle("Creatures drop supplies", true, "Some carry shards they have swallowed"),
  }),
  ...put("wildlife", "Look and field guide", {
    creatureGlow: range("Glowing markings", 1, 0, 2.5, 0.1, orOff(pct)),
    creatureNames: toggle("Name the creature you look at", true),
    guideRange: range("Recording distance", 32, 10, 80, 2, metres, "How close you must be to add one to the field guide"),
  }),

  ...put("graphics", "Performance", {
    quality: choice("Detail level", "medium", [["low", "Low"], ["medium", "Medium"], ["high", "High"]], "Rebuilds the island when you leave settings and keeps your run"),
    renderScale: range("Render scale", 1, 0.5, 1.5, 0.05, pct),
    autoScale: toggle("Lower resolution when it runs slowly", true),
    frameCap: choice("Frame rate limit", "none", [["none", "None"], ["30", "30"], ["60", "60"], ["120", "120"]]),
    showFps: toggle("Show frame rate", false),
  }),
  ...put("graphics", "World detail", {
    shadows: toggle("Shadows", true),
    shadowRange: range("Shadow distance", 1, 0.4, 2, 0.1, pct),
    shadowDetail: choice("Shadow detail", "auto", [["auto", "Auto"], ["1024", "Low"], ["2048", "Medium"], ["4096", "High"]]),
    viewRange: range("View distance", 1, 0.4, 1.5, 0.05, pct),
    groundDetail: range("Terrain detail", 1, 0.5, 2, 0.1, pct),
    treeRange: range("Tree distance", 1, 0.4, 1.6, 0.05, pct),
    grass: range("Grass and ferns", 1, 0, 1, 0.05, orOff(pct), "Medium and High only"),
    particles: range("Particles", 1, 0.2, 1.5, 0.05, pct),
  }),
  ...put("graphics", "Picture", {
    brightness: range("Brightness", 1, 0.5, 1.8, 0.05, pct),
    contrast: range("Contrast", 1, 0.7, 1.4, 0.05, pct, "This and the rest below need Medium or High"),
    saturation: range("Colour", 1, 0, 1.6, 0.05, pct),
    bloom: range("Bloom", 1, 0, 2.5, 0.1, orOff(pct)),
    grain: range("Film grain", 1, 0, 3, 0.1, orOff(pct)),
    edgeDark: range("Darkened edges", 1, 0, 2, 0.1, orOff(pct)),
    fringe: range("Colour fringing", 1, 0, 3, 0.1, orOff(pct)),
  }),

  ...put("controls", "Mouse", {
    sensitivity: range("Look sensitivity", 1, 0.1, 4, 0.05, times),
    sensitivityY: range("Vertical sensitivity", 1, 0.3, 2, 0.05, times),
    aimSensitivity: range("Sensitivity while aiming", 1, 0.2, 2, 0.05, times),
    driveSensitivity: range("Sensitivity while driving", 1, 0.2, 2, 0.05, times),
    invertY: toggle("Invert vertical look", false),
    smoothing: range("Mouse smoothing", 0, 0, 0.9, 0.05, orOff(pct)),
    edgeTurn: range("Screen edge turning", 1, 0, 2.5, 0.1, orOff(times), "Only when the browser refuses to capture the mouse"),
    swapButtons: toggle("Swap mouse buttons", false),
    invertWheel: toggle("Reverse weapon wheel", false),
  }),
  ...put("controls", "Hold or press", {
    toggleAim: toggle("Press to aim, press again to stop", false),
    toggleSprint: toggle("Press to sprint, press again to stop", false),
    toggleCrouch: toggle("Press to crouch, press again to stand", false),
    autoReload: toggle("Reload when the magazine is empty", true),
  }),
  ...put("controls", "Camera", {
    fov: range("Field of view", 78, 60, 115, 1, whole),
    fovKick: range("Speed widens the view", 1, 0, 2, 0.1, orOff(pct)),
    weaponFov: range("Weapon field of view", 52, 40, 80, 1, whole),
    aimZoom: range("Aim zoom", 1, 0.5, 1.6, 0.05, pct),
    recoil: range("Weapon recoil", 1, 0.2, 1.5, 0.05, pct),
    chaseDistance: range("Vehicle camera distance", 1, 0.6, 2, 0.05, pct),
    driveCentre: range("Vehicle camera recentres after", 1.4, 0, 6, 0.2, (v) => (v ? secs(v) : "Never")),
    startCockpit: toggle("Enter vehicles in the cockpit view", false),
  }),

  ...put("audio", "Levels", {
    master: range("Master", 0.8, 0, 1, 0.05, pct),
    sfx: range("Weapons and effects", 0.9, 0, 1, 0.05, pct),
    music: range("Music", 0.7, 0, 1, 0.05, pct),
    ambience: range("Places", 0.9, 0, 1, 0.05, pct),
    weatherVolume: range("Rain, wind and thunder", 0.9, 0, 1, 0.05, pct),
    wildlifeVolume: range("Creatures", 0.9, 0, 1, 0.05, pct),
    engineVolume: range("Vehicles", 0.9, 0, 1, 0.05, pct),
    uiVolume: range("Menus and radio", 0.9, 0, 1, 0.05, pct),
  }),
  ...put("audio", "Mix", {
    dynamics: choice("Loud and quiet", "normal", [["wide", "Wide"], ["normal", "Normal"], ["night", "Night"]], "Night keeps explosions close to speech level"),
    mono: toggle("Mono sound", false),
    muteHidden: toggle("Mute when the tab is hidden", true),
    hitSounds: toggle("Hit and kill sounds", true),
    heartbeat: toggle("Heartbeat at low health", true),
    combatMusic: toggle("Combat drums", true),
  }),

  ...put("hud", "Layout", {
    hudScale: range("HUD size", 1, 0.7, 1.5, 0.05, pct),
    hudOpacity: range("HUD opacity", 1, 0.2, 1, 0.05, pct),
    speedUnit: choice("Speed", "kmh", [["kmh", "km/h"], ["mph", "mph"]]),
  }),
  ...put("hud", "Crosshair", {
    crosshair: choice("Shape", "cross", [["cross", "Cross"], ["dot", "Dot"], ["ring", "Ring"], ["none", "None"]]),
    crosshairColour: choice("Colour", "white", [["white", "White"], ["green", "Green"], ["cyan", "Cyan"], ["yellow", "Yellow"], ["magenta", "Magenta"]]),
    crosshairSize: range("Size", 1, 0.5, 2.5, 0.1, pct),
    crosshairMoves: toggle("Widens with weapon spread", true),
    hitMarkers: toggle("Hit markers", true),
    damageArcs: toggle("Show where damage comes from", true),
  }),
  ...put("hud", "Panels", {
    showCompass: toggle("Compass", true),
    showMinimap: toggle("Minimap", true),
    minimapZoom: range("Minimap zoom", 1, 0.5, 2.5, 0.1, times),
    minimapTurns: toggle("Minimap turns with you", true),
    minimapFoes: toggle("Machines on the minimap", true),
    minimapCreatures: toggle("Creatures on the minimap", false),
    showClock: toggle("Clock and weather", true),
    showAlert: toggle("Alert level", true),
    showGoal: toggle("Objective", true),
    showMarks: toggle("Markers in the world", true),
    showVitals: toggle("Health and shield", true),
    showAmmo: toggle("Weapon and ammunition", true),
    showPrompts: toggle("Key prompts", true),
    showToasts: toggle("Pickup messages", true),
    showBanners: toggle("Place names", true),
    showFeed: toggle("Kill feed", true),
  }),

  ...put("access", "Motion", {
    cameraShake: range("Camera shake", 1, 0, 1.5, 0.05, orOff(pct)),
    headBob: range("Head bob", 1, 0, 1.5, 0.05, orOff(pct)),
    weaponSway: range("Weapon sway", 1, 0, 1.5, 0.05, orOff(pct)),
    cameraRoll: toggle("Camera leans in turns", true),
    flashes: range("Bright flashes", 1, 0, 1, 0.05, orOff(pct), "Lightning and explosions"),
    hurtEffect: range("Red edges when hurt", 1, 0, 1, 0.05, orOff(pct)),
  }),
  ...put("access", "Reading", {
    textScale: range("Menu text size", 1, 0.85, 1.5, 0.05, pct),
    radioText: toggle("Radio subtitles", true),
    radioScale: range("Subtitle size", 1, 0.8, 1.8, 0.05, pct),
    radioPace: range("Subtitles stay up", 1, 0.6, 3, 0.1, times),
    colours: choice("Marker colours", "standard", [["standard", "Standard"], ["redgreen", "Red-green"], ["blueyellow", "Blue-yellow"], ["contrast", "High contrast"]]),
  }),
  ...put("access", "Help", {
    aimHelp: range("Aim help", 0, 0, 1, 0.05, orOff(pct), "Slows the view as it crosses a target"),
    autoPause: toggle("Pause when you leave the window", true),
    slowMotion: range("Game speed", 1, 0.5, 1, 0.05, pct, "Solo only"),
  }),
};

export type SettingId = keyof typeof DEFS;
type ValueOf<D> = D extends { kind: "range" } ? number : D extends { kind: "toggle" } ? boolean : D extends { kind: "choice"; options: readonly (readonly [infer T, string])[] } ? T : never;
export type Settings = { -readonly [K in SettingId]: ValueOf<(typeof DEFS)[K]> } & { keys: KeyMap };
export type SettingDef = AnyDef & Place;

export const SETTING_IDS = Object.keys(DEFS) as SettingId[];
export const defOf = (id: SettingId): SettingDef => DEFS[id] as SettingDef;

const cloneKeys = (k: KeyMap): KeyMap => Object.fromEntries(ACTIONS.map((a) => [a, [...k[a]]])) as unknown as KeyMap;

export function defaultSettings(): Settings {
  return { ...Object.fromEntries(SETTING_IDS.map((id) => [id, defOf(id).def])), keys: cloneKeys(DEFAULT_KEYS) } as Settings;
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

export interface Preset {
  id: string;
  tab: TabId;
  name: string;
  values: Partial<Settings>;
}

/** Shortcuts that fill in one tab. Anything a preset does not name goes back to its default. */
export const PRESETS: readonly Preset[] = [
  { id: "story", tab: "difficulty", name: "Story", values: { enemyHealth: 0.7, enemyDamage: 0.5, enemyAim: 0.7, enemySight: 0.8, attackers: 1, damageTaken: 0.7, healthRegen: 2, shieldDelay: 3, alertGain: 0.7, pursuit: 0.6, ammoDrops: 1.5, itemDrops: 1.5, hackTries: 5, hackSpeed: 0.75, holdSeconds: 60 } },
  { id: "standard", tab: "difficulty", name: "Standard", values: {} },
  { id: "hard", tab: "difficulty", name: "Hard", values: { enemyHealth: 1.3, enemyDamage: 1.5, enemyAim: 1.3, enemySight: 1.2, enemyHearing: 1.2, attackers: 4, enemyCap: 18, damageTaken: 1.2, alertGain: 1.4, alertDecay: 0.6, pursuit: 1.5, ammoDrops: 0.8, itemDrops: 0.7, hackSpeed: 1.2, garrisonReturn: 12 } },
  { id: "relentless", tab: "difficulty", name: "Relentless", values: { enemyHealth: 1.8, enemyDamage: 2.2, enemySpeed: 1.2, enemyAim: 1.7, enemySight: 1.5, enemyHearing: 1.5, attackers: 6, enemyCap: 20, damageTaken: 1.5, shieldDelay: 8, medHeal: 40, alertGain: 2, alertDecay: 0.3, pursuit: 2.5, ammoDrops: 0.6, itemDrops: 0.4, hackSpeed: 1.5, hackTries: 2, holdSeconds: 120, garrisonReturn: 5 } },
  { id: "calm", tab: "world", name: "Calm", values: { roughness: 0.2, dayLength: 25, wind: 0.6, lightning: 0 } },
  { id: "island", tab: "world", name: "Island", values: {} },
  { id: "stormy", tab: "world", name: "Storm season", values: { roughness: 2, weatherPace: 1.5, wind: 1.5, lightning: 1.8, rainfall: 1.2 } },
  { id: "longnight", tab: "world", name: "Long night", values: { dayLength: 5, nightLength: 25, startHour: 19, nightLight: 0.6, moon: "crescent", haze: 1.4 } },
  { id: "sanctuary", tab: "wildlife", name: "Sanctuary", values: { temper: "tame", wariness: 0.4, creatures: 1.4, foodChain: false } },
  { id: "natural", tab: "wildlife", name: "Natural", values: {} },
  { id: "teeth", tab: "wildlife", name: "Teeth", values: { temper: "savage", creatures: 1.6, creatureDamage: 1.6, creatureHealth: 1.4, creatureSize: 1.2 } },
  { id: "strange", tab: "wildlife", name: "Strange", values: { mutation: 1.6, variants: 12, creatureGlow: 1.8 } },
];

export function applyPreset(s: Settings, p: Preset): Settings {
  return { ...resetTab(s, p.tab), ...p.values };
}

/** The preset a tab currently matches exactly, if any. */
export function matchPreset(s: Settings, tab: TabId): string | null {
  return PRESETS.find((p) => p.tab === tab && SETTING_IDS.every((id) => DEFS[id].tab !== tab || s[id] === ((p.values as Record<string, unknown>)[id] ?? DEFS[id].def)))?.id ?? null;
}
