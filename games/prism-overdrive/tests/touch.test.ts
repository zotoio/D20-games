import { describe, expect, it, vi } from "vitest";
import { detectTouchCapable } from "@demos/core";
import type { Hand } from "../src/app/hand.ts";
import { Input } from "../src/app/input.ts";
import type { Controls } from "../src/game/craft.ts";
import { mapPrismSteer } from "../src/ui/touch.ts";

function fakeEnv() {
  const map = new Map<string, ((e: unknown) => void)[]>();
  const win = {
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      map.set(type, [...(map.get(type) ?? []), fn]);
    },
  };
  const nav = { getGamepads: () => [] };
  return { win, nav };
}

function emptyControls(): Controls {
  return { steer: 0, throttle: 0, brake: 0, drift: false, overdrive: false, fire: false, push: false, missile: false };
}

describe("Prism Overdrive touch controls", () => {
  it("maps virtual flight/steer thumbstick with deadzone and smooth clamping", () => {
    expect(mapPrismSteer(0, 0, 58)).toEqual({ steer: 0, mag: 0 });
    expect(mapPrismSteer(3, 0, 58)).toEqual({ steer: 0, mag: 0 });

    const right = mapPrismSteer(80, 0, 58);
    expect(right.steer).toBeCloseTo(1, 5);
    expect(right.mag).toBeCloseTo(1, 5);

    const left = mapPrismSteer(-58, 0, 58);
    expect(left.steer).toBeCloseTo(-1, 5);
    expect(left.mag).toBeCloseTo(1, 5);
  });

  it("auto-accelerates in touch mode, cuts throttle while braking, and routes drift/overdrive/powers", () => {
    const { win, nav } = fakeEnv();
    vi.stubGlobal("window", win);
    vi.stubGlobal("navigator", nav);
    try {
      expect(detectTouchCapable({ coarsePointer: true, maxTouchPoints: 2, hasTouchStart: true })).toBe(true);
      const hand = { on: false, steer: 0, drift: false, overdrive: false } as unknown as Hand;
      const input = new Input(hand);
      input.driving = true;
      input.enableTouch();

      const out = emptyControls();
      input.setTouchSteer(-0.75);
      input.setTouchDrift(true);
      input.setTouchFire(true);
      input.tapTouch("overdrive");
      input.tapTouch("push");
      input.read(out, 1 / 60);

      expect(out.steer).toBeCloseTo(-0.75, 5);
      expect(out.throttle).toBe(1);
      expect(out.brake).toBe(0);
      expect(out.drift).toBe(true);
      expect(out.fire).toBe(true);
      expect(out.overdrive).toBe(true);
      expect(out.push).toBe(true);
      expect(out.missile).toBe(false);

      // Braking pauses auto-accelerate cleanly
      const braked = emptyControls();
      input.setTouchBrake(true);
      input.setTouchDrift(false);
      input.read(braked, 1 / 60);
      expect(braked.brake).toBe(1);
      expect(braked.throttle).toBe(0);
      expect(braked.drift).toBe(false);
      expect(braked.overdrive).toBe(false);

      // Release clears transient holds while preserving touchActive
      input.release();
      const settled = emptyControls();
      input.read(settled, 1 / 60);
      expect(input.touchActive).toBe(true);
      expect(settled.steer).toBe(0);
      expect(settled.brake).toBe(0);
      expect(settled.throttle).toBe(1);
      expect(settled.fire).toBe(false);

      input.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not enable auto-throttle when leaving a race only clears touch holds", () => {
    const { win, nav } = fakeEnv();
    vi.stubGlobal("window", win);
    vi.stubGlobal("navigator", { ...nav, maxTouchPoints: 0 });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    try {
      const hand = { on: false, steer: 0, drift: false, overdrive: false } as unknown as Hand;
      const input = new Input(hand);
      input.driving = true;
      input.setTouchBrake(false);
      input.setTouchSteer(0);
      input.setTouchDrift(false);
      input.setTouchFire(false);
      const out = emptyControls();
      input.read(out, 1 / 60);
      expect(input.touchActive).toBe(false);
      expect(out.throttle).toBe(0);
      input.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
