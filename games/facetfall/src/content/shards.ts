import type { FaceId } from "./rules.ts";

export type Cell = readonly [number, number];

export interface ShardDef {
  readonly id: string;
  readonly name: string;
  readonly affinity: FaceId;
  readonly cells: readonly (readonly Cell[])[];
}

/** Original crystal shards. Rotations are authored, not generated from classic kick tables. */
export const SHARDS: readonly ShardDef[] = [
  {
    id: "needle",
    name: "Needle",
    affinity: "dawn",
    cells: [
      [
        [0, 1],
        [1, 1],
        [2, 1],
        [3, 1],
      ],
      [
        [2, 0],
        [2, 1],
        [2, 2],
        [2, 3],
      ],
    ],
  },
  {
    id: "bend",
    name: "Bend",
    affinity: "tide",
    cells: [
      [
        [0, 0],
        [0, 1],
        [1, 1],
        [2, 1],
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
      [
        [1, 0],
        [1, 1],
        [0, 2],
        [1, 2],
      ],
    ],
  },
  {
    id: "hook",
    name: "Hook",
    affinity: "grove",
    cells: [
      [
        [2, 0],
        [0, 1],
        [1, 1],
        [2, 1],
      ],
      [
        [1, 0],
        [1, 1],
        [1, 2],
        [2, 2],
      ],
      [
        [0, 1],
        [1, 1],
        [2, 1],
        [0, 2],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [1, 2],
      ],
    ],
  },
  {
    id: "kite",
    name: "Kite",
    affinity: "ember",
    cells: [
      [
        [1, 0],
        [0, 1],
        [1, 1],
        [2, 1],
      ],
      [
        [1, 0],
        [1, 1],
        [2, 1],
        [1, 2],
      ],
      [
        [0, 1],
        [1, 1],
        [2, 1],
        [1, 2],
      ],
      [
        [1, 0],
        [0, 1],
        [1, 1],
        [1, 2],
      ],
    ],
  },
  {
    id: "skew",
    name: "Skew",
    affinity: "dusk",
    cells: [
      [
        [1, 0],
        [2, 0],
        [0, 1],
        [1, 1],
      ],
      [
        [1, 0],
        [1, 1],
        [2, 1],
        [2, 2],
      ],
    ],
  },
  {
    id: "step",
    name: "Step",
    affinity: "void",
    cells: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [2, 1],
      ],
      [
        [2, 0],
        [1, 1],
        [2, 1],
        [1, 2],
      ],
    ],
  },
  {
    id: "gem",
    name: "Gem",
    affinity: "dawn",
    cells: [
      [
        [1, 0],
        [2, 0],
        [1, 1],
        [2, 1],
      ],
    ],
  },
  {
    id: "crown",
    name: "Crown",
    affinity: "tide",
    cells: [
      [
        [1, 0],
        [0, 1],
        [1, 1],
        [2, 1],
        [1, 2],
      ],
    ],
  },
  {
    id: "arc",
    name: "Arc",
    affinity: "grove",
    cells: [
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
    ],
  },
];

export const SHARD_BY_ID: Readonly<Record<string, ShardDef>> = Object.fromEntries(SHARDS.map((s) => [s.id, s]));

export function shardCells(id: string, rot: number): readonly Cell[] {
  const def = SHARD_BY_ID[id];
  if (!def) throw new Error(`Unknown shard ${id}`);
  const frames = def.cells;
  return frames[((rot % frames.length) + frames.length) % frames.length]!;
}
