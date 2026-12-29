import { describe, expect, it } from "vitest";
import {
  ACTIVE_CORE_SLOTS,
  advanceShardTween,
  CORE_INSTANCE_COUNT,
  LOCKED_CORE_SLOTS,
  unusedActiveCoreStart,
} from "../src/render/shard-motion.ts";

describe("unused emissive cores", () => {
  it("hides leftover active cores from the live falling-cell count", () => {
    const liveActiveCount = 3;
    const start = unusedActiveCoreStart(liveActiveCount);
    expect(start).toBe(LOCKED_CORE_SLOTS + liveActiveCount);
    expect(start).toBeLessThan(CORE_INSTANCE_COUNT);
    expect(CORE_INSTANCE_COUNT - start).toBe(ACTIVE_CORE_SLOTS - liveActiveCount);
  });

  it("does not treat the padded shard capacity as the live active count", () => {
    const liveActiveCount = 4;
    const paddedCount = ACTIVE_CORE_SLOTS;
    expect(unusedActiveCoreStart(liveActiveCount)).toBe(LOCKED_CORE_SLOTS + liveActiveCount);
    expect(unusedActiveCoreStart(paddedCount)).toBe(CORE_INSTANCE_COUNT);
    expect(unusedActiveCoreStart(liveActiveCount)).not.toBe(unusedActiveCoreStart(paddedCount));
  });
});

describe("shard tween respawn", () => {
  it("interpolates a downward fall of the same shard", () => {
    let vis = advanceShardTween(undefined, 3, 2, 0.016, "spark", false);
    vis = advanceShardTween(vis, 3, 3, 0.016, "spark", false);
    expect(vis.toY).toBe(3);
    expect(vis.y).toBeGreaterThan(2);
    expect(vis.y).toBeLessThan(3);
    expect(vis.t).toBeLessThan(1);
  });

  it("resets when a same-definition shard respawns at the top of the well", () => {
    let vis = advanceShardTween(undefined, 3, 12, 0.016, "spark", false);
    vis = advanceShardTween(vis, 3, 13, 0.08, "spark", false);
    vis = advanceShardTween(vis, 3, -1, 0.016, "spark", false);
    expect(vis.x).toBe(3);
    expect(vis.y).toBe(-1);
    expect(vis.fromY).toBe(-1);
    expect(vis.toY).toBe(-1);
    expect(vis.t).toBe(1);
  });
});
