export interface GovernorOptions {
  /** Native viewport DPR (e.g. window.devicePixelRatio). */
  basePixelRatio: number;
  /** Maximum allowed pixel ratio (e.g. 1.5 on mobile, 2.0 on desktop). */
  maxPixelRatio: number;
  /** Lowest pixel ratio allowed during throttling. */
  minPixelRatio: number;
  /** Downscale when smoothed frame time stays above this (ms). Defaults to 21ms (~47fps). */
  slowMs?: number;
  /** Upscale when smoothed frame time stays below this (ms). Defaults to 14.5ms (~69fps headroom). */
  fastMs?: number;
  /** Pixel ratio decrement per downscale step. */
  downStep?: number;
  /** Pixel ratio increment per upscale step. */
  upStep?: number;
  /** Sustained slow seconds required before downscaling. */
  downHoldSec?: number;
  /** Sustained fast seconds required before upscaling. */
  upHoldSec?: number;
  /** Minimum cooldown seconds between consecutive ratio changes. */
  cooldownSec?: number;
  /** Warmup grace seconds after creation/reset before downscaling can trigger. Defaults to 2.5s. */
  warmupSec?: number;
  /** Steady vsync ceiling (ms) below which a downscaled display gently probes upscaling. Defaults to 17.2ms. */
  vsyncMs?: number;
  /** Exponential moving average alpha per sample (0..1). */
  emaAlpha?: number;
}

export interface GovernorStep {
  changed: boolean;
  pixelRatio: number;
  scale: number;
  smoothedMs: number;
  direction: "down" | "up" | "hold";
}

/**
 * Dynamic-resolution governor with EMA smoothing, dead-band hysteresis,
 * hold timers, and cooldown so pixel ratio never oscillates frame-to-frame.
 */
export class ResolutionGovernor {
  private readonly maxRatio: number;
  private readonly minRatio: number;
  private readonly slowMs: number;
  private readonly fastMs: number;
  private readonly downStep: number;
  private readonly upStep: number;
  private readonly downHoldSec: number;
  private readonly upHoldSec: number;
  private readonly cooldownSec: number;
  private readonly warmupSec: number;
  private readonly vsyncMs: number;
  private readonly emaAlpha: number;
  private ceiling: number;
  private current: number;
  private smoothedMs = 16.67;
  private slowAccum = 0;
  private fastAccum = 0;
  private cooldown = 0;
  private warmupLeft: number;

  constructor(options: GovernorOptions) {
    this.maxRatio = Math.max(0.5, options.maxPixelRatio);
    this.minRatio = Math.max(0.5, Math.min(this.maxRatio, options.minPixelRatio));
    this.ceiling = Math.min(this.maxRatio, Math.max(this.minRatio, options.basePixelRatio));
    this.current = this.ceiling;
    this.slowMs = options.slowMs ?? 21.0;
    this.fastMs = options.fastMs ?? 14.5;
    this.downStep = options.downStep ?? 0.1;
    this.upStep = options.upStep ?? 0.05;
    this.downHoldSec = options.downHoldSec ?? 1.5;
    this.upHoldSec = options.upHoldSec ?? 3.2;
    this.cooldownSec = options.cooldownSec ?? 1.25;
    this.warmupSec = options.warmupSec ?? 2.5;
    this.vsyncMs = options.vsyncMs ?? 17.2;
    this.emaAlpha = options.emaAlpha ?? 0.18;
    this.warmupLeft = this.warmupSec;
  }

  get pixelRatio(): number {
    return Math.round(this.current * 100) / 100;
  }

  get scale(): number {
    return this.ceiling > 0 ? Math.round((this.current / this.ceiling) * 1000) / 1000 : 1;
  }

  get frameMs(): number {
    return this.smoothedMs;
  }

  setBasePixelRatio(basePixelRatio: number): void {
    const nextCeiling = Math.min(this.maxRatio, Math.max(this.minRatio, basePixelRatio));
    this.ceiling = nextCeiling;
    if (this.current > nextCeiling) this.current = nextCeiling;
  }

  reset(pixelRatio?: number): void {
    const target = pixelRatio ?? this.ceiling;
    this.current = Math.min(this.ceiling, Math.max(this.minRatio, target));
    this.smoothedMs = 16.67;
    this.slowAccum = 0;
    this.fastAccum = 0;
    this.cooldown = 0;
    this.warmupLeft = this.warmupSec;
  }

  /** Feed one real frame delta in seconds. Outliers (>0.25s) are ignored. */
  step(dtSec: number): GovernorStep {
    if (!Number.isFinite(dtSec) || dtSec <= 0 || dtSec > 0.25) {
      return { changed: false, pixelRatio: this.pixelRatio, scale: this.scale, smoothedMs: this.smoothedMs, direction: "hold" };
    }
    if (this.warmupLeft > 0) {
      this.warmupLeft = Math.max(0, this.warmupLeft - dtSec);
      return { changed: false, pixelRatio: this.pixelRatio, scale: this.scale, smoothedMs: this.smoothedMs, direction: "hold" };
    }
    const ms = dtSec * 1000;
    this.smoothedMs = this.smoothedMs + (ms - this.smoothedMs) * this.emaAlpha;

    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dtSec);
      return { changed: false, pixelRatio: this.pixelRatio, scale: this.scale, smoothedMs: this.smoothedMs, direction: "hold" };
    }

    if (this.smoothedMs > this.slowMs) {
      this.slowAccum += dtSec;
      this.fastAccum = 0;
      if (this.slowAccum >= this.downHoldSec && this.current > this.minRatio) {
        const next = Math.max(this.minRatio, Math.round((this.current - this.downStep) * 100) / 100);
        this.slowAccum = 0;
        if (next < this.current) {
          this.current = next;
          this.cooldown = this.cooldownSec;
          return { changed: true, pixelRatio: this.pixelRatio, scale: this.scale, smoothedMs: this.smoothedMs, direction: "down" };
        }
      }
    } else if (this.smoothedMs < this.fastMs || (this.current < this.ceiling && this.smoothedMs <= this.vsyncMs)) {
      const rate = this.smoothedMs < this.fastMs ? 1 : 0.5;
      this.fastAccum += dtSec * rate;
      this.slowAccum = 0;
      if (this.fastAccum >= this.upHoldSec && this.current < this.ceiling) {
        const next = Math.min(this.ceiling, Math.round((this.current + this.upStep) * 100) / 100);
        this.fastAccum = 0;
        if (next > this.current) {
          this.current = next;
          this.cooldown = this.cooldownSec;
          return { changed: true, pixelRatio: this.pixelRatio, scale: this.scale, smoothedMs: this.smoothedMs, direction: "up" };
        }
      }
    } else {
      // Dead-band: decay accumulators slowly to resist jitter around the threshold.
      this.slowAccum = Math.max(0, this.slowAccum - dtSec * 0.5);
      this.fastAccum = Math.max(0, this.fastAccum - dtSec * 0.5);
    }

    return { changed: false, pixelRatio: this.pixelRatio, scale: this.scale, smoothedMs: this.smoothedMs, direction: "hold" };
  }
}
