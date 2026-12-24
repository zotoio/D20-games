import { describe, expect, it } from "vitest";
import { HIT_LIMITS, RELAY_IDS as SERVER_RELAYS, clientMessage } from "../server/protocol.mjs";
import { ENEMY_KINDS } from "../src/content/enemies.ts";
import { RELAY_IDS } from "../src/content/relays.ts";
import { WEAPONS, WEAPON_IDS } from "../src/content/weapons.ts";

/** The server cannot import the game's tables, so these check that its copies still agree with them. */
describe("server contract", () => {
  it("knows every relay", () => {
    expect([...SERVER_RELAYS]).toEqual([...RELAY_IDS]);
  });

  it("has a limit for every weapon that lets an honest player through", () => {
    const limits: Readonly<Record<string, { damage: number; rate: number; range: number }>> = HIT_LIMITS;
    for (const id of WEAPON_IDS) {
      const w = WEAPONS[id];
      const cap = limits[id];
      expect(cap, `HIT_LIMITS.${id} in server/protocol.mjs`).toBeDefined();
      expect(cap!.damage, `${id} damage`).toBeGreaterThanOrEqual(w.damage * w.pellets);
      expect(cap!.rate, `${id} rate`).toBeGreaterThanOrEqual(w.rate);
      expect(cap!.range, `${id} range`).toBeGreaterThanOrEqual(w.range);
    }
  });

  it("accepts a hit from every weapon in the table and from none outside it", () => {
    const hit = (w: string) => clientMessage.safeParse({ t: "hit", target: "p1", w, dmg: 5 }).success;
    for (const id of WEAPON_IDS) expect(hit(id), id).toBe(true);
    expect(hit("spoon")).toBe(false);
  });

  it("leaves room for every enemy kind in one index", () => {
    expect(ENEMY_KINDS.length).toBeLessThanOrEqual(64);
  });
});
