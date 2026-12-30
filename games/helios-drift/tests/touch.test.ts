import { describe, expect, it, vi } from "vitest";
import { detectTouchCapable } from "@demos/core";
import { Input } from "../src/app/input.ts";
import { Controls } from "../src/game/controls.ts";
import { mapHeliosStick } from "../src/ui/touch.ts";

function fakeEnv() {
  const store = () => {
    const map = new Map<string, ((e: unknown) => void)[]>();
    return {
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        map.set(type, [...(map.get(type) ?? []), fn]);
      },
    };
  };
  const requestPointerLock = vi.fn();
  const exitPointerLock = vi.fn();
  const win = { ...store(), innerWidth: 390, innerHeight: 844 };
  const doc = { ...store(), pointerLockElement: null, exitPointerLock };
  const canvas = { ...store(), requestPointerLock } as unknown as HTMLCanvasElement;
  return { win, doc, canvas, requestPointerLock };
}

describe("Helios Drift touch controls", () => {
  it("maps virtual thumbstick to analog Controls axes across flight, walking, and rover", () => {
    expect(mapHeliosStick(0, 0, 54)).toEqual({ stickX: 0, stickY: 0, mag: 0 });
    expect(mapHeliosStick(4, -3, 54)).toEqual({ stickX: 0, stickY: 0, mag: 0 });

    const upRight = mapHeliosStick(54, -54, 54);
    expect(upRight.stickX).toBeCloseTo(Math.SQRT1_2, 5);
    expect(upRight.stickY).toBeCloseTo(Math.SQRT1_2, 5);

    const c = new Controls();
    c.setStick(0.5, 0.8);
    expect(c.axis("left", "right")).toBeCloseTo(0.5, 5);
    expect(c.axis("right", "left")).toBeCloseTo(-0.5, 5);
    expect(c.axis("back", "forward")).toBeCloseTo(0.8, 5);
    expect(c.axis("forward", "back")).toBeCloseTo(-0.8, 5);

    c.press("forward");
    expect(c.axis("back", "forward")).toBe(1);
    c.release();
    expect(c.axis("left", "right")).toBe(0);
    expect(c.axis("back", "forward")).toBe(0);
  });

  it("bypasses pointer lock on coarse-pointer touch devices and routes drag-to-steer and buttons", () => {
    const { win, doc, canvas, requestPointerLock } = fakeEnv();
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    try {
      expect(detectTouchCapable({ coarsePointer: true, maxTouchPoints: 5, hasTouchStart: true })).toBe(true);
      const controls = new Controls();
      const input = new Input(canvas);
      input.attach(controls);
      input.enableTouch();
      input.engage();

      expect(input.touchMode).toBe(true);
      expect(requestPointerLock).not.toHaveBeenCalled();

      input.setTouchStick(-0.4, 0.75);
      expect(controls.axis("left", "right")).toBeCloseTo(-0.4, 5);
      expect(controls.axis("back", "forward")).toBeCloseTo(0.75, 5);

      input.addTouchLook(40, -20, 1.5);
      const look = controls.look();
      expect(look.x).toBeGreaterThan(0.1);
      expect(look.y).toBeLessThan(-0.05);

      input.setTouchFire(true);
      input.setTouchAction("boost", true);
      input.tapTouchAction("land");
      expect(controls.fire).toBe(true);
      expect(controls.held("boost")).toBe(true);
      expect(controls.take("land")).toBe(true);
      expect(controls.held("land")).toBe(false);

      input.disengage();
      expect(controls.fire).toBe(false);
      expect(controls.held("boost")).toBe(false);
      expect(controls.stickX).toBe(0);
      expect(controls.stickY).toBe(0);
      input.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not enter touch mode when menus only clear touch holds", () => {
    const { win, doc, canvas, requestPointerLock } = fakeEnv();
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("navigator", { maxTouchPoints: 0 });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    try {
      const controls = new Controls();
      const input = new Input(canvas);
      input.attach(controls);
      input.setTouchFire(false);
      input.setTouchAction("boost", false);
      input.setTouchStick(0, 0);
      expect(input.touchMode).toBe(false);
      input.engage();
      expect(requestPointerLock).toHaveBeenCalled();
      input.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
