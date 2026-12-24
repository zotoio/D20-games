import type { Planet } from "./planet.ts";
import { cellsAround, growCell, type CellRef, type Growth } from "./scatter.ts";
import type { V3 } from "./vec.ts";

export interface Cell extends CellRef {
  key: string;
  far: boolean;
  items: readonly Growth[];
}

/** Remembers what grows around a planet's visitors, so walking and drawing share one answer. */
export class Grove {
  readonly planet: Planet;
  /** Share of the full count that grows. Follows the detail setting. */
  density: number;
  private readonly cells = new Map<string, Cell>();

  constructor(planet: Planet, density: number) {
    this.planet = planet;
    this.density = density;
  }

  cell(c: CellRef, far: boolean): Cell {
    const key = `${far ? "f" : "n"}${c.face}/${c.i}/${c.j}`;
    let hit = this.cells.get(key);
    if (hit) this.cells.delete(key);
    else hit = { ...c, key, far, items: growCell(this.planet, c, far, this.density) };
    // Re-inserting keeps the map in order of use, so the first key is the stalest.
    this.cells.set(key, hit);
    if (this.cells.size > 420) this.cells.delete(this.cells.keys().next().value!);
    return hit;
  }

  has(c: CellRef, far: boolean): boolean {
    return this.cells.has(`${far ? "f" : "n"}${c.face}/${c.i}/${c.j}`);
  }

  clear(): void {
    this.cells.clear();
  }

  /** Things near `d` that stop a walker: where they stand and how wide they are. */
  solids(d: V3, reach: number): { dir: V3; r: number }[] {
    const p = this.planet;
    const out: { dir: V3; r: number }[] = [];
    for (const c of cellsAround(p.radius, d, 0)) {
      for (const far of [false, true]) {
        for (const g of this.cell(c, far).items) {
          const solid = p.biome.scatter[g.def]!.solid;
          if (!solid) continue;
          const r = solid * g.scale;
          const m = Math.hypot(g.dir.x - d.x, g.dir.y - d.y, g.dir.z - d.z) * p.radius;
          if (m < reach + r) out.push({ dir: g.dir, r });
        }
      }
    }
    return out;
  }
}
