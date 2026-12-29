import type { FaceId } from "./rules.ts";

export type Cell = readonly [number, number];

export interface ShardDef {
  readonly id: string;
  readonly name: string;
  readonly affinity: FaceId;
  readonly size: number;
  readonly signature?: FaceId;
  readonly cells: readonly (readonly Cell[])[];
}

function rot(frames: readonly (readonly Cell[])[]): readonly (readonly Cell[])[] {
  return frames;
}

/** Original crystal shards. None of these match the seven classic falling-block silhouettes. */
export const SHARDS: readonly ShardDef[] = [
  {
    id: "spark",
    name: "Spark",
    affinity: "dawn",
    size: 3,
    cells: rot([
      [
        [0, 0],
        [1, 0],
        [2, 1],
      ],
      [
        [1, 0],
        [1, 1],
        [0, 2],
      ],
      [
        [0, 0],
        [1, 1],
        [2, 1],
      ],
      [
        [0, 0],
        [0, 1],
        [1, 2],
      ],
    ]),
  },
  {
    id: "wedge",
    name: "Wedge",
    affinity: "tide",
    size: 3,
    cells: rot([
      [
        [0, 0],
        [0, 1],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      [
        [1, 0],
        [0, 1],
        [1, 1],
      ],
    ]),
  },
  {
    id: "chevron",
    name: "Chevron",
    affinity: "ember",
    size: 3,
    cells: rot([
      [
        [0, 0],
        [1, 1],
        [2, 0],
      ],
      [
        [1, 0],
        [0, 1],
        [1, 2],
      ],
      [
        [0, 1],
        [1, 0],
        [2, 1],
      ],
      [
        [0, 0],
        [1, 1],
        [0, 2],
      ],
    ]),
  },
  {
    id: "facet",
    name: "Facet",
    affinity: "grove",
    size: 4,
    cells: rot([
      [
        [1, 0],
        [0, 1],
        [2, 1],
        [1, 2],
      ],
    ]),
  },
  {
    id: "lantern",
    name: "Lantern",
    affinity: "dusk",
    size: 5,
    cells: rot([
      [
        [0, 0],
        [2, 0],
        [0, 1],
        [1, 1],
        [2, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 2],
        [1, 2],
      ],
      [
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 1],
        [2, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 2],
        [1, 2],
      ],
    ]),
  },
  {
    id: "helix",
    name: "Helix",
    affinity: "void",
    size: 5,
    cells: rot([
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [2, 1],
        [2, 2],
      ],
      [
        [2, 0],
        [1, 1],
        [2, 1],
        [0, 2],
        [1, 2],
      ],
    ]),
  },
  {
    id: "bloom",
    name: "Bloom",
    affinity: "tide",
    size: 5,
    cells: rot([
      [
        [0, 0],
        [2, 0],
        [1, 1],
        [1, 2],
        [1, 3],
      ],
      [
        [2, 0],
        [0, 1],
        [1, 1],
        [2, 1],
        [3, 1],
      ],
      [
        [1, 0],
        [1, 1],
        [1, 2],
        [0, 3],
        [2, 3],
      ],
      [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 0],
        [1, 1],
      ],
    ]),
  },
  {
    id: "crown",
    name: "Crown",
    affinity: "dawn",
    size: 5,
    cells: rot([
      [
        [0, 0],
        [2, 0],
        [0, 1],
        [1, 1],
        [2, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 2],
        [1, 2],
      ],
      [
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 1],
        [2, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 2],
        [1, 2],
      ],
    ]),
  },
  {
    id: "arc",
    name: "Arc",
    affinity: "grove",
    size: 5,
    cells: rot([
      [
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 1],
        [0, 2],
      ],
      [
        [0, 0],
        [1, 0],
        [2, 0],
        [2, 1],
        [2, 2],
      ],
      [
        [2, 0],
        [2, 1],
        [0, 2],
        [1, 2],
        [2, 2],
      ],
      [
        [0, 0],
        [0, 1],
        [0, 2],
        [1, 2],
        [2, 2],
      ],
    ]),
  },
  {
    id: "sunburst",
    name: "Sunburst",
    affinity: "dawn",
    size: 5,
    signature: "dawn",
    cells: rot([
      [
        [1, 0],
        [0, 1],
        [1, 1],
        [2, 1],
        [1, 2],
      ],
    ]),
  },
  {
    id: "wave",
    name: "Wave",
    affinity: "tide",
    size: 5,
    signature: "tide",
    cells: rot([
      [
        [0, 1],
        [1, 0],
        [2, 1],
        [3, 0],
        [4, 1],
      ],
      [
        [0, 0],
        [1, 1],
        [0, 2],
        [1, 3],
        [0, 4],
      ],
    ]),
  },
  {
    id: "flame",
    name: "Flame",
    affinity: "ember",
    size: 4,
    signature: "ember",
    cells: rot([
      [
        [1, 0],
        [1, 1],
        [0, 2],
        [1, 2],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [2, 2],
      ],
      [
        [1, 0],
        [2, 0],
        [1, 1],
        [1, 2],
      ],
      [
        [0, 1],
        [1, 1],
        [2, 1],
        [2, 2],
      ],
    ]),
  },
  {
    id: "leaf",
    name: "Leaf",
    affinity: "grove",
    size: 4,
    signature: "grove",
    cells: rot([
      [
        [1, 0],
        [0, 1],
        [1, 1],
        [2, 2],
      ],
      [
        [2, 0],
        [1, 1],
        [2, 1],
        [0, 2],
      ],
      [
        [0, 0],
        [1, 1],
        [2, 1],
        [1, 2],
      ],
      [
        [2, 0],
        [0, 1],
        [1, 1],
        [0, 2],
      ],
    ]),
  },
  {
    id: "crescent",
    name: "Crescent",
    affinity: "dusk",
    size: 5,
    signature: "dusk",
    cells: rot([
      [
        [2, 0],
        [1, 1],
        [0, 2],
        [1, 3],
        [2, 4],
      ],
      [
        [0, 0],
        [1, 1],
        [2, 2],
        [3, 1],
        [4, 0],
      ],
    ]),
  },
  {
    id: "star",
    name: "Star",
    affinity: "void",
    size: 5,
    signature: "void",
    cells: rot([
      [
        [0, 0],
        [2, 0],
        [1, 1],
        [0, 2],
        [2, 2],
      ],
    ]),
  },
];

export const SHARD_BY_ID: Readonly<Record<string, ShardDef>> = Object.fromEntries(SHARDS.map((s) => [s.id, s]));

export function shardCells(id: string, rot: number): readonly Cell[] {
  const def = SHARD_BY_ID[id];
  if (!def) throw new Error(`Unknown shard ${id}`);
  const frames = def.cells;
  return frames[((rot % frames.length) + frames.length) % frames.length]!;
}

export function shardWidth(id: string, rot: number): number {
  const cells = shardCells(id, rot);
  let min = 99;
  let max = -99;
  for (const [x] of cells) {
    if (x < min) min = x;
    if (x > max) max = x;
  }
  return max - min + 1;
}
