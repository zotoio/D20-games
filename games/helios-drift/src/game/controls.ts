import type { Action } from "../content/keys.ts";

/** What the player is asking for. The app fills this in from real devices, and tests fill it in by hand. */
export class Controls {
  fire = false;
  alt = false;
  lookX = 0;
  lookY = 0;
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

  /** -1, 0 or 1 from a pair of keys. */
  axis(less: Action, more: Action): number {
    return (this.down.has(more) ? 1 : 0) - (this.down.has(less) ? 1 : 0);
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
  }
}
