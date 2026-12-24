/** Counts drawn frames and reports the rate twice a second. */
export class FrameCounter {
  private frames = 0;
  private since = 0;

  /** Returns frames per second when a new reading is due, or null. */
  count(now: number): number | null {
    this.frames++;
    const ms = now - this.since;
    if (ms < 500) return null;
    const rate = Math.round((this.frames * 1000) / ms);
    this.frames = 0;
    this.since = now;
    return rate;
  }
}
