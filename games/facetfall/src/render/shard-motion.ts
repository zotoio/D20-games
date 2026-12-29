import { RULES } from "../content/index.ts";

export const LOCKED_CORE_SLOTS = 6 * RULES.cols * RULES.rows;
export const ACTIVE_CORE_SLOTS = 48;
export const CORE_INSTANCE_COUNT = LOCKED_CORE_SLOTS + ACTIVE_CORE_SLOTS;

export interface ShardTweenState {
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  t: number;
  dur: number;
  piece: string;
}

/** First unused active-core instance after the live falling cells are written. */
export function unusedActiveCoreStart(liveActiveCount: number): number {
  return LOCKED_CORE_SLOTS + Math.max(0, liveActiveCount);
}

/**
 * Falling shards only move down or sideways. A new spawn, including a
 * same-definition bag-boundary respawn, resets y toward the top of the well.
 */
export function shardRespawned(vis: ShardTweenState | undefined, piece: string, y: number): boolean {
  return !vis || vis.piece !== piece || y < vis.toY;
}

export function advanceShardTween(
  vis: ShardTweenState | undefined,
  x: number,
  y: number,
  dt: number,
  piece: string,
  reducedMotion: boolean,
): ShardTweenState {
  if (shardRespawned(vis, piece, y) || !vis) {
    vis = { x, y, fromX: x, fromY: y, toX: x, toY: y, t: 1, dur: 0.07, piece };
  }
  if (vis.toX !== x || vis.toY !== y) {
    vis.fromX = vis.x;
    vis.fromY = vis.y;
    vis.toX = x;
    vis.toY = y;
    vis.t = 0;
    const travel = Math.max(Math.abs(x - vis.fromX), Math.abs(y - vis.fromY), 1);
    vis.dur = Math.min(0.28, 0.07 * travel);
  }
  if (reducedMotion || dt > 0.25) {
    vis.x = x;
    vis.y = y;
    vis.t = 1;
    return vis;
  }
  vis.t = Math.min(1, vis.t + dt / vis.dur);
  const ease = 1 - (1 - vis.t) ** 3;
  vis.x = vis.fromX + (vis.toX - vis.fromX) * ease;
  vis.y = vis.fromY + (vis.toY - vis.fromY) * ease;
  return vis;
}
