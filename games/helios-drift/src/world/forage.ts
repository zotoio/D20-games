import type { ForageDef } from "../content/biomes/types.ts";
import { cellsAround, type Growth } from "./scatter.ts";
import type { Grove } from "./grove.ts";
import type { Planet } from "./planet.ts";
import type { V3 } from "./vec.ts";

/** An edible growth the cutter can gather, with world position. */
export interface Plant {
  growth: Growth;
  forage: ForageDef;
  pos: V3;
  /** Metres from the eye along the aim ray. */
  along: number;
}

const REACH_CELLS = 1;

function worldPos(planet: Planet, g: Growth): V3 {
  const r = planet.radius + g.h;
  return { x: g.dir.x * r, y: g.dir.y * r, z: g.dir.z * r };
}

/** Nearest edible plant under the aim ray that is not depleted. */
export function plantHit(
  planet: Planet,
  grove: Grove,
  from: V3,
  dir: V3,
  reach: number,
  gone: ReadonlySet<string>,
): Plant | null {
  const fl = Math.hypot(from.x, from.y, from.z) || 1;
  const look = { x: from.x / fl, y: from.y / fl, z: from.z / fl };
  let best: Plant | null = null;
  for (const c of cellsAround(planet.radius, look, REACH_CELLS)) {
    for (const far of [false, true] as const) {
      for (const g of grove.cell(c, far).items) {
        if (!g.edible || gone.has(g.id)) continue;
        const forage = planet.biome.scatter[g.def]!.forage;
        if (!forage) continue;
        const pos = worldPos(planet, g);
        const ox = pos.x - from.x;
        const oy = pos.y - from.y;
        const oz = pos.z - from.z;
        const along = ox * dir.x + oy * dir.y + oz * dir.z;
        if (along < 0.4 || along > reach) continue;
        const side = Math.hypot(pos.x - (from.x + dir.x * along), pos.y - (from.y + dir.y * along), pos.z - (from.z + dir.z * along));
        if (side > Math.max(0.7, 0.9 * g.scale)) continue;
        if (!best || along < best.along) best = { growth: g, forage, pos, along };
      }
    }
  }
  return best;
}
