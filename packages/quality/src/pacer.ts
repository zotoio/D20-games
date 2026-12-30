/** Presents frames on a steady 60 / 40 / 30 beat. Rates at or above 59 fps draw every tick. */
export class FramePacer {
  private acc = 0;

  reset(): void {
    this.acc = 0;
  }

  /** Returns true when this tick should draw. `dt` is seconds since the previous tick. */
  step(dt: number, targetFps: number): boolean {
    if (!Number.isFinite(dt) || dt <= 0) return true;
    if (!Number.isFinite(targetFps) || targetFps >= 59) {
      this.acc = 0;
      return true;
    }
    const budget = 1 / targetFps;
    this.acc += dt;
    if (this.acc + 0.001 < budget) return false;
    this.acc = Math.min(this.acc - budget, budget);
    return true;
  }
}

/** Refresh-friendly fps ladder: keep 60, then 40, then 30 when they divide the display. */
export function fpsLadderForRefresh(refreshHz = 60): readonly number[] {
  const hz = Number.isFinite(refreshHz) && refreshHz > 0 ? refreshHz : 60;
  return [60, 40, 30].filter((fps) => Math.abs(hz / fps - Math.round(hz / fps)) < 0.08 || fps === 30);
}
