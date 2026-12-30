/** Playback prefers a larger output buffer, which hides main-thread hitches in music and beds. */
export const MUSIC_LATENCY_HINT: AudioContextLatencyCategory = "playback";

export const LOOKAHEAD_SEC = 0.12;
export const LOOKAHEAD_TICK_MS = 25;

type AudioContextCtor = new (contextOptions?: AudioContextOptions) => AudioContext;

/** Creates a game AudioContext with the playback latency hint unless the caller overrides it. */
export function createGameAudioContext(options: AudioContextOptions = {}): AudioContext {
  const root = globalThis as typeof globalThis & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
    window?: { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  };
  const Ctor = root.AudioContext ?? root.webkitAudioContext ?? root.window?.AudioContext ?? root.window?.webkitAudioContext;
  if (!Ctor) throw new Error("Web Audio is not available");
  return new Ctor({ latencyHint: MUSIC_LATENCY_HINT, ...options });
}

/** A start time that is never in the past, with a short lead so the audio thread can queue it. */
export function audioWhen(ctx: { currentTime: number }, ahead = 0.02): number {
  return ctx.currentTime + Math.max(0, ahead);
}

export interface LookaheadClock {
  readonly currentTime: number;
}

/**
 * Schedules notes from the audio clock, not from the render loop.
 * A 25 ms timer fills a 120 ms window so a hitch shorter than that window does not gap the music.
 */
export class LookaheadScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly clock: LookaheadClock;
  private readonly onTick: (now: number, horizon: number) => void;
  private readonly ahead: number;
  private readonly intervalMs: number;

  constructor(
    clock: LookaheadClock,
    onTick: (now: number, horizon: number) => void,
    ahead = LOOKAHEAD_SEC,
    intervalMs = LOOKAHEAD_TICK_MS,
  ) {
    this.clock = clock;
    this.onTick = onTick;
    this.ahead = ahead;
    this.intervalMs = intervalMs;
  }

  get running(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer !== null) return;
    this.pump();
    this.timer = setInterval(() => this.pump(), this.intervalMs);
  }

  pump(): void {
    const now = this.clock.currentTime;
    this.onTick(now, now + this.ahead);
  }

  stop(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
