import { describe, expect, it, vi } from "vitest";
import { detectTouchCapable } from "@demos/core";
import { GuidanceDirector } from "@demos/guidance";
import { Input, TOUCH_LOOK_BASE_RAD } from "../src/game/input.ts";
import { AEGIS_TOUCH_MECHANICS, type AegisTouchGuidanceCtx } from "../src/ui/guidance-registry.ts";
import { mapAegisLookStick, mapAegisStick, shortPromptLabel } from "../src/ui/touch.ts";

function fakeWindowAndDoc() {
  const winListeners = new Map<string, ((e: unknown) => void)[]>();
  const docListeners = new Map<string, ((e: unknown) => void)[]>();
  const canvasListeners = new Map<string, ((e: unknown) => void)[]>();
  const requestPointerLock = vi.fn();
  const exitPointerLock = vi.fn();

  const stubTarget = (store: Map<string, ((e: unknown) => void)[]>) => ({
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      store.set(type, [...(store.get(type) ?? []), fn]);
    },
    emit: (type: string, ev: unknown) => {
      for (const fn of store.get(type) ?? []) fn(ev);
    },
  });

  const win = { ...stubTarget(winListeners), innerWidth: 390, innerHeight: 844 };
  const doc = { ...stubTarget(docListeners), pointerLockElement: null, exitPointerLock };
  const canvas = { ...stubTarget(canvasListeners), requestPointerLock, setPointerCapture: vi.fn() };
  return { win, doc, canvas, requestPointerLock, exitPointerLock };
}

describe("Isle of Aegis touch controls", () => {
  it("maps virtual thumbstick offsets into analog walk/drive axes", () => {
    expect(mapAegisStick(0, 0, 54)).toEqual({ moveX: 0, moveY: 0, mag: 0 });
    expect(mapAegisStick(3, -3, 54)).toEqual({ moveX: 0, moveY: 0, mag: 0 });

    const fwd = mapAegisStick(0, -54, 54);
    expect(fwd.moveX).toBeCloseTo(0, 5);
    expect(fwd.moveY).toBeCloseTo(1, 5);
    expect(fwd.mag).toBeCloseTo(1, 5);

    const backRight = mapAegisStick(54, 54, 54);
    expect(backRight.moveX).toBeCloseTo(Math.SQRT1_2, 5);
    expect(backRight.moveY).toBeCloseTo(-Math.SQRT1_2, 5);
  });

  it("maps look-stick deflection to yaw/pitch rates with deadzone, curve, sensitivity, and pitch clamp", () => {
    expect(mapAegisLookStick(0, 0, 52, 1.6, false)).toEqual({ yawRate: 0, pitchRate: 0, mag: 0 });
    expect(mapAegisLookStick(4, -3, 52, 1.6, false).mag).toBe(0);

    const right = mapAegisLookStick(52, 0, 52, 1, false);
    expect(right.yawRate).toBeCloseTo(-1.43, 5);
    expect(TOUCH_LOOK_BASE_RAD).toBeCloseTo(0.0023, 6);
    expect(right.pitchRate).toBeCloseTo(0, 5);
    expect(right.mag).toBeCloseTo(1, 5);

    const half = mapAegisLookStick(26, 0, 52, 1, false);
    expect(Math.abs(half.yawRate)).toBeLessThan(Math.abs(right.yawRate) * 0.5);

    const faster = mapAegisLookStick(52, 0, 52, 2, false);
    expect(faster.yawRate).toBeCloseTo(right.yawRate * 2, 5);

    const up = mapAegisLookStick(0, -52, 52, 1, false);
    expect(up.pitchRate).toBeCloseTo(0.94, 5);
    const inverted = mapAegisLookStick(0, -52, 52, 1, true);
    expect(inverted.pitchRate).toBeCloseTo(-up.pitchRate, 5);

    expect(mapAegisLookStick(0, -52, 52, 1, false, 1.5).pitchRate).toBe(0);
    expect(mapAegisLookStick(0, 52, 52, 1, false, -1.5).pitchRate).toBe(0);
    expect(mapAegisLookStick(0, -52, 52, 1, false, 1.5).yawRate).toBeCloseTo(0, 5);
  });

  it("shortens contextual interact prompts cleanly for mobile buttons", () => {
    expect(shortPromptLabel("Hack relay")).toBe("HACK");
    expect(shortPromptLabel("Talk to Okafor")).toBe("TALK");
    expect(shortPromptLabel("Open crate")).toBe("OPEN");
    expect(shortPromptLabel("Drive Dune Rover")).toBe("DRIVE");
    expect(shortPromptLabel("Inspect panel")).toBe("USE");
  });

  it("bypasses pointer lock in touch mode and routes stick, auto-sprint, crouch, radian look, and canvas fallback", () => {
    const { win, doc, canvas, requestPointerLock } = fakeWindowAndDoc();
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("HTMLInputElement", class {});
    vi.stubGlobal("HTMLTextAreaElement", class {});
    vi.stubGlobal("HTMLSelectElement", class {});
    try {
      const input = new Input(canvas as unknown as HTMLCanvasElement);
      const modalityEvents: boolean[] = [];
      input.onModalityChange = (_, active) => modalityEvents.push(active);
      expect(detectTouchCapable({ coarsePointer: true, maxTouchPoints: 0, hasTouchStart: false })).toBe(true);

      input.enableTouch();
      input.engage();
      expect(input.touchMode).toBe(true);
      expect(requestPointerLock).not.toHaveBeenCalled();

      input.setTouchMove(0.2, 0.96, true);
      expect(input.moveX).toBeCloseTo(0.2, 5);
      expect(input.moveY).toBeCloseTo(0.96, 5);
      expect(input.touchAutoSprint).toBe(true);

      input.setTouchCrouch(true);
      expect(input.touchCrouch).toBe(true);

      input.addTouchLookRad(-0.25, 0.12);
      const tLook = input.takeTouchLook();
      expect(tLook.dYaw).toBeCloseTo(-0.25, 5);
      expect(tLook.dPitch).toBeCloseTo(0.12, 5);
      expect(input.takeTouchLook()).toEqual({ dYaw: 0, dPitch: 0 });

      // Canvas fallback touch drag turns immediately without pointer lock
      canvas.emit("pointerdown", { pointerType: "touch", pointerId: 7, clientX: 200, clientY: 300 });
      canvas.emit("pointermove", { pointerType: "touch", pointerId: 7, clientX: 240, clientY: 280 });
      const fallback = input.takeTouchLook();
      expect(fallback.dYaw).toBeLessThan(0);
      expect(fallback.dPitch).toBeGreaterThan(0);
      // Lost pointer capture unsticks the fallback drag cleanly
      canvas.emit("lostpointercapture", { pointerId: 7 });
      canvas.emit("pointermove", { pointerType: "touch", pointerId: 7, clientX: 300, clientY: 260 });
      expect(input.takeTouchLook()).toEqual({ dYaw: 0, dPitch: 0 });

      input.addTouchLook(20, -10, 1.5);
      const look = input.takeLook(1 / 60);
      expect(look.x).toBeCloseTo(30, 5);
      expect(look.y).toBeCloseTo(-15, 5);

      input.setTouchFire(true);
      input.setTouchAim(true);
      input.setTouchAction("sprint", true);
      input.tapTouchAction("reload");
      expect(input.fire).toBe(true);
      expect(input.aim).toBe(true);
      expect(input.held("sprint")).toBe(true);
      expect(input.take("reload")).toBe(true);

      // Physical key press switches out of touch mode automatically
      win.emit("keydown", { code: "KeyW", target: null, repeat: false, preventDefault: vi.fn() });
      expect(input.touchMode).toBe(false);
      expect(input.touchAutoSprint).toBe(false);
      expect(input.touchCrouch).toBe(false);
      expect(modalityEvents).toContain(false);

      input.disengage();
      expect(input.fire).toBe(false);
      expect(input.aim).toBe(false);
      expect(input.moveX).toBe(0);
      expect(input.moveY).toBe(0);
      input.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("registers all Aegis mobile touch controls in the @demos/guidance help codex", () => {
    const director = new GuidanceDirector<AegisTouchGuidanceCtx>({
      gameId: "aegis-island-touch-test",
      mechanics: AEGIS_TOUCH_MECHANICS,
      storage: null,
    });
    director.update({ touchActive: true, riding: false, hasInteractPrompt: false }, 0, false);
    const entries = director.getCodexEntries();
    expect(entries.length).toBeGreaterThanOrEqual(6);
    expect(entries.every((entry) => entry.status === "unlocked")).toBe(true);
    expect(entries.map((entry) => entry.mechanic.id)).toEqual(
      expect.arrayContaining(["touch-move-sprint", "touch-look", "touch-fire-ads", "touch-reload-swap", "touch-stance-use", "touch-vehicle", "ally-friendly-fire", "gore-toggle"]),
    );
  });
});
