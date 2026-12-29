import { clamp, mapTouchLook, probeTouchEnvironment } from "@demos/core";
import { InputModalityTracker, hasActiveGamepadInput, type InputModality } from "@demos/touch-fps";
import { ACTIONS, type Action } from "../content/keys.ts";
import type { Settings } from "../content/settings/index.ts";

export type { Action };

/** Milliseconds after a touch event during which synthesized mouse events are ignored. */
const TOUCH_MOUSE_GUARD_MS = 750;
/** Default radian turn per pixel for canvas-fallback touch drag before touchSensitivity. */
const CANVAS_TOUCH_BASE_RAD = 0.0042;

/**
 * Keyboard, mouse, gamepad-detection and touch. Pointer lock is preferred on desktop; on touch
 * devices or when an embedded browser refuses pointer lock, looking works smoothly without lock.
 */
export class Input {
  fire = false;
  aim = false;
  lookX = 0;
  lookY = 0;
  /** Analog virtual thumbstick movement: -1 left .. +1 right. */
  moveX = 0;
  /** Analog virtual thumbstick movement: -1 back .. +1 forward. */
  moveY = 0;
  /** True while the floating thumbstick is pushed fully forward past the sprint threshold. */
  touchAutoSprint = false;
  /** True while the on-screen crouch toggle is engaged. */
  touchCrouch = false;
  wheel = 0;
  /** True while the game, not a menu, owns the mouse or touch pads. */
  engaged = false;
  locked = false;
  /** True on coarse-pointer / touchscreen devices where pointer lock is bypassed. */
  touchMode = probeTouchEnvironment();
  /** Set when the browser refused pointer lock at least once. */
  unlockedMode = false;
  onLockLost: () => void = () => undefined;
  onKey: (action: Action) => boolean = () => false;
  onModalityChange: (modality: InputModality, touchActive: boolean) => void = () => undefined;
  private readonly down = new Set<Action>();
  private readonly pressed = new Set<Action>();
  private readonly canvas: HTMLCanvasElement;
  private readonly abort = new AbortController();
  private readonly modality: InputModalityTracker;
  private edgeX = 0;
  private edgeY = 0;
  private lastX: number | null = null;
  private lastY = 0;
  private touchYaw = 0;
  private touchPitch = 0;
  private canvasTouchId: number | null = null;
  private canvasTouchLast = { x: 0, y: 0 };
  private touchSens = 1.6;
  private touchInvertY = false;
  private codes = new Map<string, Action[]>();
  private readonly latched = new Set<Action>();
  private latching: Record<"aim" | "sprint" | "crouch", boolean> = { aim: false, sprint: false, crouch: false };
  private buttons: readonly [fire: number, aim: number] = [0, 2];
  private wheelSign = 1;
  private edgeSpeed = 1;
  private smooth = 0;
  private carryX = 0;
  private carryY = 0;
  private capture: ((code: string) => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.modality = new InputModalityTracker({
      initialTouch: this.touchMode,
      touchMouseGuardMs: TOUCH_MOUSE_GUARD_MS,
      mouseMoveThresholdPx: 6,
      onChange: (m, touchActive) => {
        this.touchMode = touchActive;
        if (!touchActive) {
          this.touchAutoSprint = false;
          this.touchCrouch = false;
          this.moveX = this.moveY = 0;
          this.touchYaw = this.touchPitch = 0;
        }
        this.onModalityChange(m, touchActive);
      },
    });
    const o = { signal: this.abort.signal };
    window.addEventListener("keydown", (e) => {
      if (this.capture) {
        e.preventDefault();
        e.stopPropagation();
        const f = this.capture;
        this.capture = null;
        f(e.code);
        return;
      }
      // Physical key presses switch back to desktop mode and hide touch controls.
      this.modality.onKeyboard();
      const typing =
        (e.target instanceof HTMLInputElement && !["range", "checkbox"].includes(e.target.type)) ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement;
      const acts = this.codes.get(e.code);
      if (!acts || (typing && e.code !== "Escape")) return;
      if (e.repeat) {
        if (this.engaged) e.preventDefault();
        return;
      }
      // Menus see the key first; if they use it, the game does not.
      if (acts.some((a) => this.onKey(a))) {
        e.preventDefault();
        return;
      }
      if (!this.engaged) return;
      e.preventDefault();
      for (const a of acts) this.press(a);
    }, o);
    window.addEventListener("keyup", (e) => {
      for (const a of this.codes.get(e.code) ?? []) this.down.delete(a);
    }, o);
    window.addEventListener("blur", () => this.release(), o);
    window.addEventListener("touchstart", () => this.enableTouch(), { ...o, passive: true });
    window.addEventListener("gamepadconnected", () => {
      if (hasActiveGamepadInput()) this.modality.onGamepad();
    }, o);

    // Fallback direct touch-drag on the canvas so even the very first drag turns immediately.
    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      this.enableTouch();
      if (!this.engaged || this.canvasTouchId !== null) return;
      this.canvasTouchId = e.pointerId;
      this.canvasTouchLast = { x: e.clientX, y: e.clientY };
      try {
        canvas.setPointerCapture?.(e.pointerId);
      } catch {
        // Synthetic or transient pointers can throw NotFoundError on mobile browsers.
      }
    }, o);
    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "touch" || e.pointerId !== this.canvasTouchId) return;
      if (!this.engaged) return;
      const clamped = mapTouchLook(e.clientX - this.canvasTouchLast.x, e.clientY - this.canvasTouchLast.y, 1, 140);
      this.canvasTouchLast = { x: e.clientX, y: e.clientY };
      const rad = CANVAS_TOUCH_BASE_RAD * this.touchSens;
      const signY = this.touchInvertY ? -1 : 1;
      this.addTouchLookRad(-clamped.x * rad, -clamped.y * rad * 0.85 * signY);
    }, o);
    const endCanvasTouch = (e: PointerEvent) => {
      if (e.pointerId === this.canvasTouchId) this.canvasTouchId = null;
    };
    canvas.addEventListener("pointerup", endCanvasTouch, o);
    canvas.addEventListener("pointercancel", endCanvasTouch, o);
    canvas.addEventListener("lostpointercapture", endCanvasTouch, o);

    canvas.addEventListener("mousedown", (e) => {
      if (!this.engaged || this.ignoringMouse()) return;
      // Only a real pointer move or non-guarded click exits touch mode; never lock on stale mobile taps.
      if (this.touchMode) return;
      if (!this.locked) this.lock();
      if (e.button === this.buttons[0]) this.fire = true;
      if (e.button === this.buttons[1]) this.aim = this.latching.aim ? !this.aim : true;
    }, o);
    window.addEventListener("mouseup", (e) => {
      if (this.ignoringMouse()) return;
      if (e.button === this.buttons[0]) this.fire = false;
      if (e.button === this.buttons[1] && !this.latching.aim) this.aim = false;
    }, o);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    window.addEventListener("mousemove", (e) => {
      if (this.ignoringMouse()) return;
      const caps = (e as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } }).sourceCapabilities;
      if (caps?.firesTouchEvents) return;
      const travel = this.lastX === null ? Math.hypot(e.movementX ?? 0, e.movementY ?? 0) : Math.hypot(e.clientX - this.lastX, e.clientY - this.lastY);
      if (this.engaged) this.modality.onMouse(nowMs(), travel);
      if (!this.engaged) return;
      if (this.locked) {
        // Some browsers emit a single huge delta right after locking.
        if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) {
          this.lookX += e.movementX;
          this.lookY += e.movementY;
        }
        return;
      }
      if (this.lastX !== null) {
        this.lookX += e.clientX - this.lastX;
        this.lookY += e.clientY - this.lastY;
      }
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      this.edgeX = Math.abs(nx) > 0.82 ? (nx - Math.sign(nx) * 0.82) * 5.5 : 0;
      this.edgeY = Math.abs(ny) > 0.86 ? (ny - Math.sign(ny) * 0.86) * 4 : 0;
    }, o);
    document.addEventListener("mouseleave", () => {
      this.lastX = null;
      this.edgeX = this.edgeY = 0;
    }, o);
    canvas.addEventListener("wheel", (e) => {
      if (!this.engaged) return;
      e.preventDefault();
      this.wheel += Math.sign(e.deltaY) * this.wheelSign;
    }, { ...o, passive: false });
    document.addEventListener("pointerlockchange", () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.unlockedMode = false;
      // The browser grants the lock late, so a menu may have opened since it was asked for.
      if (this.locked && !this.engaged) document.exitPointerLock();
      if (was && !this.locked && this.engaged && !this.touchMode) this.onLockLost();
    }, o);
    document.addEventListener("pointerlockerror", () => (this.unlockedMode = true), o);
  }

  private ignoringMouse(): boolean {
    return this.modality.shouldIgnoreMouse(nowMs());
  }

  /** Switches into touch mode and bypasses pointer lock cleanly. */
  enableTouch(): void {
    this.touchMode = true;
    this.modality.onTouch(nowMs());
    this.lastX = null;
    this.edgeX = this.edgeY = 0;
    if (this.locked && typeof document !== "undefined") document.exitPointerLock();
  }

  /** Polls connected gamepads so pressing a pad hides on-screen touch controls. */
  pollGamepad(): void {
    if (this.touchMode && hasActiveGamepadInput()) this.modality.onGamepad();
  }

  /** Sets the virtual movement thumbstick vector (-1..1 right+, forward+). */
  setTouchMove(x: number, y: number, autoSprint = false): void {
    this.enableTouch();
    this.moveX = clamp(x, -1, 1);
    this.moveY = clamp(y, -1, 1);
    this.touchAutoSprint = autoSprint;
  }

  /** Sets the on-screen crouch toggle state. */
  setTouchCrouch(on: boolean): void {
    this.enableTouch();
    this.touchCrouch = on && this.engaged;
  }

  /** Feeds pre-scaled touch look deltas (radians) directly to the camera pipeline. */
  addTouchLookRad(dYaw: number, dPitch: number): void {
    this.enableTouch();
    if (!this.engaged) return;
    if (!Number.isFinite(dYaw) || !Number.isFinite(dPitch)) return;
    this.touchYaw += dYaw;
    this.touchPitch += dPitch;
  }

  /** Feeds a touch drag delta in pixels into the look pipeline (kept for backwards compatibility). */
  addTouchLook(dx: number, dy: number, scale = 1.65): void {
    this.enableTouch();
    if (!this.engaged) return;
    const d = mapTouchLook(dx, dy, scale);
    this.lookX += d.x;
    this.lookY += d.y;
  }

  /** Consumes accumulated touch radian deltas since the last call. */
  takeTouchLook(): { dYaw: number; dPitch: number } {
    const out = { dYaw: this.touchYaw, dPitch: this.touchPitch };
    this.touchYaw = 0;
    this.touchPitch = 0;
    return out;
  }

  setTouchFire(on: boolean): void {
    this.enableTouch();
    this.fire = on && this.engaged;
  }

  setTouchAim(on: boolean): void {
    this.enableTouch();
    this.aim = on && this.engaged;
  }

  setTouchAction(a: Action, on: boolean): void {
    this.enableTouch();
    if (!this.engaged) return;
    if (on) {
      this.down.add(a);
      this.pressed.add(a);
    } else {
      this.down.delete(a);
      this.latched.delete(a);
    }
  }

  tapTouchAction(a: Action): void {
    this.enableTouch();
    if (this.onKey(a)) return;
    if (!this.engaged) return;
    this.pressed.add(a);
  }

  cycleTouchWeapon(delta: number): void {
    this.enableTouch();
    if (!this.engaged) return;
    this.wheel += Math.sign(delta);
  }

  /** Applies bindings and the hold-or-press choices. */
  configure(s: Settings): void {
    this.codes = new Map();
    for (const a of ACTIONS) for (const c of s.keys[a]) if (c) this.codes.set(c, [...(this.codes.get(c) ?? []), a]);
    this.latching = { aim: s.toggleAim, sprint: s.toggleSprint, crouch: s.toggleCrouch };
    this.latched.clear();
    this.buttons = s.swapButtons ? [2, 0] : [0, 2];
    this.wheelSign = s.invertWheel ? -1 : 1;
    this.edgeSpeed = s.edgeTurn;
    this.smooth = s.smoothing;
    this.touchSens = s.touchSensitivity;
    this.touchInvertY = s.touchInvertY;
  }

  /** Hands the next key press to `f` instead of the game. Pass null to give up waiting. */
  captureKey(f: ((code: string) => void) | null): void {
    this.capture = f;
  }

  private press(a: Action): void {
    if ((a === "sprint" || a === "crouch") && this.latching[a]) {
      if (!this.latched.delete(a)) this.latched.add(a);
    } else this.down.add(a);
    this.pressed.add(a);
  }

  private lock(): void {
    if (this.touchMode) return;
    try {
      const r = this.canvas.requestPointerLock() as Promise<void> | undefined;
      r?.catch(() => (this.unlockedMode = true));
    } catch {
      this.unlockedMode = true;
    }
  }

  engage(): void {
    this.engaged = true;
    this.lastX = null;
    this.edgeX = this.edgeY = 0;
    if (!this.locked && !this.touchMode) this.lock();
  }

  disengage(): void {
    this.engaged = false;
    this.release();
    if (this.locked) document.exitPointerLock();
  }

  private release(): void {
    this.down.clear();
    this.latched.clear();
    this.pressed.clear();
    this.fire = this.aim = false;
    this.moveX = this.moveY = 0;
    this.touchAutoSprint = false;
    this.touchCrouch = false;
    this.touchYaw = this.touchPitch = 0;
    this.canvasTouchId = null;
    this.lookX = this.lookY = this.carryX = this.carryY = this.wheel = 0;
  }

  held(a: Action): boolean {
    return this.down.has(a) || this.latched.has(a);
  }

  /** True once per key press. */
  take(a: Action): boolean {
    return this.pressed.delete(a);
  }

  /** Mouse or pixel-based touch travel since the last call, in pixels. */
  takeLook(dt: number): { x: number; y: number } {
    const edge = this.engaged && !this.locked && !this.touchMode ? 900 * this.edgeSpeed * dt : 0;
    this.carryX += this.lookX + this.edgeX * edge;
    this.carryY += this.lookY + this.edgeY * edge;
    this.lookX = this.lookY = 0;
    const k = this.smooth > 0 ? 1 - Math.exp((-dt * 60 * (1 - this.smooth)) / (0.4 + this.smooth)) : 1;
    const r = { x: this.carryX * k, y: this.carryY * k };
    this.carryX -= r.x;
    this.carryY -= r.y;
    return r;
  }

  takeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  endFrame(): void {
    this.pressed.clear();
  }

  /** Used by the QA hooks to drive the game without real devices. */
  simulate(a: Action, on: boolean): void {
    if (on) this.press(a);
    else this.down.delete(a);
  }

  dispose(): void {
    this.abort.abort();
    if (this.locked) document.exitPointerLock();
  }
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}
