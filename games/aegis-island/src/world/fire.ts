/** Cell-based wildfire. No Three.js and no DOM, so the spread rules can be unit tested. */

export const FIRE_CELL = 2;
export const FIRE_CAP = { desktop: 220, mobile: 56 } as const;

export type FuelKind = "none" | "grass" | "wood" | "prop";

export interface FireCell {
  ix: number;
  iz: number;
  fuel: number;
  heat: number;
  burning: boolean;
  burnt: boolean;
  kind: FuelKind;
}

export interface FireStep {
  windX: number;
  windZ: number;
  rain: number;
  wet: number;
  cap: number;
}

const keyOf = (ix: number, iz: number): string => `${ix},${iz}`;

export const cellIndex = (x: number, z: number): { ix: number; iz: number } => ({
  ix: Math.floor(x / FIRE_CELL),
  iz: Math.floor(z / FIRE_CELL),
});

export const cellCentre = (ix: number, iz: number): { x: number; z: number } => ({
  x: (ix + 0.5) * FIRE_CELL,
  z: (iz + 0.5) * FIRE_CELL,
});

/** Sparse fire grid with a hard cap on burning cells. Burnt cells stay cold. */
export class FireGrid {
  readonly cells = new Map<string, FireCell>();
  burning = 0;
  burnt = 0;

  cell(ix: number, iz: number): FireCell | undefined {
    return this.cells.get(keyOf(ix, iz));
  }

  at(x: number, z: number): FireCell | undefined {
    const { ix, iz } = cellIndex(x, z);
    return this.cell(ix, iz);
  }

  ignite(x: number, z: number, kind: FuelKind, fuel = 1, cap: number = FIRE_CAP.desktop): boolean {
    if (kind === "none" || fuel <= 0) return false;
    const { ix, iz } = cellIndex(x, z);
    const key = keyOf(ix, iz);
    let cell = this.cells.get(key);
    if (cell?.burnt) return false;
    if (!cell) {
      cell = { ix, iz, fuel, heat: 0, burning: false, burnt: false, kind };
      this.cells.set(key, cell);
    } else {
      cell.fuel = Math.max(cell.fuel, fuel);
      if (cell.kind === "grass" && kind !== "grass") cell.kind = kind;
    }
    if (cell.burning) {
      cell.heat = Math.min(1, cell.heat + 0.25);
      return true;
    }
    if (this.burning >= cap) return false;
    cell.burning = true;
    cell.heat = Math.max(cell.heat, 0.55);
    this.burning++;
    return true;
  }

  extinguish(x: number, z: number): void {
    const cell = this.at(x, z);
    if (!cell?.burning) return;
    cell.burning = false;
    cell.heat = 0;
    this.burning = Math.max(0, this.burning - 1);
  }

  douseAll(): void {
    for (const cell of this.cells.values()) {
      if (!cell.burning) continue;
      cell.burning = false;
      cell.heat = 0;
    }
    this.burning = 0;
  }

  /**
   * Advances burn, spread and burnout.
   * Spread prefers the wind and dry fuel. Rain and wet ground slow ignition.
   */
  step(dt: number, env: FireStep): void {
    const rain = Math.max(0, env.rain);
    const wet = Math.max(0, env.wet);
    const dry = Math.max(0.12, 1 - wet * 0.85 - rain * 0.7);
    const live: FireCell[] = [];
    for (const cell of this.cells.values()) if (cell.burning) live.push(cell);

    for (const cell of live) {
      if (rain > 0.35 || wet > 0.72) {
        cell.heat -= dt * (0.55 + rain);
        if (cell.heat <= 0.08) {
          cell.burning = false;
          cell.heat = 0;
          this.burning = Math.max(0, this.burning - 1);
        }
        continue;
      }
      cell.fuel -= dt * (0.18 + cell.heat * 0.22) * dry;
      cell.heat = Math.min(1, cell.heat + dt * 0.35);
      if (cell.fuel <= 0) {
        cell.fuel = 0;
        cell.burning = false;
        cell.burnt = true;
        cell.heat = 0;
        this.burning = Math.max(0, this.burning - 1);
        this.burnt++;
        continue;
      }
      this.spreadFrom(cell, dt, env, dry);
    }
  }

  private spreadFrom(cell: FireCell, dt: number, env: FireStep, dry: number): void {
    const dirs: readonly [number, number][] = [
      [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = cell.ix + dx;
      const nz = cell.iz + dz;
      const next = this.cell(nx, nz);
      if (next?.burnt || next?.burning) continue;
      const wind = env.windX * dx + env.windZ * dz;
      const chance = dt * dry * (0.22 + Math.max(0, wind) * 0.35) * (dx !== 0 && dz !== 0 ? 0.55 : 1);
      const roll = ((cell.ix * 73856093) ^ (cell.iz * 19349663) ^ (nx * 83492791) ^ (nz * 2971215073)) >>> 0;
      if ((roll % 1000) / 1000 > Math.min(0.92, chance * 7)) continue;
      const fuel = next?.fuel ?? (cell.kind === "wood" ? 0.85 : 0.7);
      const kind = next?.kind ?? cell.kind;
      const c = cellCentre(nx, nz);
      this.ignite(c.x, c.z, kind === "none" ? "grass" : kind, fuel, env.cap);
    }
  }
}
