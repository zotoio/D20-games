import { hash2 } from "@demos/core";
import { faceDir, faceOf } from "./cube.ts";
import type { Planet } from "./planet.ts";
import { dot, v3, type V3 } from "./vec.ts";

/** A plant, rock or ruin standing on the ground. */
export interface Growth {
  /** Stable id within this planet: cell, scatter row and slot. */
  id: string;
  /** Index into the biome's scatter list. */
  def: number;
  dir: V3;
  h: number;
  scale: number;
  turn: number;
  /** The way it stands. */
  up: V3;
  /** True when this instance can be gathered with the cutter beam. */
  edible: boolean;
}

export const CELL_SIZE = 180;
export const cellsAcross = (radius: number): number => Math.round((radius * Math.PI) / 2 / CELL_SIZE);

export interface CellRef {
  face: number;
  i: number;
  j: number;
}

/** Cells within `reach` of the one under `d`. Stops at the edge of the face, which is never where a site is noticed. */
export function cellsAround(radius: number, d: V3, reach: number): CellRef[] {
  const n = cellsAcross(radius);
  const { face, u, v } = faceOf(d);
  const ci = Math.floor(((u + 1) / 2) * n);
  const cj = Math.floor(((v + 1) / 2) * n);
  const out: CellRef[] = [];
  for (let j = Math.max(0, cj - reach); j <= Math.min(n - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(n - 1, ci + reach); i++) out.push({ face, i, j });
  return out;
}

/** Everything growing in one cell. The same cell always holds the same things. `far` picks the tall ones or the rest. */
export function growCell(p: Planet, c: CellRef, far: boolean, density: number): Growth[] {
  const n = cellsAcross(p.radius);
  const seed = p.seed + c.face * 7919;
  const out: Growth[] = [];
  const d = v3();
  p.biome.scatter.forEach((s, def) => {
    if ((s.far ?? false) !== far) return;
    const count = Math.round(s.count * (far ? Math.max(0.7, density) : density));
    for (let k = 0; k < count; k++) {
      const key = def * 977 + k * 31;
      const r = (o: number) => hash2(c.i * 131 + o, c.j * 197 + key, seed + o * 53);
      faceDir(c.face, ((c.i + r(1)) / n) * 2 - 1, ((c.j + r(2)) / n) * 2 - 1, d);
      if (blocked(p, d)) continue;
      const h = p.ground(d);
      if (p.biome.sea && h < p.biome.sea.level + 0.5) continue;
      const up = p.normal(d, 2.5);
      if (1 - dot(up, d) > (s.slope ?? 1) * 0.5) continue;
      const pick = r(3);
      const edible = !!s.forage && r(5) < s.forage.chance;
      out.push({
        id: `${far ? "f" : "n"}${c.face}/${c.i}/${c.j}/${def}/${k}`,
        def,
        dir: { ...d },
        h,
        scale: s.scale[0] + (s.scale[1] - s.scale[0]) * pick * pick,
        turn: r(4) * Math.PI * 2,
        up: s.lean ? up : { ...d },
        edible,
      });
    }
  });
  return out;
}

/** Sites and landing pads are kept clear. */
function blocked(p: Planet, d: V3): boolean {
  for (const s of p.clearings) if (dot(s.dir, d) > s.cos) return true;
  return false;
}
