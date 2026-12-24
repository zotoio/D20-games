import { z } from "zod";
import { MAX_UPGRADE, WEAPONS, WEAPON_ORDER, type WeaponId } from "./defs.ts";

export const SAVE_KEY = "isle-of-aegis.save.v1";
export const SETTINGS_KEY = "isle-of-aegis.settings.v1";
/** Real saves are a few kilobytes. Anything larger is not one of ours. */
export const MAX_IMPORT_BYTES = 256 * 1024;

const num = z.number().finite();
const coord = num.min(-3000).max(3000);
const count = z.number().int().min(0).max(999);
const id = z.string().regex(/^[a-z0-9-]{1,32}$/);
const ids = z.array(id).max(400);
const weaponId = z.enum(["rifle", "scatter", "rail", "arc"]);
const relayId = z.enum(["city", "rainforest", "caves", "nexus"]);

export const settingsSchema = z.strictObject({
  quality: z.enum(["low", "medium", "high"]),
  renderScale: num.min(0.5).max(1.25),
  shadows: z.boolean(),
  sensitivity: num.min(0.2).max(3),
  fov: num.min(60).max(105),
  master: num.min(0).max(1),
  sfx: num.min(0).max(1),
  music: num.min(0).max(1),
  shake: z.boolean(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = { quality: "medium", renderScale: 1, shadows: true, sensitivity: 1, fov: 78, master: 0.8, sfx: 0.9, music: 0.7, shake: true };

const ammo = z.strictObject({ mag: count, reserve: count });

export const saveSchema = z.strictObject({
  v: z.literal(1),
  savedAt: z.number().int().min(0),
  seed: z.number().int().min(0).max(0xffffffff),
  playSeconds: num.min(0),
  timeOfDay: num.min(0).max(1),
  mode: z.enum(["story", "skirmish"]),
  player: z.strictObject({
    x: coord,
    y: coord,
    z: coord,
    yaw: num,
    pitch: num.min(-1.6).max(1.6),
    hp: num.min(1).max(100),
    shield: num.min(0).max(150),
  }),
  inventory: z.strictObject({
    weapons: z.array(weaponId).min(1).max(4),
    equipped: weaponId,
    ammo: z.strictObject({ rifle: ammo, scatter: ammo, rail: ammo, arc: ammo }),
    upgrades: z.strictObject({ rifle: z.number().int().min(0).max(MAX_UPGRADE), scatter: z.number().int().min(0).max(MAX_UPGRADE), rail: z.number().int().min(0).max(MAX_UPGRADE), arc: z.number().int().min(0).max(MAX_UPGRADE) }),
    items: z.strictObject({ med: count, cell: count, emp: count, shard: count, keycard: count }),
  }),
  story: z.strictObject({
    relays: z.array(relayId).max(4),
    logs: ids,
    flags: ids,
    landmarks: ids,
    alert: num.min(0).max(5),
    kills: count.max(1_000_000),
    waypoint: z.strictObject({ x: coord, z: coord }).nullable(),
  }),
  world: z.strictObject({
    crates: ids,
    canisters: ids,
    /** Garrison id to the indexes of machines already destroyed there. */
    cleared: z.record(id, z.array(z.number().int().min(0).max(15)).max(16)),
  }),
  vehicles: z
    .array(z.strictObject({ id, x: coord, y: coord, z: coord, yaw: num, hp: num.min(0).max(1000) }))
    .max(32),
  riding: id.nullable(),
});
export type SaveData = z.infer<typeof saveSchema>;

export type ParseResult = { ok: true; data: SaveData } | { ok: false; error: string };

/** Treats every save as untrusted: size, JSON shape, value ranges, then cross-field rules. */
export function parseSave(text: string): ParseResult {
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, error: "That file is too large to be a save." };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  const r = saveSchema.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    return { ok: false, error: `Not a valid Isle of Aegis save${first ? ` (${first.path.join(".") || "root"})` : ""}.` };
  }
  const d = r.data;
  const inv = d.inventory;
  if (!inv.weapons.includes(inv.equipped)) return { ok: false, error: "The save equips a weapon it does not own." };
  for (const w of WEAPON_ORDER) {
    inv.ammo[w].mag = Math.min(inv.ammo[w].mag, WEAPONS[w].mag);
    inv.ammo[w].reserve = Math.min(inv.ammo[w].reserve, WEAPONS[w].maxReserve);
  }
  if (d.story.relays.includes("nexus") && new Set(d.story.relays).size < 4) return { ok: false, error: "The save's relay progress is inconsistent." };
  return { ok: true, data: d };
}

export function readSave(): SaveData | null {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (!text) return null;
    const r = parseSave(text);
    return r.ok ? r.data : null;
  } catch {
    return null;
  }
}

/** Returns false when storage is full or blocked, so the UI can say so. */
export function writeSave(data: SaveData): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(saveSchema.parse(data)));
    return true;
  } catch {
    return false;
  }
}

export function readSettings(): Settings {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null");
    const r = settingsSchema.safeParse(raw);
    return r.success ? r.data : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function writeSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Private windows can block storage. Settings then last for the session only.
  }
}

export interface Inventory {
  weapons: WeaponId[];
  equipped: WeaponId;
  ammo: SaveData["inventory"]["ammo"];
  upgrades: SaveData["inventory"]["upgrades"];
  items: SaveData["inventory"]["items"];
}

export function newInventory(): Inventory {
  return {
    weapons: ["rifle"],
    equipped: "rifle",
    ammo: { rifle: { mag: 36, reserve: 144 }, scatter: { mag: 6, reserve: 18 }, rail: { mag: 4, reserve: 8 }, arc: { mag: 5, reserve: 10 } },
    upgrades: { rifle: 0, scatter: 0, rail: 0, arc: 0 },
    items: { med: 2, cell: 1, emp: 1, shard: 0, keycard: 0 },
  };
}
