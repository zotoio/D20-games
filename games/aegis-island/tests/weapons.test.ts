import { describe, expect, it } from "vitest";
import { ENEMIES } from "../src/content/enemies.ts";
import { WEAPONS } from "../src/content/weapons.ts";
import { rifle } from "../src/render/models/weapons/rifle.ts";
import { HIT_LIMITS } from "../server/protocol.mjs";

describe("rifle ADS alignment", () => {
  it("keeps the day-1 ADS sight joint on the iron-sight ring", () => {
    expect(rifle.sight[1]).toBe(0.116);
  });
});

describe("gun calibre and recoil", () => {
  it("keeps the light rifle below the old high-calibre kick, and the heavy gun at that weight", () => {
    expect(WEAPONS.rifle.damage).toBeLessThan(30);
    expect(WEAPONS.pistol.damage).toBeLessThan(WEAPONS.rifle.damage + 8);
    expect(WEAPONS.hmg.damage).toBeGreaterThan(30);
    expect(WEAPONS.scatter.damage).toBeGreaterThan(18);
    expect(WEAPONS.rail.damage).toBeGreaterThan(160);
    expect(WEAPONS.arc.damage).toBeGreaterThan(150);
    expect(WEAPONS.rifle.recoil).toBeGreaterThan(0.0085);
    expect(WEAPONS.hmg.recoil).toBeGreaterThan(WEAPONS.rifle.recoil);
    expect(WEAPONS.scatter.recoil).toBeGreaterThan(WEAPONS.hmg.recoil);
    expect(WEAPONS.rail.recoil).toBeGreaterThan(WEAPONS.scatter.recoil);
    expect(WEAPONS.rifle.feel.kick).toBeGreaterThan(0.4);
    expect(WEAPONS.hmg.feel.kick).toBeGreaterThan(1);
    expect(WEAPONS.scatter.feel.shake).toBeGreaterThan(WEAPONS.rifle.feel.shake);
  });

  it("keeps early machines fair with the light rifle and pistol", () => {
    expect(ENEMIES.drone.hp).toBeLessThanOrEqual(WEAPONS.rifle.damage * 2);
    expect(ENEMIES.stalker.hp).toBeLessThanOrEqual(WEAPONS.rifle.damage * 4);
    expect(ENEMIES.drone.hp).toBeLessThanOrEqual(WEAPONS.pistol.damage * 2);
    expect(ENEMIES.drone.hp).toBeLessThanOrEqual(WEAPONS.hmg.damage * 2);
    expect(ENEMIES.drone.hp).toBeLessThanOrEqual(WEAPONS.scatter.damage * 4);
    expect(ENEMIES.stalker.hp).toBeLessThanOrEqual(WEAPONS.scatter.damage * 5);
    expect(ENEMIES.drone.hp).toBeLessThanOrEqual(WEAPONS.rail.damage);
    expect(ENEMIES.stalker.hp).toBeLessThanOrEqual(WEAPONS.rail.damage);
    expect(ENEMIES.mech.hp).toBeLessThanOrEqual(WEAPONS.rail.damage);
    expect(ENEMIES.drone.hp).toBeLessThanOrEqual(WEAPONS.arc.damage);
    expect(ENEMIES.stalker.hp).toBeLessThanOrEqual(WEAPONS.arc.damage);
    expect(ENEMIES.mech.hp).toBeLessThanOrEqual(WEAPONS.arc.damage);
  });

  it("keeps upgraded headshots inside the server hit cap", () => {
    for (const id of ["pistol", "rifle", "hmg", "scatter", "rail", "flame", "arc"] as const) {
      const w = WEAPONS[id];
      const peak = w.damage * w.pellets * 1.45 * 2;
      expect(HIT_LIMITS[id].damage).toBeGreaterThanOrEqual(peak);
    }
  });

  it("lets a close scatter volley drop a stalker", () => {
    expect(WEAPONS.scatter.damage * 4).toBeGreaterThanOrEqual(ENEMIES.stalker.hp);
    expect(WEAPONS.scatter.damage * WEAPONS.scatter.pellets).toBeGreaterThan(ENEMIES.mech.hp);
  });
});
