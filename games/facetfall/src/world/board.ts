import { RULES, shardCells, type Cell, type FaceId } from "../content/index.ts";

export interface LockedCell {
  readonly shardId: string;
  readonly affinity: FaceId;
}

export type Grid = (LockedCell | null)[][];

export interface ActiveShard {
  id: string;
  rot: number;
  x: number;
  y: number;
}

export interface NearFullRow {
  readonly row: number;
  readonly filled: number;
  readonly missing: number;
  readonly emptyCols: readonly number[];
}

export function emptyGrid(): Grid {
  return Array.from({ length: RULES.rows }, () => Array.from({ length: RULES.cols }, () => null));
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < RULES.cols && y >= 0 && y < RULES.rows;
}

export function occupies(shard: ActiveShard): Cell[] {
  return shardCells(shard.id, shard.rot).map(([cx, cy]) => [shard.x + cx, shard.y + cy] as Cell);
}

export function fits(grid: Grid, shard: ActiveShard): boolean {
  for (const [x, y] of occupies(shard)) {
    if (x < 0 || x >= RULES.cols || y >= RULES.rows) return false;
    if (y >= 0 && grid[y]![x]) return false;
  }
  return true;
}

export function lockShard(grid: Grid, shard: ActiveShard, affinity: FaceId): void {
  for (const [x, y] of occupies(shard)) {
    if (y < 0) continue;
    if (!inBounds(x, y)) continue;
    grid[y]![x] = { shardId: shard.id, affinity };
  }
}

export function fullRows(grid: Grid): number[] {
  const rows: number[] = [];
  for (let y = 0; y < RULES.rows; y++) {
    if (grid[y]!.every((cell) => cell !== null)) rows.push(y);
  }
  return rows;
}

export function nearFullRows(grid: Grid): NearFullRow[] {
  const out: NearFullRow[] = [];
  for (let y = 0; y < RULES.rows; y++) {
    const emptyCols: number[] = [];
    for (let x = 0; x < RULES.cols; x++) {
      if (grid[y]![x] === null) emptyCols.push(x);
    }
    const missing = emptyCols.length;
    if (missing === 1 || missing === 2) {
      out.push({ row: y, filled: RULES.cols - missing, missing, emptyCols });
    }
  }
  return out;
}

export function clearRows(grid: Grid, rows: readonly number[]): number {
  if (rows.length === 0) return 0;
  const drop = new Set(rows);
  const kept = grid.filter((_, y) => !drop.has(y));
  while (kept.length < RULES.rows) kept.unshift(Array.from({ length: RULES.cols }, () => null));
  for (let y = 0; y < RULES.rows; y++) grid[y] = kept[y]!;
  return rows.length;
}

export function maxHeight(grid: Grid): number {
  for (let y = 0; y < RULES.rows; y++) {
    if (grid[y]!.some((cell) => cell !== null)) return RULES.rows - y;
  }
  return 0;
}

export function pressureOf(grid: Grid): number {
  return maxHeight(grid) / RULES.rows;
}

export function lowerOneRow(grid: Grid): boolean {
  const height = maxHeight(grid);
  if (height <= 0) return false;
  for (let y = RULES.rows - 1; y > 0; y--) grid[y] = grid[y - 1]!.map((cell) => (cell ? { ...cell } : null));
  grid[0] = Array.from({ length: RULES.cols }, () => null);
  return true;
}

export function columnHoles(grid: Grid, x: number): number {
  let seen = false;
  let holes = 0;
  for (let y = 0; y < RULES.rows; y++) {
    if (grid[y]![x]) seen = true;
    else if (seen) holes++;
  }
  return holes;
}
