import { clamp } from "@demos/core";
import type { Action } from "../content/keys.ts";

/** What the player is asking for. The app fills this in from real devices, and tests fill it in by hand. */
export class Controls {
  fire = false;
  alt = false;
  lookX = 0;
  lookY = 0;
  /** Analog virtual thumbstick axes: stickX (-1 left .. +1 right), stickY (-1 back .. +1 forward). */
  stickX = 0;
  stickY = 0;
  private readonly down = new Set<Action>();
  private readonly fresh = new Set<Action>();

  press(a: Action): void {
    this.down.add(a);
    this.fresh.add(a);
  }

  lift(a: Action): void {
    this.down.delete(a);
  }

  held(a: Action): boolean {
    return this.down.has(a);
  }

  /** True once for each press. */
  take(a: Action): boolean {
    return this.fresh.delete(a);
  }

  /** Sets analog stick input (-1..1 right+, forward+). */
  setStick(x: number, y: number): void {
    this.stickX = clamp(x, -1, 1);
    this.stickY = clamp(y, -1, 1);
  }

  /** -1 to 1 from a pair of keys combined with any analog thumbstick deflection. */
  axis(less: Action, more: Action): number {
    const d = (this.down.has(more) ? 1 : 0) - (this.down.has(less) ? 1 : 0);
    if (less === "left" && more === "right") return clamp(d + this.stickX, -1, 1);
    if (less === "right" && more === "left") return clamp(d - this.stickX, -1, 1);
    if (less === "back" && more === "forward") return clamp(d + this.stickY, -1, 1);
    if (less === "forward" && more === "back") return clamp(d - this.stickY, -1, 1);
    return d;
  }

  /** Radians asked for since the last call. */
  look(): { x: number; y: number } {
    const r = { x: this.lookX, y: this.lookY };
    this.lookX = this.lookY = 0;
    return r;
  }

  /** Forgets presses nobody used, at the end of a step. */
  settle(): void {
    this.fresh.clear();
  }

  release(): void {
    this.down.clear();
    this.fresh.clear();
    this.fire = this.alt = false;
    this.lookX = this.lookY = 0;
    this.stickX = this.stickY = 0;
  }
}
