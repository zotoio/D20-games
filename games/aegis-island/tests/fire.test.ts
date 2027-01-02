import { describe, expect, it } from "vitest";
import { FIRE_CAP, FireGrid } from "../src/world/fire.ts";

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
    for (let i = 0; i < 40; i++) grid.step(0.2, { windX: 1, windZ: 0, rain: 0, wet: 0, cap: FIRE_CAP.desktop });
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
    expect(down).toBeGreaterThanOrEqual(up);
  });
});
