import { describe, expect, it } from "vitest";
import { detectTouchCapable, mapThumbstick, mapTouchLook, probeTouchEnvironment, splitTouchZone } from "../src/index.ts";

describe("touch helpers", () => {
  it("detects touch capability across coarse pointer and touch points", () => {
    expect(detectTouchCapable({ coarsePointer: false, maxTouchPoints: 0, hasTouchStart: false })).toBe(false);
    expect(detectTouchCapable({ coarsePointer: true, maxTouchPoints: 0, hasTouchStart: false })).toBe(true);
    expect(detectTouchCapable({ coarsePointer: false, anyCoarsePointer: true, maxTouchPoints: 0, hasTouchStart: false })).toBe(true);
    expect(detectTouchCapable({ coarsePointer: false, maxTouchPoints: 5, hasTouchStart: false })).toBe(true);
    expect(detectTouchCapable({ coarsePointer: false, maxTouchPoints: 0, hasTouchStart: true })).toBe(true);
    expect(probeTouchEnvironment()).toBe(false);
  });

  it("maps virtual thumbstick with deadzone and circular clamping", () => {
    expect(mapThumbstick(0, 0, 60)).toEqual({ x: 0, y: 0, mag: 0 });
    expect(mapThumbstick(4, -4, 60, 0.14)).toEqual({ x: 0, y: 0, mag: 0 });

    const right = mapThumbstick(120, 0, 60, 0.14, 1);
    expect(right.x).toBeCloseTo(1, 5);
    expect(right.y).toBeCloseTo(0, 5);
    expect(right.mag).toBeCloseTo(1, 5);

    const diag = mapThumbstick(60, -60, 60, 0.1, 1);
    expect(Math.hypot(diag.x, diag.y)).toBeCloseTo(1, 5);
    expect(diag.x).toBeCloseTo(Math.SQRT1_2, 5);
    expect(diag.y).toBeCloseTo(-Math.SQRT1_2, 5);

    const mid = mapThumbstick(30, 0, 60, 0.2, 1);
    expect(mid.x).toBeCloseTo(0.375, 5);
  });

  it("clamps touch-look deltas against spikes and non-finite inputs", () => {
    expect(mapTouchLook(10, -8, 1.5)).toEqual({ x: 15, y: -12 });
    expect(mapTouchLook(500, -400, 1, 120)).toEqual({ x: 120, y: -120 });
    expect(mapTouchLook(Number.NaN, 12)).toEqual({ x: 0, y: 0 });
  });

  it("splits viewport cleanly into left and right touch zones", () => {
    expect(splitTouchZone(100, 400)).toBe("left");
    expect(splitTouchZone(250, 400)).toBe("right");
    expect(splitTouchZone(0, 0)).toBe("right");
  });
});
