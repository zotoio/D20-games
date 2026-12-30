import type { FaceId } from "./rules.ts";

export type Cell = readonly [number, number];
export type KickOffset = readonly [number, number];

export interface ToneShift {
  readonly h: number;
  readonly s: number;
  readonly l: number;
}

export interface ShardDef {
  readonly id: TetrominoId;
  readonly name: string;
  readonly affinity: FaceId;
  readonly size: number;
  readonly toneShift: ToneShift;
  readonly cells: readonly (readonly Cell[])[];
}

export const TETROMINO_IDS = ["i", "o", "t", "s", "z", "j", "l"] as const;
export type TetrominoId = (typeof TETROMINO_IDS)[number];

/**
 * Standard 4-cell polyominoes on a square grid using Facetfall names and
 * face-tinted glass tone shifts instead of classic per-piece colours.
 */
export const SHARDS: readonly ShardDef[] = [
  {
    id: "i",
    name: "Beam",
    affinity: "dawn",
    size: 4,
    toneShift: { h: -0.025, s: 0.06, l: 0.1 },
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
      [
        [0, 2],
        [1, 2],
        [2, 2],
        [3, 2],
      ],
      [
        [1, 0],
        [1, 1],
        [1, 2],
        [1, 3],
      ],
    ],
  },
  {
    id: "o",
    name: "Block",
    affinity: "tide",
    size: 2,
    toneShift: { h: 0.015, s: 0.02, l: 0.04 },
    cells: [
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ],
    ],
  },
  {
    id: "t",
    name: "Spire",
    affinity: "dusk",
    size: 3,
    toneShift: { h: 0, s: 0.08, l: -0.01 },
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
    id: "s",
    name: "Drift",
    affinity: "grove",
    size: 3,
    toneShift: { h: -0.035, s: 0.04, l: -0.03 },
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
      [
        [1, 1],
        [2, 1],
        [0, 2],
        [1, 2],
      ],
      [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 2],
      ],
    ],
  },
  {
    id: "z",
    name: "Shear",
    affinity: "ember",
    size: 3,
    toneShift: { h: 0.035, s: 0.05, l: -0.05 },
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
      [
        [0, 1],
        [1, 1],
        [1, 2],
        [2, 2],
      ],
      [
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
      ],
    ],
  },
  {
    id: "j",
    name: "Hook",
    affinity: "void",
    size: 3,
    toneShift: { h: -0.045, s: -0.02, l: -0.07 },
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
    id: "l",
    name: "Ledge",
    affinity: "dawn",
    size: 3,
    toneShift: { h: 0.045, s: 0.03, l: 0.01 },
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
];

export const SHARD_BY_ID: Readonly<Record<string, ShardDef>> = Object.fromEntries(SHARDS.map((s) => [s.id, s]));

/** Standard SRS kick offsets converted to Y-down grid coordinates (+y is downward). */
const JLSTZ_KICKS: Readonly<Record<string, readonly KickOffset[]>> = {
  "0>1": [
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ],
  "1>0": [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ],
  "1>2": [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ],
  "2>1": [
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ],
  "2>3": [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ],
  "3>2": [
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ],
  "3>0": [
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ],
  "0>3": [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ],
};

const I_KICKS: Readonly<Record<string, readonly KickOffset[]>> = {
  "0>1": [
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, 1],
    [1, -2],
  ],
  "1>0": [
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, -1],
    [-1, 2],
  ],
  "1>2": [
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, -2],
    [2, 1],
  ],
  "2>1": [
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, 2],
    [-2, -1],
  ],
  "2>3": [
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, -1],
    [-1, 2],
  ],
  "3>2": [
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, 1],
    [1, -2],
  ],
  "3>0": [
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, 2],
    [-2, -1],
  ],
  "0>3": [
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, -2],
    [2, 1],
  ],
};

const O_KICKS: readonly KickOffset[] = [[0, 0]];

export function normalizeRot(rot: number): number {
  return ((rot % 4) + 4) % 4;
}

export function srsKicks(id: string, fromRot: number, toRot: number): readonly KickOffset[] {
  if (id === "o") return O_KICKS;
  const key = `${normalizeRot(fromRot)}>${normalizeRot(toRot)}`;
  if (id === "i") return I_KICKS[key] ?? [[0, 0]];
  return JLSTZ_KICKS[key] ?? [[0, 0]];
}

export function shardCells(id: string, rot: number): readonly Cell[] {
  const def = SHARD_BY_ID[id];
  if (!def) throw new Error(`Unknown piece ${id}`);
  const frames = def.cells;
  return frames[normalizeRot(rot) % frames.length]!;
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
