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
  it("raises damage and camera kick above the previous light tune", () => {
    expect(WEAPONS.rifle.damage).toBeGreaterThan(30);
    expect(WEAPONS.scatter.damage).toBeGreaterThan(18);
    expect(WEAPONS.rail.damage).toBeGreaterThan(160);
    expect(WEAPONS.arc.damage).toBeGreaterThan(150);
    expect(WEAPONS.rifle.recoil).toBeGreaterThan(0.0085);
    expect(WEAPONS.scatter.recoil).toBeGreaterThan(WEAPONS.rifle.recoil);
    expect(WEAPONS.rail.recoil).toBeGreaterThan(WEAPONS.scatter.recoil);
    expect(WEAPONS.rifle.feel.kick).toBeGreaterThan(0.6);
    expect(WEAPONS.rifle.recoil).toBeGreaterThan(0.02);
    expect(WEAPONS.scatter.feel.shake).toBeGreaterThan(WEAPONS.rifle.feel.shake);
  });

  it("drops standard machines in one or two rifle hits", () => {
    expect(ENEMIES.drone.hp).toBeLessThanOrEqual(WEAPONS.rifle.damage);
    expect(ENEMIES.stalker.hp).toBeLessThanOrEqual(WEAPONS.rifle.damage * 2);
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
    for (const id of ["rifle", "scatter", "rail", "arc"] as const) {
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
