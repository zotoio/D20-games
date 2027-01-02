import { z } from "zod";
import { ITEMS, ITEM_IDS, type ItemId } from "../content/items.ts";
import { FINAL_RELAY, RELAY_IDS } from "../content/relays.ts";
import { KITS, MAX_UPGRADE, STARTER, WEAPONS, WEAPON_IDS, type KitId, type WeaponId } from "../content/weapons.ts";

export const SAVE_KEY = "isle-of-aegis.save.v1";
/** Real saves are a few kilobytes. Anything larger is not one of ours. */
export const MAX_IMPORT_BYTES = 256 * 1024;

const num = z.number().finite();
const coord = num.min(-3000).max(3000);
const count = z.number().int().min(0).max(999);
const id = z.string().regex(/^[a-z0-9-]{1,32}$/);
const ids = z.array(id).max(400);
const weaponId = z.enum(WEAPON_IDS);
const relayId = z.enum(RELAY_IDS);

const fill = <K extends string, V>(keys: readonly K[], value: (k: K) => V) => Object.fromEntries(keys.map((k) => [k, value(k)])) as Record<K, V>;
/** One entry per id in a content table. Rows added since a save was written start at `fresh`. */
const each = <K extends string, T extends z.ZodType>(keys: readonly K[], one: T, fresh: (k: K) => z.output<T>) =>
  z.strictObject(fill(keys, (k) => one.default(() => fresh(k) as never)));

const ammo = z.strictObject({ mag: count, reserve: count });
const level = z.number().int().min(0).max(MAX_UPGRADE);

const freshAmmo = (w: WeaponId) => ({ mag: WEAPONS[w].mag, reserve: WEAPONS[w].startReserve });

export const saveSchema = z.strictObject({
  v: z.literal(1),
  savedAt: z.number().int().min(0),
  seed: z.number().int().min(0).max(0xffffffff),
  playSeconds: num.min(0),
  timeOfDay: num.min(0).max(1),
  /** Nights survived, which sets the moon. Absent in saves from before weather existed, like the next two. */
  day: z.number().int().min(0).max(1_000_000).optional(),
  weatherClock: num.min(0).optional(),
  /** Creatures recorded in the field guide, as species-variant. */
  guide: ids.optional(),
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
    weapons: z.array(weaponId).min(1).max(WEAPON_IDS.length),
    equipped: weaponId,
    ammo: each(WEAPON_IDS, ammo, freshAmmo),
    upgrades: each(WEAPON_IDS, level, () => 0),
    items: each(ITEM_IDS, count, () => 0),
  }),
  story: z.strictObject({
    relays: z.array(relayId).max(RELAY_IDS.length),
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
    caches: ids.optional(),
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
  for (const w of WEAPON_IDS) {
    inv.ammo[w].mag = Math.min(inv.ammo[w].mag, WEAPONS[w].mag);
    inv.ammo[w].reserve = Math.min(inv.ammo[w].reserve, WEAPONS[w].maxReserve);
  }
  if (d.story.relays.includes(FINAL_RELAY) && new Set(d.story.relays).size < RELAY_IDS.length) return { ok: false, error: "The save's relay progress is inconsistent." };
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

export interface Inventory {
  weapons: WeaponId[];
  equipped: WeaponId;
  ammo: Record<WeaponId, { mag: number; reserve: number }>;
  upgrades: Record<WeaponId, number>;
  items: Record<ItemId, number>;
}

export function newInventory(kit: KitId = "rifle"): Inventory {
  return {
    weapons: [...KITS[kit]],
    equipped: STARTER.weapon,
    ammo: fill(WEAPON_IDS, freshAmmo),
    upgrades: fill(WEAPON_IDS, () => 0),
    items: fill(ITEM_IDS, (i) => ITEMS[i].start),
  };
}

/** An empty save for each system to fill in. */
export const blankSave = (seed: number, mode: SaveData["mode"], inventory: Inventory): SaveData => ({
  v: 1,
  savedAt: Date.now(),
  seed,
  playSeconds: 0,
  timeOfDay: 0,
  mode,
  player: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: 100, shield: 0 },
  inventory,
  story: { relays: [], logs: [], flags: [], landmarks: [], alert: 0, kills: 0, waypoint: null },
  world: { crates: [], canisters: [], caches: [], cleared: {} },
  vehicles: [],
  riding: null,
});
