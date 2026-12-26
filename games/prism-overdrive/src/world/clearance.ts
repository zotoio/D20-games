import type { Track } from "./track.ts";
import type { V3 } from "./vec.ts";

/** Free space over the road, m. A craft at the top of a jump stays under it. */
export const HEADROOM = 15;
/** Free space under the deck, and beside the rails. */
const BELOW = 2;
export const SHOULDER = 2.5;

const CELL = 40;
const key = (x: number, z: number): number => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);

/** The space nothing may be built in: a tube along every lane, banked with the road. */
export class Clearance {
  private readonly cells = new Map<number, number[]>();
  private readonly lanes: ReturnType<Track["lanes"]>;
  private readonly slab: number;

  constructor(track: Track) {
    this.lanes = track.lanes(2);
    this.slab = track.step * 2;
    this.lanes.forEach(({ place }, i) => {
      const k = key(place.p[0], place.p[2]);
      const cell = this.cells.get(k);
      if (cell) cell.push(i);
      else this.cells.set(k, [i]);
    });
  }

  /** How far a ball is from the tube. Negative when it is inside. Looks no further than `reach`. */
  distance(p: V3, r = 0, reach = 60): number {
    let best = reach;
    const span = Math.ceil((reach + r + 20) / CELL);
    const [cx, cz] = [Math.floor(p[0] / CELL), Math.floor(p[2] / CELL)];
    for (let i = -span; i <= span; i++)
      for (let j = -span; j <= span; j++)
        for (const at of this.cells.get((cx + i) * 4096 + cz + j) ?? []) {
          const { place, half } = this.lanes[at]!;
          const d = [p[0] - place.p[0], p[1] - place.p[1], p[2] - place.p[2]] as const;
          const along = Math.abs(d[0] * place.t[0] + d[1] * place.t[1] + d[2] * place.t[2]) - this.slab;
          const side = Math.abs(d[0] * place.r[0] + d[1] * place.r[1] + d[2] * place.r[2]) - half - SHOULDER;
          const up = d[0] * place.u[0] + d[1] * place.u[1] + d[2] * place.u[2];
          const high = Math.max(up - HEADROOM, -BELOW - up);
          const [a, b, c] = [Math.max(along, 0), Math.max(side, 0), Math.max(high, 0)];
          const outside = Math.sqrt(a * a + b * b + c * c);
          const gap = (outside > 0 ? outside : Math.max(along, side, high)) - r;
          if (gap < best) best = gap;
        }
    return best;
  }

  clears(p: V3, r: number, margin = 0): boolean {
    return this.distance(p, r, margin + 1) >= margin;
  }
}
