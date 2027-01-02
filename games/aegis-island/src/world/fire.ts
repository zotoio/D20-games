import { SeededRng, clamp } from "@demos/core";
import { roadDistance, terrainHeight, terrainNormal } from "./sample.ts";
import { CELL, GRID, HALF, SEA_LEVEL, type World } from "./types.ts";

/** Cell-based wildfire. No Three.js and no DOM, so the spread rules can be unit tested. */

export const FIRE_CELL = 2;
export const FIRE_CAP = { desktop: 220, mobile: 56 } as const;
/** How many cells a fire front travels from where it was lit before it dies down on its own. */
export const FIRE_REACH = 11;

export type FuelKind = "none" | "grass" | "wood" | "prop";

export interface Fuel {
  kind: FuelKind;
  fuel: number;
}

export interface FireCell {
  ix: number;
  iz: number;
  fuel: number;
  /** Fuel it started with. */
  full: number;
  heat: number;
  burning: boolean;
  burnt: boolean;
  kind: FuelKind;
  /** Cells travelled from the place it was lit. */
  gen: number;
  /** Ground height, filled in by whoever lights it. */
  y: number;
}

export interface FireStep {
  windX: number;
  windZ: number;
  rain: number;
  wet: number;
  cap: number;
  /** What grows in a cell the fire has not reached. Everything is grass when this is left out. */
  fuelAt?: (x: number, z: number) => Fuel;
  /** Called once when a cell burns out. */
  burntOut?: (cell: FireCell) => void;
}

const keyOf = (ix: number, iz: number): number => (ix + 4096) * 8192 + (iz + 4096);

export const cellIndex = (x: number, z: number): { ix: number; iz: number } => ({
  ix: Math.floor(x / FIRE_CELL),
  iz: Math.floor(z / FIRE_CELL),
});

export const cellCentre = (ix: number, iz: number): { x: number; z: number } => ({
  x: (ix + 0.5) * FIRE_CELL,
  z: (iz + 0.5) * FIRE_CELL,
});

const NONE: Fuel = { kind: "none", fuel: 0 };
const GRASS: Fuel = { kind: "grass", fuel: 1 };
const DIRS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** What the ground itself offers a fire. Roads, rock, paving, lava and the sea carry none. */
export function groundFuel(world: World, x: number, z: number): Fuel {
  if (Math.abs(x) > HALF - 4 || Math.abs(z) > HALF - 4) return NONE;
  if (terrainHeight(world.height, x, z) <= SEA_LEVEL + 0.5) return NONE;
  if (roadDistance(world, x, z) < 0.3) return NONE;
  const i = (clamp(Math.round((z + HALF) / CELL), 0, GRID - 1) * GRID + clamp(Math.round((x + HALF) / CELL), 0, GRID - 1)) * 4;
  const [a, b] = [world.splatA, world.splatB];
  if (b[i]! > 40 || b[i + 3]! > 110 || a[i + 3]! > 110) return NONE;
  const cover = (a[i]! / 255) * (1 - a[i + 2]! / 255) * 1.15 + (a[i + 1]! / 255) * 0.3;
  if (cover < 0.22 || terrainNormal(world.height, x, z).y < 0.7) return NONE;
  return { kind: "grass", fuel: 0.6 + Math.min(1, cover) * 0.5 };
}

/** Sparse fire grid with a hard cap on burning cells. Burnt cells stay cold. */
export class FireGrid {
  readonly cells = new Map<number, FireCell>();
  /** Only the cells alight now. */
  readonly live = new Set<FireCell>();
  burnt = 0;
  private readonly rng: SeededRng;

  constructor(seed = 7) {
    this.rng = new SeededRng(seed);
  }

  get burning(): number {
    return this.live.size;
  }

  cell(ix: number, iz: number): FireCell | undefined {
    return this.cells.get(keyOf(ix, iz));
  }

  at(x: number, z: number): FireCell | undefined {
    return this.cell(Math.floor(x / FIRE_CELL), Math.floor(z / FIRE_CELL));
  }

  ignite(x: number, z: number, kind: FuelKind, fuel = 1, cap: number = FIRE_CAP.desktop, gen = 0): boolean {
    if (kind === "none" || fuel <= 0) return false;
    const { ix, iz } = cellIndex(x, z);
    const key = keyOf(ix, iz);
    let cell = this.cells.get(key);
    if (cell?.burnt) return false;
    if (cell?.burning) {
      cell.heat = Math.min(1, cell.heat + 0.2);
      cell.gen = Math.min(cell.gen, gen);
      if (cell.kind === "grass" && kind !== "grass") {
        cell.kind = kind;
        cell.fuel = cell.full = Math.max(cell.fuel, fuel);
      }
      return true;
    }
    if (this.live.size >= cap) return false;
    if (!cell) {
      cell = { ix, iz, fuel, full: fuel, heat: 0, burning: false, burnt: false, kind, gen, y: 0 };
      this.cells.set(key, cell);
    } else {
      cell.fuel = Math.max(cell.fuel, fuel * 0.6);
      cell.full = Math.max(cell.full, cell.fuel);
      if (kind !== "grass") cell.kind = kind;
    }
    cell.gen = gen;
    cell.burning = true;
    cell.heat = 0.4;
    this.live.add(cell);
    return true;
  }

  extinguish(x: number, z: number): void {
    const cell = this.at(x, z);
    if (cell?.burning) this.put(cell);
  }

  douseAll(): void {
    for (const cell of this.live) this.put(cell);
  }

  private put(cell: FireCell): void {
    cell.burning = false;
    cell.heat = 0;
    this.live.delete(cell);
  }

  /** Advances burn, spread and burnout. Spread prefers the wind and dry fuel; rain puts fires out. */
  step(dt: number, env: FireStep): void {
    if (!this.live.size) return;
    const rain = Math.max(0, env.rain);
    const wet = Math.max(0, env.wet);
    const dry = Math.max(0.1, 1 - wet * 0.8 - rain * 1.2);
    for (const cell of [...this.live]) {
      if (rain > 0.35) {
        cell.heat -= dt * (0.3 + rain * 0.6);
        if (cell.heat <= 0.05) this.put(cell);
        continue;
      }
      // A full grass cell lasts about seven seconds.
      cell.fuel -= dt * (0.08 + cell.heat * 0.07) * (0.6 + dry * 0.4);
      const left = cell.fuel / cell.full;
      cell.heat = left < 0.3 ? Math.max(0.15, Math.min(cell.heat, 0.15 + left * 2.8)) : Math.min(1, cell.heat + dt * 0.6);
      if (cell.fuel <= 0) {
        cell.fuel = 0;
        this.put(cell);
        cell.burnt = true;
        this.burnt++;
        env.burntOut?.(cell);
        continue;
      }
      if (cell.heat > 0.5 && cell.gen < FIRE_REACH) this.spreadFrom(cell, dt, env, dry);
    }
  }

  private spreadFrom(cell: FireCell, dt: number, env: FireStep, dry: number): void {
    const fade = 1 - (cell.gen / FIRE_REACH) ** 2;
    for (const [dx, dz] of DIRS) {
      if (this.live.size >= env.cap) return;
      const diag = dx !== 0 && dz !== 0;
      const wind = (env.windX * dx + env.windZ * dz) / (diag ? Math.SQRT2 : 1);
      const rate = Math.max(0.03, 0.16 + wind * 0.36) * (diag ? 0.6 : 1) * dry * fade;
      if (!this.rng.chance(rate * dt)) continue;
      const nx = cell.ix + dx;
      const nz = cell.iz + dz;
      const next = this.cell(nx, nz);
      if (next?.burnt || next?.burning) continue;
      const c = cellCentre(nx, nz);
      const f = env.fuelAt ? env.fuelAt(c.x, c.z) : GRASS;
      if (f.kind !== "none") this.ignite(c.x, c.z, f.kind, f.fuel, env.cap, cell.gen + 1);
    }
  }
}
