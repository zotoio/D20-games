/** Clamped fixed-timestep accumulator (D20 engine-3d-threejs, section 2). */
export class FixedLoop {
  static readonly DT = 1 / 60;
  static readonly MAX_FRAME = 0.1;
  private acc = 0;

  /** Runs as many fixed steps as `frameDt` covers and returns the interpolation alpha. */
  advance(frameDt: number, step: (dt: number) => void): number {
    this.acc += Math.min(Math.max(frameDt, 0), FixedLoop.MAX_FRAME);
    while (this.acc >= FixedLoop.DT) {
      step(FixedLoop.DT);
      this.acc -= FixedLoop.DT;
    }
    return this.acc / FixedLoop.DT;
  }

  reset(): void {
    this.acc = 0;
  }
}
