import { mapTouchLook, probeTouchEnvironment } from "@demos/core";
import { ACTIONS, KEYS, type Action } from "../content/keys.ts";
import type { Controls } from "../game/controls.ts";

const CODES = new Map<string, Action>(ACTIONS.flatMap((a) => KEYS[a].codes.map((c): [string, Action] => [c, a])));
/** Radians for one pixel of mouse travel at normal speed. */
const RADIANS = 0.0021;
/** Milliseconds after a touch event during which synthesized mouse events are ignored. */
const TOUCH_MOUSE_GUARD_MS = 650;

const typing = (t: EventTarget | null): boolean => (t instanceof HTMLInputElement && !["range", "checkbox", "radio"].includes(t.type)) || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;

/**
 * Turns real keys, mouse, and touch into `Controls`. Pointer lock is preferred on desktop; on touch devices
 * or embedded pages, steering and looking work smoothly without pointer lock.
 */
export class Input {
  /** True while the game, not a menu, owns the mouse or touch pads. */
  engaged = false;
  locked = false;
  /** True on coarse-pointer / touchscreen devices where pointer lock is bypassed. */
  touchMode = probeTouchEnvironment();
  /** Asks a menu first. It returns true when it used the key. */
  onKey: (a: Action, e: KeyboardEvent) => boolean = () => false;
  onLockLost: () => void = () => undefined;
  sensitivity = 1;
  private controls: Controls | null = null;
  private readonly canvas: HTMLCanvasElement;
  private readonly abort = new AbortController();
  private lastX: number | null = null;
  private lastY = 0;
  private edgeX = 0;
  private edgeY = 0;
  private lastTouchAt = -TOUCH_MOUSE_GUARD_MS;
  /** Set when the game itself lets go of the mouse, so the late event is not taken for the player pressing Escape. */
  private letting = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const o = { signal: this.abort.signal };
    window.addEventListener("keydown", (e) => this.key(e), o);
    window.addEventListener("keyup", (e) => {
      const a = CODES.get(e.code);
      if (a) this.controls?.lift(a);
    }, o);
    window.addEventListener("blur", () => this.controls?.release(), o);
    window.addEventListener("touchstart", () => this.enableTouch(), { ...o, passive: true });
    canvas.addEventListener("mousedown", (e) => {
      if (!this.engaged || !this.controls || this.ignoringMouse()) return;
      if (!this.locked && !this.touchMode) this.lock();
      if (e.button === 0) this.controls.fire = true;
      if (e.button === 2) this.controls.alt = true;
    }, o);
    window.addEventListener("mouseup", (e) => {
      if (!this.controls || this.ignoringMouse()) return;
      if (e.button === 0) this.controls.fire = false;
      if (e.button === 2) this.controls.alt = false;
    }, o);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    window.addEventListener("mousemove", (e) => this.mouse(e), o);
    document.addEventListener("mouseleave", () => {
      this.lastX = null;
      this.edgeX = this.edgeY = 0;
    }, o);
    document.addEventListener("pointerlockchange", () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      // The browser grants the lock late, so a menu may have opened since it was asked for.
      if (this.locked && !this.engaged) this.unlock();
      if (!was || this.locked) return;
      const own = this.letting;
      this.letting = false;
      if (!this.engaged || this.touchMode) return;
      if (own) this.lock();
      else this.onLockLost();
    }, o);
  }

  private ignoringMouse(): boolean {
    return this.touchMode && performance.now() - this.lastTouchAt < TOUCH_MOUSE_GUARD_MS;
  }

  /** Switches into touch mode and bypasses pointer lock cleanly. */
  enableTouch(): void {
    this.touchMode = true;
    this.lastTouchAt = performance.now();
    this.lastX = null;
    this.edgeX = this.edgeY = 0;
    if (this.locked && typeof document !== "undefined") this.unlock();
  }

  setTouchStick(x: number, y: number): void {
    if (x !== 0 || y !== 0) this.enableTouch();
    this.controls?.setStick(x, y);
  }

  addTouchLook(dx: number, dy: number, scale = 1.65): void {
    this.enableTouch();
    if (!this.engaged || !this.controls) return;
    const d = mapTouchLook(dx, dy, scale);
    const k = RADIANS * this.sensitivity;
    this.controls.lookX += d.x * k;
    this.controls.lookY += d.y * k;
  }

  setTouchFire(on: boolean): void {
    if (on) this.enableTouch();
    if (!this.controls) return;
    this.controls.fire = on && this.engaged;
  }

  setTouchAction(a: Action, on: boolean): void {
    if (on) this.enableTouch();
    if (!this.controls) return;
    if (on && this.engaged) this.controls.press(a);
    else this.controls.lift(a);
  }

  tapTouchAction(a: Action): void {
    this.enableTouch();
    if (!this.engaged || !this.controls) return;
    this.controls.press(a);
    this.controls.lift(a);
  }

  attach(c: Controls | null): void {
    this.controls?.release();
    this.controls = c;
  }

  private key(e: KeyboardEvent): void {
    const a = CODES.get(e.code);
    if (!a || e.metaKey || e.altKey || (typing(e.target) && e.code !== "Escape")) return;
    if (e.repeat) {
      if (this.engaged) e.preventDefault();
      return;
    }
    if (this.onKey(a, e)) {
      e.preventDefault();
      return;
    }
    if (!this.engaged) return;
    e.preventDefault();
    this.controls?.press(a);
  }

  private mouse(e: MouseEvent): void {
    if (!this.engaged || !this.controls || this.ignoringMouse()) return;
    const k = RADIANS * this.sensitivity;
    if (this.locked) {
      // Some browsers send one huge movement right after locking.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.controls.lookX += e.movementX * k;
      this.controls.lookY += e.movementY * k;
      return;
    }
    if (this.lastX !== null) {
      this.controls.lookX += (e.clientX - this.lastX) * k;
      this.controls.lookY += (e.clientY - this.lastY) * k;
    }
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = (e.clientY / window.innerHeight) * 2 - 1;
    this.edgeX = Math.abs(nx) > 0.84 ? (nx - Math.sign(nx) * 0.84) * 9 : 0;
    this.edgeY = Math.abs(ny) > 0.88 ? (ny - Math.sign(ny) * 0.88) * 7 : 0;
  }

  /** Keeps turning while an unlocked mouse rests at an edge. */
  update(dt: number): void {
    if (!this.engaged || this.locked || this.touchMode || !this.controls) return;
    this.controls.lookX += this.edgeX * dt * this.sensitivity;
    this.controls.lookY += this.edgeY * dt * this.sensitivity;
  }

  private lock(): void {
    if (this.touchMode) return;
    try {
      const r = this.canvas.requestPointerLock() as Promise<void> | undefined;
      r?.catch(() => undefined);
    } catch {
      // Refused. Looking works without it.
    }
  }

  private unlock(): void {
    this.letting = true;
    document.exitPointerLock();
  }

  engage(): void {
    this.engaged = true;
    this.lastX = null;
    this.edgeX = this.edgeY = 0;
    if (!this.locked && !this.touchMode) this.lock();
  }

  disengage(): void {
    this.engaged = false;
    this.controls?.release();
    if (this.locked) this.unlock();
  }

  dispose(): void {
    this.abort.abort();
    if (this.locked) document.exitPointerLock();
  }
}
