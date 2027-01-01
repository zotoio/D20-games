import { describe, expect, it } from "vitest";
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
    expect(WEAPONS.rifle.damage).toBeGreaterThan(15);
    expect(WEAPONS.scatter.damage).toBeGreaterThan(12);
    expect(WEAPONS.rail.damage).toBeGreaterThan(125);
    expect(WEAPONS.arc.damage).toBeGreaterThan(95);
    expect(WEAPONS.rifle.recoil).toBeGreaterThan(0.0085);
    expect(WEAPONS.scatter.recoil).toBeGreaterThan(WEAPONS.rifle.recoil);
    expect(WEAPONS.rail.recoil).toBeGreaterThan(WEAPONS.scatter.recoil);
    expect(WEAPONS.rifle.feel.kick).toBeGreaterThan(0.22);
    expect(WEAPONS.scatter.feel.shake).toBeGreaterThan(WEAPONS.rifle.feel.shake);
  });

  it("keeps upgraded headshots inside the server hit cap", () => {
    for (const id of ["rifle", "scatter", "rail", "arc"] as const) {
      const w = WEAPONS[id];
      const peak = w.damage * w.pellets * 1.45 * 1.8;
      expect(HIT_LIMITS[id].damage).toBeGreaterThanOrEqual(peak);
    }
  });
});
