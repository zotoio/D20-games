import { describe, expect, it } from "vitest";
import { CACHES } from "../src/content/caches.ts";
import { KITS, STARTER, WEAPONS, WEAPON_IDS } from "../src/content/weapons.ts";
import { blankSave, newInventory, parseSave } from "../src/game/save.ts";
import { generateWorld } from "../src/world/worldgen.ts";

describe("weapon progression", () => {
  it("starts a new island with the pistol and the light rifle only", () => {
    const inv = newInventory();
    expect(inv.weapons).toEqual(["pistol", "rifle"]);
    expect(inv.equipped).toBe("pistol");
    expect(KITS.rifle).toEqual(STARTER.weapons);
    expect(inv.weapons).not.toContain("hmg");
    expect(inv.weapons).not.toContain("scatter");
  });

  it("remembers unlocked weapons and opened caches in a save", () => {
    const s = blankSave(1977, "story", newInventory());
    s.inventory.weapons.push("hmg", "flame");
    s.inventory.equipped = "flame";
    s.world.caches = ["cache-hmg", "cache-flame"];
    const back = parseSave(JSON.stringify(s));
    expect(back.ok && back.data.inventory.weapons).toEqual(["pistol", "rifle", "hmg", "flame"]);
    expect(back.ok && back.data.world.caches).toEqual(["cache-hmg", "cache-flame"]);
  });

  it("still loads saves from before the new weapons", () => {
    const s = JSON.parse(JSON.stringify(blankSave(1977, "story", newInventory())));
    s.inventory.weapons = ["rifle"];
    s.inventory.equipped = "rifle";
    delete s.world.caches;
    for (const w of ["pistol", "hmg", "flame"]) {
      delete s.inventory.ammo[w];
      delete s.inventory.upgrades[w];
    }
    const back = parseSave(JSON.stringify(s));
    expect(back.ok && back.data.inventory.ammo.hmg.mag).toBe(WEAPONS.hmg.mag);
  });

  it("keeps the light rifle and pistol below the old high-calibre rifle", () => {
    expect(WEAPONS.rifle.damage).toBeGreaterThanOrEqual(38 * 0.55);
    expect(WEAPONS.rifle.damage).toBeLessThanOrEqual(38 * 0.65);
    expect(WEAPONS.rifle.feel.kick).toBeLessThan(1.18 * 0.7);
    expect(WEAPONS.pistol.auto).toBe(false);
    const pistolDps = WEAPONS.pistol.damage * WEAPONS.pistol.rate;
    const rifleDps = WEAPONS.rifle.damage * WEAPONS.rifle.rate;
    expect(pistolDps / rifleDps).toBeGreaterThan(0.52);
    expect(pistolDps / rifleDps).toBeLessThan(0.68);
  });

  it("gives the heavy gun the old rifle's weight", () => {
    expect(WEAPONS.hmg.damage).toBeGreaterThanOrEqual(30);
    expect(WEAPONS.hmg.feel.kick).toBeGreaterThan(WEAPONS.rifle.feel.kick);
    expect(WEAPONS.hmg.spinup).toBeGreaterThan(0.2);
    expect(WEAPONS.hmg.heat).toBeDefined();
    expect(WEAPONS.hmg.mag).toBeGreaterThan(60);
  });

  it("places the early heavy gun and the later finds on the island", async () => {
    const world = await generateWorld(1977);
    const ids = world.caches.map((c) => c.id).sort();
    expect(ids).toEqual(CACHES.map((c) => c.id).sort());
    const hmg = world.caches.find((c) => c.weapon === "hmg");
    expect(hmg).toBeDefined();
    expect(Math.hypot(hmg!.x - world.spawn.x, hmg!.z - world.spawn.z)).toBeLessThan(720);
    expect(WEAPON_IDS).toContain("flame");
    expect(WEAPONS.flame.shot.kind).toBe("stream");
    expect(WEAPONS.flame.range).toBeGreaterThanOrEqual(12);
    expect(WEAPONS.flame.range).toBeLessThanOrEqual(18);
  }, 60000);
});
