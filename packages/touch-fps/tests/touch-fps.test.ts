import { describe, expect, it, vi } from "vitest";
import {
  InputModalityTracker,
  TouchFpsController,
  computeAimAssist,
  pickRadialSlice,
  radialSliceOffset,
  triggerHaptic,
} from "../src/index.ts";

describe("TouchFpsController", () => {
  it("spawns floating thumbstick at touch origin and applies deadzone + circular clamping", () => {
    const c = new TouchFpsController({ stickRadius: 50, deadzone: 0.16, curve: 1 });
    expect(c.startStick(1, 90, 620)).toBe(true);
    expect(c.getState().stickOrigin).toEqual({ x: 90, y: 620 });
    expect(c.getState().moveX).toBe(0);
    expect(c.getState().moveY).toBe(0);

    // Inside deadzone (5px / 50px = 0.10 < 0.16)
    c.moveStick(1, 95, 620);
    expect(c.getState().moveX).toBe(0);
    expect(c.getState().moveY).toBe(0);
    expect(c.getState().stickMag).toBe(0);

    // Full right
    c.moveStick(1, 180, 620);
    expect(c.getState().moveX).toBeCloseTo(1, 4);
    expect(c.getState().moveY).toBeCloseTo(0, 4);
    expect(c.getState().stickOffset.x).toBeCloseTo(50, 4);
    expect(c.getState().autoSprint).toBe(false);

    // Second pointer cannot hijack the active stick
    expect(c.startStick(2, 50, 500)).toBe(false);
    expect(c.moveStick(2, 50, 400)).toBe(false);
    expect(c.endStick(2)).toBe(false);
    expect(c.getState().stickActive).toBe(true);

    // Push full forward -> triggers auto-sprint
    c.moveStick(1, 90, 560);
    expect(c.getState().moveY).toBeCloseTo(1, 4);
    expect(c.getState().autoSprint).toBe(true);

    // Strafe heavily while pushing forward -> no auto-sprint
    c.moveStick(1, 140, 590);
    expect(c.getState().autoSprint).toBe(false);

    // Clamps origin inside bounds when provided
    c.endStick(1);
    expect(c.getState().stickActive).toBe(false);
    expect(c.getState().autoSprint).toBe(false);
    c.startStick(3, 5, 830, { minX: 48, maxX: 160, minY: 500, maxY: 760 });
    expect(c.getState().stickOrigin).toEqual({ x: 48, y: 760 });
  });

  it("turns smoothly with sensitivity, vertical scale, invert-Y, and spike clamping", () => {
    const c = new TouchFpsController({
      sensitivity: 2,
      verticalScale: 0.5,
      invertY: false,
      lookBaseRadPerPx: 0.005,
      acceleration: 0,
      smoothing: 0,
      maxLookStep: 100,
    });
    expect(c.startLook(10, 200, 400)).toBe(true);
    // Drag right 40px, up 20px
    c.moveLook(10, 240, 380);
    const first = c.consumeLook(1 / 60);
    expect(first.dYaw).toBeCloseTo(-40 * 0.005 * 2, 5);
    expect(first.dPitch).toBeCloseTo(20 * 0.005 * 2 * 0.5, 5);
    expect(first.active).toBe(true);

    // Invert-Y flips pitch sign
    c.updateConfig({ invertY: true });
    c.moveLook(10, 240, 360);
    const inv = c.consumeLook(1 / 60);
    expect(inv.dPitch).toBeCloseTo(-20 * 0.005 * 2 * 0.5, 5);

    // Huge jump clamped to maxLookStep
    c.moveLook(10, 2000, 360);
    const clamped = c.consumeLook(1 / 60);
    expect(clamped.dYaw).toBeCloseTo(-100 * 0.005 * 2, 5);
  });

  it("routes simultaneous stick, look, and fire-drag independently by pointer ID", () => {
    const c = new TouchFpsController({ smoothing: 0, acceleration: 0 });
    c.startStick(1, 80, 650);
    c.startLook(2, 280, 400);
    c.startFire(3, 330, 700);
    c.startButton("jump", 4);

    c.moveStick(1, 80, 595); // forward
    c.moveLook(2, 310, 390); // right + up
    c.moveFire(3, 345, 705); // right + down while firing

    const s = c.getState();
    expect(s.stickActive).toBe(true);
    expect(s.moveY).toBeGreaterThan(0.9);
    expect(s.autoSprint).toBe(true);
    expect(s.lookActive).toBe(true);
    expect(s.firing).toBe(true);
    expect(s.heldButtons).toEqual(["jump"]);

    // Both look and fire-drag contributed to look delta
    const look = c.consumeLook(1 / 60);
    expect(look.dYaw).toBeLessThan(0);

    // Ending fire must not stop stick or look
    c.endFire(3);
    expect(c.getState().firing).toBe(false);
    expect(c.getState().stickActive).toBe(true);
    expect(c.getState().lookActive).toBe(true);

    // Lost pointer capture unsticks whichever channel owned that ID
    expect(c.releasePointer(2)).toBe(true);
    expect(c.getState().lookActive).toBe(false);
    expect(c.getState().stickActive).toBe(true);

    c.releaseAll();
    expect(c.getState().stickActive).toBe(false);
    expect(c.getState().heldButtons).toEqual([]);
  });

  it("overrides vehicle stick throttle when brake or throttle pedals are held", () => {
    const c = new TouchFpsController();
    c.startStick(1, 80, 300);
    c.moveStick(1, 120, 290); // steer right + slight forward
    expect(c.getState().driveThrottle).toBeGreaterThan(0);

    c.startPedal("throttle", 2);
    expect(c.getState().driveThrottle).toBe(1);

    c.startPedal("brake", 3);
    expect(c.getState().driveThrottle).toBe(0);

    c.endPedal("throttle", 2);
    expect(c.getState().driveThrottle).toBe(-1);

    c.releasePointer(3);
    expect(c.getState().driveThrottle).toBeCloseTo(c.getState().moveY, 5);
  });
});

describe("pickRadialSlice", () => {
  it("returns -1 inside deadzone and picks clockwise slices from top", () => {
    expect(pickRadialSlice(4, 4, 4, 22)).toBe(-1);
    expect(pickRadialSlice(0, -40, 4)).toBe(0); // top
    expect(pickRadialSlice(40, 0, 4)).toBe(1); // right
    expect(pickRadialSlice(0, 40, 4)).toBe(2); // bottom
    expect(pickRadialSlice(-40, 0, 4)).toBe(3); // left

    const top = radialSliceOffset(0, 4, 60);
    expect(top.x).toBeCloseTo(0, 5);
    expect(top.y).toBeCloseTo(-60, 5);
  });
});

describe("computeAimAssist", () => {
  it("slows aim and applies gentle magnetism only when active and enabled", () => {
    const target = { angleOff: 0.03, angularRadius: 0.02, distance: 30, yawDelta: -0.02, pitchDelta: 0.01 };

    const off = computeAimAssist([target], { strength: 0, activeInput: true, dragRad: 0.01 });
    expect(off).toEqual({ slowdown: 1, yawPull: 0, pitchPull: 0 });

    const idle = computeAimAssist([target], { strength: 0.8, activeInput: false, dragRad: 0 });
    expect(idle.slowdown).toBeLessThan(1);
    expect(idle.yawPull).toBe(0);
    expect(idle.pitchPull).toBe(0);

    const active = computeAimAssist([target], { strength: 0.8, activeInput: true, dragRad: 0.02 });
    expect(active.slowdown).toBeLessThan(1);
    expect(active.yawPull).toBeLessThan(0);
    expect(active.pitchPull).toBeGreaterThan(0);
  });
});

describe("InputModalityTracker & haptics", () => {
  it("auto-shows on touch and hides on physical keyboard, mouse, or gamepad", () => {
    const events: boolean[] = [];
    const tracker = new InputModalityTracker({
      initialTouch: false,
      touchMouseGuardMs: 700,
      mouseMoveThresholdPx: 6,
      onChange: (_, touch) => events.push(touch),
    });

    expect(tracker.touchActive).toBe(false);
    tracker.onTouch(1000);
    expect(tracker.touchActive).toBe(true);

    // Synthesized mouse within guard window is ignored
    expect(tracker.onMouse(1200, 30)).toBe(false);
    expect(tracker.touchActive).toBe(true);

    // Tiny mouse jitter after guard is ignored
    expect(tracker.onMouse(2000, 2)).toBe(false);
    expect(tracker.touchActive).toBe(true);

    // Real mouse move hides touch UI
    expect(tracker.onMouse(2000, 12)).toBe(true);
    expect(tracker.touchActive).toBe(false);

    tracker.onTouch(3000);
    expect(tracker.touchActive).toBe(true);
    tracker.onKeyboard();
    expect(tracker.touchActive).toBe(false);

    tracker.onTouch(4000);
    tracker.onGamepad();
    expect(tracker.touchActive).toBe(false);

    expect(events).toEqual([true, false, true, false, true, false]);
  });

  it("handles navigator.vibrate safely when missing or disabled", () => {
    expect(triggerHaptic(10, false)).toBe(false);
    expect(triggerHaptic(10, true)).toBe(false);
    const vibrate = vi.fn(() => true);
    vi.stubGlobal("navigator", { vibrate });
    try {
      expect(triggerHaptic(12, true)).toBe(true);
      expect(vibrate).toHaveBeenCalledWith(12);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
