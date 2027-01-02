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

/** Witness reactions wait this long after the betrayer's line finishes. */
export const WITNESS_DELAY_S = 0.6;

export interface BarkOffer {
  severity: number;
  at: number;
  duration: number;
}

export interface ArbiterOffer extends BarkOffer {
  from: string;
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

/**
 * One nearby speaker at a time. A harder line cuts a weaker one.
 * Witness reactions wait until the main line ends, then 0.6 s, or they are dropped.
 */
export class BarkArbiter {
  current: ArbiterOffer | null = null;
  witness: { from: string; due: number } | null = null;

  speaking(now: number): boolean {
    return !!this.current && this.current.at + this.current.duration > now;
  }

  offer(from: string, severity: number, now: number, duration: number, witness = false): "play" | "drop" {
    if (this.speaking(now) && (witness || this.current!.severity >= severity)) return "drop";
    this.current = { from, severity, at: now, duration };
    if (!witness) this.witness = null;
    return "play";
  }

  scheduleWitness(from: string, now: number): void {
    const end = this.current ? this.current.at + this.current.duration : now;
    this.witness = { from, due: Math.max(now, end) + WITNESS_DELAY_S };
  }

  /** Returns the witness name when their delayed line may start, otherwise null. */
  takeWitness(now: number): string | null {
    if (!this.witness || now < this.witness.due) return null;
    if (this.speaking(now)) return null;
    const from = this.witness.from;
    this.witness = null;
    return from;
  }
}
