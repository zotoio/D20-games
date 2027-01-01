import type { BarkCategory } from "../content/betrayal.ts";

/** Combat barks must start within this many milliseconds of the trigger. */
export const BARK_LATENCY_MS = 150;

/** Higher numbers interrupt lower ones. Pain never talks over a warning. */
export const BARK_SEVERITY: Record<BarkCategory, number> = {
  pain: 1,
  shock: 2,
  warning: 3,
  lost: 4,
  hunt: 5,
  spotted: 6,
  threat: 7,
  turn: 8,
  death: 9,
};

export interface BarkOffer {
  severity: number;
  at: number;
  duration: number;
}

/**
 * Immediate bark gate: play now, drop stale lower lines, and let a harder line
 * cut off whatever is already speaking.
 */
export class BarkGate {
  current: BarkOffer | null = null;
  queued: BarkOffer[] = [];

  /** Queue is unused for playback; it only records lines cancelled before they spoke. */
  offer(severity: number, now: number, duration: number): "play" | "drop" {
    this.queued = this.queued.filter((q) => q.severity > severity);
    if (this.current && this.current.at + this.current.duration > now && this.current.severity > severity) return "drop";
    this.current = { severity, at: now, duration };
    return "play";
  }

  latencyMs(triggeredAt: number): number {
    if (!this.current) return Number.POSITIVE_INFINITY;
    return Math.max(0, (this.current.at - triggeredAt) * 1000);
  }
}
