import { describe, expect, it } from "vitest";
import { MAX_IMPORT_BYTES, newInventory, parseSave, type SaveData } from "../src/game/save.ts";

const save = (): SaveData => ({
  v: 1,
  savedAt: 1_700_000_000_000,
  seed: 1977,
  playSeconds: 61,
  timeOfDay: 0.4,
  mode: "story",
  player: { x: 1, y: 2, z: 3, yaw: 0.5, pitch: 0, hp: 80, shield: 20 },
  inventory: newInventory(),
  story: { relays: ["city"], logs: ["log-1"], flags: ["briefed"], landmarks: ["camp"], alert: 1.4, kills: 3, waypoint: { x: 10, z: -20 } },
  world: { crates: ["crate-1"], canisters: [], caches: [], cleared: { "city-1": [0, 2] } },
  vehicles: [{ id: "rover-camp", x: 0, y: 1, z: 2, yaw: 0, hp: 300 }],
  riding: "rover-camp",
});

const edit = (f: (s: Record<string, any>) => void) => {
  const s = save() as Record<string, any>;
  f(s);
  return parseSave(JSON.stringify(s));
};

describe("save format", () => {
  it("round trips a full run", () => {
    expect(parseSave(JSON.stringify(save()))).toEqual({ ok: true, data: save() });
  });

  it.each([
    ["not JSON", "{"],
    ["an array", "[]"],
    ["an empty object", "{}"],
    ["null", "null"],
    ["an oversized file", " ".repeat(MAX_IMPORT_BYTES + 1)],
  ])("rejects %s", (_, text) => expect(parseSave(text).ok).toBe(false));

  it.each<[string, (s: Record<string, any>) => void]>([
    ["unknown keys", (s) => (s.extra = 1)],
    ["unknown nested keys", (s) => (s.player.fly = true)],
    ["a future version", (s) => (s.v = 2)],
    ["positions off the map", (s) => (s.player.x = 1e9)],
    ["health above the cap", (s) => (s.player.hp = 5000)],
    ["non-finite numbers", (s) => (s.player.yaw = null)],
    ["markup in ids", (s) => (s.story.landmarks = ["<img onerror=1>"])],
    ["a weapon the run does not own", (s) => (s.inventory.equipped = "rail")],
    ["a silent nexus with live relays", (s) => (s.story.relays = ["nexus"])],
  ])("rejects %s", (_, f) => expect(edit(f).ok).toBe(false));

  it("keeps the day, the weather and the field guide, and still loads saves without them", () => {
    const r = edit((s) => Object.assign(s, { day: 3, weatherClock: 812.5, guide: ["ash-vulture-2", "strand-crab-0"] }));
    expect(r).toMatchObject({ ok: true, data: { day: 3, weatherClock: 812.5, guide: ["ash-vulture-2", "strand-crab-0"] } });
    expect(edit((s) => Object.assign(s, { guide: ["<img onerror>"] })).ok).toBe(false);
    expect(edit((s) => Object.assign(s, { weatherClock: -5 })).ok).toBe(false);
  });

  it("loads a save written before a weapon or an item existed", () => {
    const r = edit((s) => {
      delete s.inventory.ammo.arc;
      delete s.inventory.upgrades.arc;
      delete s.inventory.items.shard;
    });
    expect(r.ok && r.data.inventory).toEqual(save().inventory);
  });

  it("clamps ammunition to what a weapon can hold", () => {
    const r = edit((s) => (s.inventory.ammo.rifle = { mag: 900, reserve: 900 }));
    expect(r.ok && r.data.inventory.ammo.rifle.mag).toBe(36);
  });
});
