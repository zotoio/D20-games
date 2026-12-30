/** Strictly increasing WebAudio / Tone start times, even for same-frame retriggers. */
export const AUDIO_EPSILON = 0.001;

export function clampAudioTime(
  previous: number,
  requested: number,
  currentTime: number,
  epsilon = AUDIO_EPSILON,
): number {
  const floor = Number.isFinite(previous) ? previous + epsilon : currentTime;
  return Math.max(requested, floor, currentTime);
}

export class AudioClock {
  private readonly last = new WeakMap<object, number>();

  schedule(target: object, requested: number, currentTime: number): number {
    const previous = this.last.get(target) ?? Number.NEGATIVE_INFINITY;
    const when = clampAudioTime(previous, requested, currentTime);
    this.last.set(target, when);
    return when;
  }
}
