import { describe, expect, it } from "vitest";
import { FIRE_CAP, FIRE_REACH, FireGrid, type FireStep } from "../src/world/fire.ts";

describe("wildfire grid", () => {
  it("caps burning cells and refuses new ignitions past the cap", () => {
    const grid = new FireGrid();
    let lit = 0;
    for (let i = 0; i < 80; i++) if (grid.ignite(i * 2, 0, "grass", 1, 12)) lit++;
    expect(lit).toBe(12);
    expect(grid.burning).toBe(12);
    expect(grid.ignite(400, 0, "grass", 1, 12)).toBe(false);
  });

  it("burns a cell out and will not reignite the char", () => {
    const grid = new FireGrid();
    expect(grid.ignite(0, 0, "grass", 0.2, FIRE_CAP.desktop)).toBe(true);
    for (let i = 0; i < 80; i++) grid.step(0.2, { windX: 1, windZ: 0, rain: 0, wet: 0, cap: FIRE_CAP.desktop });
    const cell = grid.at(0, 0);
    expect(cell?.burnt).toBe(true);
    expect(cell?.burning).toBe(false);
    expect(grid.ignite(0, 0, "grass", 1, FIRE_CAP.desktop)).toBe(false);
  });

  it("lets rain put a burning cell out", () => {
    const grid = new FireGrid();
    grid.ignite(4, 4, "grass", 1, FIRE_CAP.desktop);
    for (let i = 0; i < 12; i++) grid.step(0.2, { windX: 0, windZ: 0, rain: 0.9, wet: 0.8, cap: FIRE_CAP.desktop });
    expect(grid.at(4, 4)?.burning).toBe(false);
  });

  it("spreads farther downwind than upwind on dry ground", () => {
    const grid = new FireGrid();
    grid.ignite(0, 0, "grass", 1, FIRE_CAP.desktop);
    for (let i = 0; i < 18; i++) grid.step(0.15, { windX: 1.4, windZ: 0, rain: 0, wet: 0, cap: FIRE_CAP.desktop });
    const down = [...grid.cells.values()].filter((c) => c.ix > 0 && (c.burning || c.burnt)).length;
    const up = [...grid.cells.values()].filter((c) => c.ix < 0 && (c.burning || c.burnt)).length;
    expect(down).toBeGreaterThan(up);
  });

  const run = (grid: FireGrid, seconds: number, env: Partial<FireStep> = {}) => {
    let peak = 0;
    for (let i = 0; i < seconds * 10; i++) {
      grid.step(0.1, { windX: 0.6, windZ: 0.3, rain: 0, wet: 0, cap: FIRE_CAP.desktop, ...env });
      peak = Math.max(peak, grid.burning);
    }
    return peak;
  };

  it("keeps a spreading fire under the cap and lets it die out", () => {
    const grid = new FireGrid();
    grid.ignite(1, 1, "grass");
    const peak = run(grid, 240, { cap: 30 });
    expect(peak).toBeGreaterThan(10);
    expect(peak).toBeLessThanOrEqual(30);
    expect(grid.burning).toBe(0);
    expect(grid.burnt).toBeGreaterThan(30);
    for (const c of grid.cells.values()) expect(c.gen).toBeLessThanOrEqual(FIRE_REACH);
  });

  it("stops at ground with nothing to burn", () => {
    const grid = new FireGrid();
    grid.ignite(1, 1, "grass");
    run(grid, 40, { fuelAt: (x) => (x > 4 ? { kind: "none", fuel: 0 } : { kind: "grass", fuel: 1 }) });
    expect([...grid.cells.values()].every((c) => c.ix < 2)).toBe(true);
  });

  it("spreads less on damp ground", () => {
    const [dry, damp] = [new FireGrid(), new FireGrid()];
    dry.ignite(1, 1, "grass");
    damp.ignite(1, 1, "grass");
    run(dry, 12);
    run(damp, 12, { wet: 0.8 });
    expect(damp.cells.size).toBeLessThan(dry.cells.size);
  });
});
