/** Trades resolution for frame rate when a GPU cannot keep up, and gives it back when it can. */
export class Pacer {
  /** Share of the chosen resolution to draw at, 0.6 to 1. */
  scale = 1;
  private slow = 0;
  private quick = 0;

  reset(): void {
    this.scale = 1;
  }

  /** Counts one frame. `limit` is the frame rate aimed for. Returns true when the scale changed. */
  step(dt: number, limit: number): boolean {
    if (dt > 1 / (limit * 0.7)) this.slow += dt;
    else if (dt < 1 / (limit * 0.93)) {
      this.quick += dt;
      this.slow = Math.max(0, this.slow - dt * 0.5);
    }
    let next = this.scale;
    if (this.slow > 2.5) next = Math.max(0.6, this.scale - 0.1);
    else if (this.quick > 25) next = Math.min(1, this.scale + 0.1);
    else return false;
    this.slow = this.quick = 0;
    if (Math.abs(next - this.scale) < 0.01) return false;
    this.scale = next;
    return true;
  }
}
