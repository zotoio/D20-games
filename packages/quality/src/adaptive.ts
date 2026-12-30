import { capPixelRatio } from "./pixel.ts";
import { DEFAULT_BUDGETS } from "./preset.ts";
import type { QualityOverride, QualityPresetId } from "./types.ts";

/** Ordered degradation knobs. The governor walks this list and never skips ahead. */
export const ADAPTIVE_STEPS = [
  "resolution",
  "dpr",
  "post",
  "particles",
  "shadows",
  "drawDistance",
  "lod",
] as const;

export type AdaptiveStepId = (typeof ADAPTIVE_STEPS)[number];

export interface AdaptiveView {
  resolutionScale: number;
  dprCap: number;
  postScale: number;
  particleScale: number;
  shadowScale: number;
  farScale: number;
  fogScale: number;
  lodBias: number;
}

/** `quality` drops visuals to chase the target. `pace` locks a lower frame rate first. */
export type FpsPolicy = "quality" | "pace";

export interface AdaptiveGovernorOptions {
  preset: QualityPresetId;
  override?: QualityOverride;
  basePixelRatio: number;
  targetFps?: number;
  fpsPolicy?: FpsPolicy;
  /** Lowest paced frame rate before quality may drop. Defaults to 30. */
  floorFps?: number;
  /** Seconds of p90 below target before a drop. Defaults to 2. */
  dropHoldSec?: number;
  /** Seconds of p90 well above target before a raise. Defaults to 8. */
  raiseHoldSec?: number;
  cooldownSec?: number;
  windowSec?: number;
  /** Ignore hitches during startup. Defaults to 2.5. */
  warmupSec?: number;
  /** Resume a previously settled governor step. */
  initialStep?: number;
  /** Optional drawing-buffer pixel cap. Integrated GPUs at 4K use 1.0–1.5 MP. */
  pixelBudget?: number | null;
  viewportWidth?: number;
  viewportHeight?: number;
}

export interface AdaptiveFrame {
  view: AdaptiveView;
  pixelRatio: number;
  p90Ms: number;
  stepIndex: number;
  changed: boolean;
  direction: "down" | "up" | "hold";
  settled: boolean;
  governorEnabled: boolean;
  /** True when every knob is already cut and p90 is still below target. */
  exhausted: boolean;
}

const STEP_COUNT = ADAPTIVE_STEPS.length;

/**
 * Runtime quality governor. Watches p90 frame time over about 2 seconds and
 * walks resolution, DPR, post, particles, shadows, draw distance, then LOD.
 * Manual overrides other than Auto disable quality stepping. Pace can still lock fps.
 */
export class AdaptiveGovernor {
  readonly preset: QualityPresetId;
  readonly governorEnabled: boolean;
  readonly fpsPolicy: FpsPolicy;
  private targetFpsValue: number;
  private readonly preferredFps: number;
  private readonly floorFps: number;
  private targetMs: number;
  private readonly dropHoldSec: number;
  private readonly raiseHoldSec: number;
  private readonly cooldownSec: number;
  private readonly windowSec: number;
  private readonly warmupSec: number;
  private basePixelRatio: number;
  private pixelBudget: number | null;
  private viewportWidth: number;
  private viewportHeight: number;
  private readonly samples: number[] = [];
  private sampleAge = 0;
  private elapsed = 0;
  private stepIndex = 0;
  private dropHold = 0;
  private raiseHold = 0;
  private cooldown = 0;
  private freshWindow = 0;
  private view: AdaptiveView;
  private targetView: AdaptiveView;

  constructor(options: AdaptiveGovernorOptions) {
    this.preset = options.preset;
    this.governorEnabled = (options.override ?? "auto") === "auto";
    this.fpsPolicy = options.fpsPolicy ?? "quality";
    this.basePixelRatio = options.basePixelRatio > 0 ? options.basePixelRatio : 1;
    this.pixelBudget = options.pixelBudget ?? null;
    this.viewportWidth = options.viewportWidth && options.viewportWidth > 0 ? options.viewportWidth : 1280;
    this.viewportHeight = options.viewportHeight && options.viewportHeight > 0 ? options.viewportHeight : 720;
    this.preferredFps = options.targetFps ?? DEFAULT_BUDGETS[options.preset].targetFps;
    this.floorFps = Math.min(this.preferredFps, options.floorFps ?? DEFAULT_BUDGETS[options.preset].floorFps);
    this.targetFpsValue = this.preferredFps;
    this.targetMs = 1000 / this.targetFpsValue;
    this.dropHoldSec = options.dropHoldSec ?? 2;
    this.raiseHoldSec = options.raiseHoldSec ?? 8;
    this.cooldownSec = options.cooldownSec ?? 1.5;
    this.windowSec = options.windowSec ?? 2;
    this.warmupSec = options.warmupSec ?? 2.5;
    this.stepIndex = Math.max(0, Math.min(STEP_COUNT, options.initialStep ?? 0));
    this.view = viewForStep(options.preset, this.stepIndex, this.basePixelRatio);
    this.targetView = this.view;
  }

  get currentStep(): number {
    return this.stepIndex;
  }

  get targetFps(): number {
    return this.targetFpsValue;
  }

  get currentView(): AdaptiveView {
    return this.view;
  }

  get pixelRatio(): number {
    return capPixelRatio(this.viewportWidth, this.viewportHeight, pixelRatioFor(this.view, this.basePixelRatio), this.pixelBudget);
  }

  get budgetPixels(): number | null {
    return this.pixelBudget;
  }

  setBasePixelRatio(basePixelRatio: number): void {
    this.basePixelRatio = basePixelRatio > 0 ? basePixelRatio : 1;
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = width > 0 ? width : 1;
    this.viewportHeight = height > 0 ? height : 1;
  }

  setPixelBudget(pixelBudget: number | null): void {
    this.pixelBudget = pixelBudget;
  }

  reset(): void {
    this.samples.length = 0;
    this.sampleAge = 0;
    this.dropHold = 0;
    this.raiseHold = 0;
    this.cooldown = 0;
    this.freshWindow = 0;
  }

  /** Feed one frame delta in seconds. */
  step(dtSec: number): AdaptiveFrame {
    // Tab switches and debugger pauses are ignored. Slow gameplay frames still count.
    if (!Number.isFinite(dtSec) || dtSec <= 0 || dtSec > 1) {
      return this.snapshot(false, "hold");
    }
    this.samples.push(Math.min(dtSec, 0.25) * 1000);
    this.sampleAge += dtSec;
    this.elapsed += dtSec;
    while (this.sampleAge > this.windowSec && this.samples.length > 8) {
      const dropped = this.samples.shift();
      this.sampleAge -= (dropped ?? 0) / 1000;
    }
    const p90 = percentile(this.samples, 0.9);
    const p99 = percentile(this.samples, 0.99);
    this.ramp(dtSec);

    if (this.elapsed < this.warmupSec) return this.snapshot(false, "hold", p90);

    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dtSec);
      return this.snapshot(false, "hold", p90);
    }
    if (this.freshWindow > 0) {
      this.freshWindow = Math.max(0, this.freshWindow - dtSec);
      return this.snapshot(false, "hold", p90);
    }

    let direction: AdaptiveFrame["direction"] = "hold";
    let changed = false;
    const hitch = p99 > Math.max(48, this.targetMs * 2.4);
    // Isolated compile spikes lift p99 while p90 stays on target. Count a hitch only
    // once p90 is also off the target, so one stall does not lock a lower frame rate.
    if (p90 > this.targetMs * 1.08 || (hitch && p90 > this.targetMs * 1.02)) {
      this.dropHold += hitch ? dtSec * 1.8 : dtSec;
      this.raiseHold = 0;
      if (this.dropHold >= this.dropHoldSec && this.fpsPolicy === "pace" && this.targetFpsValue > this.floorFps) {
        this.lockFps(this.targetFpsValue > 40 ? 40 : this.floorFps);
        direction = "down";
        changed = true;
      } else if (this.governorEnabled && this.dropHold >= this.dropHoldSec && this.stepIndex < STEP_COUNT) {
        this.stepIndex += 1;
        this.targetView = viewForStep(this.preset, this.stepIndex, this.basePixelRatio);
        this.dropHold = 0;
        this.cooldown = this.cooldownSec;
        this.samples.length = 0;
        this.sampleAge = 0;
        this.freshWindow = this.windowSec;
        direction = "down";
        changed = true;
      }
    } else if (p90 <= this.targetMs * 1.02 && p99 <= this.targetMs * 1.35) {
      this.raiseHold += dtSec;
      this.dropHold = 0;
      const higher = this.targetFpsValue < 40 && this.preferredFps >= 40 ? 40 : this.preferredFps;
      if (
        this.fpsPolicy === "pace" &&
        this.targetFpsValue < this.preferredFps &&
        this.raiseHold >= this.raiseHoldSec &&
        p90 < (1000 / higher) * 0.92
      ) {
        this.lockFps(higher);
        direction = "up";
        changed = true;
      } else if (
        this.governorEnabled &&
        this.raiseHold >= this.raiseHoldSec &&
        this.stepIndex > 0 &&
        this.targetFpsValue >= this.preferredFps
      ) {
        this.stepIndex -= 1;
        this.targetView = viewForStep(this.preset, this.stepIndex, this.basePixelRatio);
        this.raiseHold = 0;
        this.cooldown = this.cooldownSec;
        this.samples.length = 0;
        this.sampleAge = 0;
        this.freshWindow = this.windowSec;
        direction = "up";
        changed = true;
      }
    } else {
      this.dropHold = Math.max(0, this.dropHold - dtSec * 0.5);
      this.raiseHold = Math.max(0, this.raiseHold - dtSec * 0.25);
    }
    return this.snapshot(changed, direction, p90);
  }

  private lockFps(fps: number): void {
    this.targetFpsValue = fps;
    this.targetMs = 1000 / fps;
    this.dropHold = 0;
    this.raiseHold = 0;
    this.cooldown = this.cooldownSec;
    this.samples.length = 0;
    this.sampleAge = 0;
    this.freshWindow = this.windowSec;
  }

  private ramp(dtSec: number): void {
    const rate = Math.min(1, dtSec * 2.4);
    this.view = {
      resolutionScale: lerp(this.view.resolutionScale, this.targetView.resolutionScale, rate),
      dprCap: lerp(this.view.dprCap, this.targetView.dprCap, rate),
      postScale: lerp(this.view.postScale, this.targetView.postScale, rate),
      particleScale: lerp(this.view.particleScale, this.targetView.particleScale, rate),
      shadowScale: lerp(this.view.shadowScale, this.targetView.shadowScale, rate),
      farScale: lerp(this.view.farScale, this.targetView.farScale, rate),
      fogScale: lerp(this.view.fogScale, this.targetView.fogScale, rate),
      lodBias: lerp(this.view.lodBias, this.targetView.lodBias, rate),
    };
  }

  private snapshot(changed: boolean, direction: AdaptiveFrame["direction"], p90Ms = percentile(this.samples, 0.9)): AdaptiveFrame {
    const settled = this.dropHold === 0 && this.raiseHold === 0 && nearly(this.view, this.targetView);
    const pacedOut = this.fpsPolicy !== "pace" || this.targetFpsValue <= this.floorFps;
    const exhausted =
      this.governorEnabled &&
      pacedOut &&
      this.stepIndex >= STEP_COUNT &&
      p90Ms > this.targetMs * 1.08 &&
      this.dropHold >= this.dropHoldSec;
    return {
      view: this.view,
      pixelRatio: this.pixelRatio,
      p90Ms,
      stepIndex: this.stepIndex,
      changed,
      direction,
      settled,
      governorEnabled: this.governorEnabled,
      exhausted,
    };
  }
}

/** Builds the degraded view for a preset after `stepIndex` governor steps. */
export function viewForStep(preset: QualityPresetId, stepIndex: number, basePixelRatio: number): AdaptiveView {
  const budget = DEFAULT_BUDGETS[preset];
  const steps = Math.max(0, Math.min(STEP_COUNT, stepIndex));
  const cut = (index: number, full: number, low: number) => (steps > index ? low : full);
  return {
    resolutionScale: cut(0, 1, 0.72),
    dprCap: Math.min(basePixelRatio, cut(1, budget.maxPixelRatio, Math.max(budget.minPixelRatio, budget.maxPixelRatio * 0.65))),
    postScale: cut(2, budget.postEnabled ? 1 : 0, 0),
    particleScale: cut(3, budget.particleScale, budget.particleScale * 0.4),
    shadowScale: cut(4, 1, 0.35),
    farScale: cut(5, budget.farScale, budget.farScale * 0.68),
    fogScale: cut(5, budget.fogDensityScale, budget.fogDensityScale * 1.38),
    lodBias: cut(6, budget.lodBias, Math.max(0.28, budget.lodBias * 0.55)),
  };
}

function pixelRatioFor(view: AdaptiveView, basePixelRatio: number): number {
  const capped = Math.min(basePixelRatio, view.dprCap);
  return Math.round(Math.max(0.5, capped * view.resolutionScale) * 100) / 100;
}

function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) return 16.67;
  const sorted = [...samples].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[index] ?? 16.67;
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function nearly(a: AdaptiveView, b: AdaptiveView): boolean {
  return (
    Math.abs(a.resolutionScale - b.resolutionScale) < 0.01 &&
    Math.abs(a.farScale - b.farScale) < 0.01 &&
    Math.abs(a.lodBias - b.lodBias) < 0.01
  );
}
