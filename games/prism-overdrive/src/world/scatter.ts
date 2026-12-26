import type { SeededRng } from "@demos/core";
import { SHOULDER, type Clearance } from "./clearance.ts";
import type { Ground } from "./ground.ts";
import type { Track } from "./track.ts";
import { add, scale, unit, type V3 } from "./vec.ts";

export interface Plant {
  p: V3;
  size: number;
  spin: number;
  /** Which of a few shapes, and 0 to 1 for its colour. */
  form: number;
  tint: number;
}
export interface Scatter {
  trees: Plant[];
  /** Lotus crystals standing in the water. */
  spires: Plant[];
  /** Floating islands. */
  rocks: Plant[];
  /** Eight numbers each: root, way it grows, height, tint. */
  reeds: Float32Array;
}

export const TREE_FORMS = 3;
const MOST_REEDS = 26000;

export function scatter(track: Track, ground: Ground, clear: Clearance, rng: SeededRng): Scatter {
  const { def } = track;
  const out: Scatter = { trees: [], spires: [], rocks: [], reeds: new Float32Array(0) };
  const wet = def.water ?? -Infinity;
  /** A point beside the road, `from` to `to` metres past the rail. */
  const beside = (r: SeededRng, from: number, to: number): V3 => {
    const s = r.range(0, track.length);
    const e = track.edges(s);
    const side = r.pick([-1, 1]);
    const d = from + (to - from) * r.next() ** 1.7;
    const at = track.place(s, side < 0 ? e[0] : e[1]);
    const flat = track.flats[Math.floor(track.wrap(s) / track.step) % track.count]!;
    return add(at.p, scale(flat, side * d));
  };
  const plant = (r: SeededRng, p: V3, size: number): Plant => ({ p, size, spin: r.range(0, Math.PI * 2), form: r.int(0, TREE_FORMS - 1), tint: r.next() });

  const rockRng = rng.fork("rocks");
  for (let i = 0; out.rocks.length < def.scatter.rocks && i < def.scatter.rocks * 8; i++) {
    const p = beside(rockRng, 24, 260);
    const size = rockRng.range(2, 13) * (rockRng.chance(0.12) ? 2 : 1);
    p[1] += rockRng.range(-70, 60);
    if (clear.clears(p, size * 1.35, 8)) out.rocks.push(plant(rockRng, p, size));
  }

  const treeRng = rng.fork("trees");
  for (let i = 0; out.trees.length < def.scatter.trees && i < def.scatter.trees * 14; i++) {
    const size = treeRng.range(0.6, 1.35);
    if (ground.empty) {
      const rock = out.rocks[i];
      if (!rock) break;
      if (rock.size > 5 && rock.size < 14) out.trees.push(plant(treeRng, [rock.p[0], rock.p[1] + rock.size * 0.42, rock.p[2]], size * 0.75));
      continue;
    }
    const p = beside(treeRng, 8, 150);
    p[1] = ground.height(p[0], p[2]) - 0.3;
    if (p[1] < wet + 0.5 || ground.slope(p[0], p[2]) > 0.7 || !clear.clears([p[0], p[1] + 9 * size, p[2]], 9 * size, 1)) continue;
    out.trees.push(plant(treeRng, p, size));
  }

  const spireRng = rng.fork("spires");
  for (let i = 0; out.spires.length < def.scatter.spires && i < def.scatter.spires * 20; i++) {
    const p = beside(spireRng, 14, 230);
    const size = spireRng.range(4, 11);
    p[1] = wet + spireRng.range(0, 2.5);
    if (ground.height(p[0], p[2]) > wet - 1 || !clear.clears([p[0], p[1] + size, p[2]], size * 1.1, 2) || out.spires.some((o) => Math.hypot(o.p[0] - p[0], o.p[2] - p[2]) < o.size + size + 6)) continue;
    out.spires.push(plant(spireRng, p, size));
  }

  const reedRng = rng.fork("reeds");
  const want = Math.round(MOST_REEDS * def.scatter.reeds);
  const reeds: number[] = [];
  for (let i = 0; reeds.length < want * 8 && i < want * 3; ) {
    if (ground.empty) {
      // With no ground to stand on they grow from the rails, outwards.
      const s = reedRng.range(0, track.length);
      const side = reedRng.pick([-1, 1]);
      for (let k = 0; k < 6; k++, i++) {
        const at = s + reedRng.range(-2, 2);
        const e = track.edges(at);
        const q = track.place(at, (side < 0 ? e[0] : e[1]) + side * (SHOULDER + 0.05), -0.9);
        const grow = unit(add(scale(q.r, side), scale(q.u, reedRng.range(0.1, 0.7))));
        reeds.push(...q.p, ...grow, reedRng.range(1.2, 3), reedRng.next());
      }
      continue;
    }
    const c = beside(reedRng, SHOULDER + 1.5, 46);
    const tuft = reedRng.int(7, 16);
    const tint = reedRng.next();
    for (let k = 0; k < tuft; k++, i++) {
      const [x, z] = [c[0] + reedRng.range(-2.2, 2.2), c[2] + reedRng.range(-2.2, 2.2)];
      const y = ground.height(x, z);
      if (y < wet - 0.7 || ground.slope(x, z) > 1 || !clear.clears([x, y + 1.2, z], 0.4)) continue;
      const lean = unit([reedRng.range(-0.25, 0.25), 1, reedRng.range(-0.25, 0.25)]);
      reeds.push(x, y - 0.1, z, ...lean, reedRng.range(0.9, 2.7), (tint + reedRng.range(0, 0.15)) % 1);
    }
  }
  out.reeds = Float32Array.from(reeds.slice(0, want * 8));
  return out;
}
