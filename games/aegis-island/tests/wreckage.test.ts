import { describe, expect, it } from "vitest";
import { capDecalSize, decalBudget, impactPuffScale } from "../src/render/fx.ts";
import { Wreckage } from "../src/render/wreckage.ts";

describe("wreckage budget", () => {
  it("gives mobile and low tiers fewer chunks, shorter lives and fewer stains", () => {
    const pool = new Wreckage();
    pool.detail = 0.1;
    const mobile = pool.budget();
    pool.detail = 0.25;
    const low = pool.budget();
    pool.detail = 1;
    const ultra = pool.budget();
    expect(mobile.chunks).toBeLessThan(low.chunks);
    expect(low.chunks).toBeLessThan(ultra.chunks);
    expect(mobile.life).toBeLessThan(ultra.life);
    expect(mobile.stains).toBeLessThan(ultra.stains);
    pool.dispose();
  });

  it("caps live decals lower on mobile and low than on ultra", () => {
    expect(decalBudget(0.1)).toBeLessThan(decalBudget(0.25));
    expect(decalBudget(0.25)).toBeLessThan(decalBudget(1));
  });

  it("shrinks close impact dust and caps point-blank decals", () => {
    expect(impactPuffScale(8)).toBe(1);
    expect(impactPuffScale(1.2)).toBeLessThan(impactPuffScale(4));
    expect(impactPuffScale(1.2)).toBeLessThanOrEqual(0.12);
    expect(capDecalSize(1.48, 12)).toBeLessThanOrEqual(0.78);
    expect(capDecalSize(0.7, 0.4)).toBeLessThan(0.12);
  });
});
