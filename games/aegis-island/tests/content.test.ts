import { beforeAll, describe, expect, it } from "vitest";
import { CRATES, CRATE_AMMO, CRATE_ROUNDS, PLACED_WEAPONS } from "../src/content/crates.ts";
import { ENEMIES, NEXUS_WAVES, PURSUIT } from "../src/content/enemies.ts";
import { SpawnLimits } from "../src/game/enemies/limits.ts";
import { ITEMS } from "../src/content/items.ts";
import { ACTIONS, DEFAULT_KEYS } from "../src/content/keys.ts";
import { RELAYS, RELAY_IDS } from "../src/content/relays.ts";
import { PRESETS } from "../src/content/settings/presets.ts";
import { SPECIES } from "../src/content/species/index.ts";
import { LOGS, NPCS, ON_FLAG, OPENING } from "../src/content/story/index.ts";
import { VEHICLE_KINDS } from "../src/content/vehicles.ts";
import { KITS, WEAPON_IDS } from "../src/content/weapons.ts";
import { CACHES } from "../src/content/caches.ts";
import { LOOKS, WEATHERS, WEATHER_FIELDS } from "../src/content/weather.ts";
import type { World } from "../src/world/types.ts";
import { generateWorld } from "../src/world/worldgen.ts";

/** Links between tables that are plain text, which the compiler cannot follow. */
let world: World;
const ids = (list: readonly { id: string }[]): string[] => list.map((x) => x.id).sort();
const holds = (need: readonly string[] | undefined, set: ReadonlySet<string>): boolean => (need ?? []).every((f) => (f.startsWith("!") ? !set.has(f.slice(1)) : set.has(f)));
beforeAll(async () => {
  world = await generateWorld(1883);
}, 60000);

describe("content", () => {
  it("has words for every person and terminal on the island, and a place for all of them", () => {
    expect(ids(world.npcs)).toEqual(Object.keys(NPCS).sort());
    expect(ids(world.terminals)).toEqual(Object.keys(LOGS).sort());
  });

  it("puts every relay and vehicle somewhere", () => {
    expect(ids(world.relays)).toEqual([...RELAY_IDS].sort());
    expect(new Set(world.vehicles.map((v) => v.kind))).toEqual(new Set(VEHICLE_KINDS));
  });

  it("gives everything placed an id of its own", () => {
    for (const list of [world.landmarks, world.garrisons, world.crates, world.canisters, world.vehicles]) expect(new Set(ids(list)).size).toBe(list.length);
  });

  it("only reveals landmarks that exist", () => {
    const known = new Set(ids(world.landmarks));
    const revealed = [
      ...Object.values(LOGS).flatMap((l) => l.reveals ?? []),
      ...Object.values(ON_FLAG).flatMap((f) => f.reveals),
      ...Object.values(NPCS).flatMap((n) => Object.values(n.nodes).flatMap((d) => d.options.flatMap((o) => o.reveal ?? []))),
    ];
    for (const id of revealed) expect(known, id).toContain(id);
  });

  it("has conversations that never dead-end, whatever has happened so far", () => {
    for (const [id, npc] of Object.entries(NPCS)) {
      const flags = [...new Set([...npc.start.flatMap((s) => s.if ?? []), ...Object.values(npc.nodes).flatMap((n) => n.options.flatMap((o) => o.if ?? []))].map((f) => f.replace("!", "")))];
      const reached = new Set<string>();
      const seen = new Set<string>();
      const visit = (node: string, set: ReadonlySet<string>): void => {
        const at = `${id}: ${node} with ${[...set].sort().join(", ") || "no flags"}`;
        if (seen.has(at)) return;
        seen.add(at);
        reached.add(node);
        expect(npc.nodes, at).toHaveProperty([node]);
        const options = npc.nodes[node]!.options.filter((o) => holds(o.if, set));
        expect(options, `${at} has a way on`).not.toHaveLength(0);
        for (const o of options) if (o.take?.shard) expect(o.if, `${at} checks the price`).toContain(`@shard${o.take.shard}`);
        for (const o of options) if (o.next) visit(o.next, new Set([...set, ...(o.set ?? [])]));
      };
      for (let mask = 0; mask < 1 << flags.length; mask++) {
        const set = new Set(flags.filter((_, i) => mask & (1 << i)));
        const start = npc.start.find((s) => holds(s.if, set));
        expect(start, `${id} always has something to say`).toBeDefined();
        visit(start!.node, set);
      }
      expect([...reached].sort(), `${id}: every line can be heard`).toEqual(Object.keys(npc.nodes).sort());
    }
  });

  it("sends the player to people who exist", () => {
    expect(NPCS).toHaveProperty(OPENING.person);
    for (const id of RELAY_IDS) {
      const needs = RELAYS[id].needs;
      if (needs) expect(NPCS).toHaveProperty(needs.goal.person);
    }
    expect(RELAY_IDS.filter((id) => RELAYS[id].role === "final")).toHaveLength(1);
  });

  it("starts with a different key for every action", () => {
    const codes = ACTIONS.flatMap((a) => DEFAULT_KEYS[a].filter(Boolean));
    expect(new Set(ACTIONS).size).toBe(ACTIONS.length);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("makes every weapon something you can find and feed", () => {
    const talk = Object.values(NPCS).flatMap((n) => Object.values(n.nodes).flatMap((d) => d.options.flatMap((o) => o.weapon ?? [])));
    const found = new Set([...talk, ...Object.values(CRATES).flatMap((c) => c.weapons), ...Object.values(PLACED_WEAPONS), ...CACHES.map((c) => c.weapon)]);
    const starters = new Set<string>(KITS.rifle);
    for (const id of WEAPON_IDS) if (!starters.has(id)) expect(found, `${id} is never handed out`).toContain(id);
    for (const id of WEAPON_IDS) {
      expect(CRATE_AMMO, `${id} rounds`).toContain(id);
      expect(CRATE_ROUNDS[id][1]).toBeGreaterThanOrEqual(CRATE_ROUNDS[id][0]);
    }
    for (const id of Object.keys(PLACED_WEAPONS)) expect(ids(world.crates)).toContain(id);
  });

  it("caps drones and rests them between arrivals", () => {
    const limit = ENEMIES.drone.limit!;
    const limits = new SpawnLimits();
    expect(limits.allows("drone", 0)).toBe(true);
    expect(limits.allows("drone", limit.alive)).toBe(false);
    limits.rest("drone");
    expect(limits.allows("drone", 0)).toBe(false);
    expect(limits.allows("stalker", 10)).toBe(true);
    limits.tick(limit.waveCooldown);
    expect(limits.allows("drone", 0, true)).toBe(true);
    expect(limits.allows("drone", 0)).toBe(false);
    limits.tick(limit.cooldown);
    expect(limits.allows("drone", 0)).toBe(true);
  });

  it("always has a squad to send", () => {
    expect(PURSUIT.at(-1)!.level).toBe(0);
    expect(NEXUS_WAVES.at(-1)!.above).toBeLessThan(0);
    for (const list of [PURSUIT.map((p) => p.level), NEXUS_WAVES.map((w) => w.above)]) expect(list).toEqual([...list].sort((a, b) => b - a));
  });

  it("calls every kind of weather by its own name", () => {
    for (const w of Object.values(WEATHERS)) expect(LOOKS.find((l) => l.when(w.sky))?.kind).toBe(w.id);
    expect(LOOKS.at(-1)!.when(WEATHERS.clear.sky)).toBe(true);
  });

  it("keeps numbers in range", () => {
    for (const w of Object.values(WEATHERS)) for (const f of WEATHER_FIELDS) if (f !== "wind") expect(w.sky[f]).toBeLessThanOrEqual(1);
    for (const i of Object.values(ITEMS)) expect(i.start).toBeLessThanOrEqual(i.max);
    for (const s of SPECIES) expect(s.id).toMatch(/^[a-z][a-z-]*$/);
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
  });
});
