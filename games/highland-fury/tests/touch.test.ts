import { describe, expect, it } from "vitest";
import {
  classifyHighlandTouchZone,
  detectTouchCapable,
  mapHighlandLook,
  mapHighlandStick,
} from "../src/ui/touch.ts";

describe("Highland Fury mobile touch helpers", () => {
  it("maps thumbstick deadzone to zero movement", () => {
    const center = mapHighlandStick(2, -3, 56);
    expect(center.forward).toBe(0);
    expect(center.strafe).toBe(0);
    expect(center.mag).toBe(0);
  });

  it("maps upward drag to positive forward and right drag to positive strafe", () => {
    const up = mapHighlandStick(0, -56, 56);
    expect(up.forward).toBeGreaterThan(0.9);
    expect(up.strafe).toBe(0);

    const right = mapHighlandStick(56, 0, 56);
    expect(right.strafe).toBeGreaterThan(0.9);
    expect(right.forward).toBe(0);
  });

  it("clamps oversized drags safely inside unit range", () => {
    const diag = mapHighlandStick(200, -200, 56);
    expect(diag.mag).toBeLessThanOrEqual(1.01);
    expect(Math.abs(diag.forward)).toBeLessThanOrEqual(1.01);
    expect(Math.abs(diag.strafe)).toBeLessThanOrEqual(1.01);
  });

  it("splits viewport into left movement zone and right look/brush zone", () => {
    expect(classifyHighlandTouchZone(120, 800)).toBe("left");
    expect(classifyHighlandTouchZone(600, 800)).toBe("right");
  });

  it("re-exports @demos/core touch capability detection cleanly", () => {
    expect(detectTouchCapable({ maxTouchPoints: 5, coarsePointer: true, hasTouchStart: true })).toBe(true);
    expect(detectTouchCapable({ maxTouchPoints: 0, coarsePointer: false, hasTouchStart: false })).toBe(false);
  });

  it("maps right-half touch drags smoothly to yaw and pitch without the maxStep clamp bug", () => {
    const turn = mapHighlandLook(100, -40, 1);
    expect(turn.yaw).toBeGreaterThan(0.4);
    expect(turn.pitch).toBeLessThan(-0.15);

    const fast = mapHighlandLook(60, 0, 2);
    const slow = mapHighlandLook(60, 0, 0.5);
    expect(fast.yaw).toBeGreaterThan(slow.yaw * 3.5);

    // Extreme single-event jumps are capped smoothly instead of snapping
    const spike = mapHighlandLook(800, 800, 1);
    const capped = mapHighlandLook(90, 90, 1);
    expect(spike.yaw).toBeCloseTo(capped.yaw, 5);
    expect(spike.pitch).toBeCloseTo(capped.pitch, 5);
  });
});
