import type { EmotionalState } from "../content/index.ts";
import type { GraphicsQuality } from "../world/index.ts";

export interface GuidanceConfig {
  /** Faint resting ember floor during active play so lantern breathes softly without spraying. */
  readonly restFloor: number;
  /** Even quieter resting floor after a chapter's core goal is complete. */
  readonly completeRestFloor: number;
  /** Seconds after draw-on finishes during which the lantern gently introduces the objective. */
  readonly introHoldSeconds: number;
  /** Idle seconds before the lantern rises to offer a wayfinding hint. */
  readonly idleThresholdSeconds: number;
  /** Continuous looking-away seconds before the lantern rises to guide the player back. */
  readonly lookAwayThresholdSeconds: number;
  /** Alignment dot-product threshold below which the player is considered looking away. */
  readonly lookAwayDotThreshold: number;
  /** Smooth decay rate per second back toward the resting floor. */
  readonly decayPerSec: number;
  /** Smooth rise rate per second when a guidance cue triggers. */
  readonly risePerSec: number;
}

export const DEFAULT_GUIDANCE_CONFIG: GuidanceConfig = {
  restFloor: 0.04,
  completeRestFloor: 0.02,
  introHoldSeconds: 4.0,
  idleThresholdSeconds: 6.0,
  lookAwayThresholdSeconds: 6.0,
  lookAwayDotThreshold: 0.72,
  decayPerSec: 0.42,
  risePerSec: 2.2,
};

export interface EmotionParticleProfile {
  /** RGB [0..1] for primary ember mote colour. */
  readonly emberRgb: readonly [number, number, number];
  /** RGB [0..1] secondary highlight colour mixed into occasional embers. */
  readonly secondaryRgb: readonly [number, number, number];
  /** Relative mote count multiplier (calm = sparse, anxious = busier). */
  readonly countScale: number;
  /** Stream traversal speed multiplier. */
  readonly speedScale: number;
  /** Lateral swirl & flicker turbulence multiplier. */
  readonly turbulence: number;
  /** Amplitude of rapid alpha/size flicker (0 = steady, >0 = flickery). */
  readonly flicker: number;
  /** How much of the mote mix is charcoal ink flecks vs warm embers. */
  readonly inkRatio: number;
}

export const EMOTION_PARTICLE_PROFILES: Readonly<Record<EmotionalState, EmotionParticleProfile>> = {
  grounded: {
    emberRgb: [0.96, 0.79, 0.42],
    secondaryRgb: [1.0, 0.91, 0.64],
    countScale: 0.78,
    speedScale: 0.72,
    turbulence: 0.35,
    flicker: 0.04,
    inkRatio: 0.14,
  },
  overbooked: {
    emberRgb: [0.95, 0.65, 0.28],
    secondaryRgb: [0.98, 0.82, 0.46],
    countScale: 1.0,
    speedScale: 1.24,
    turbulence: 1.38,
    flicker: 0.28,
    inkRatio: 0.28,
  },
  unspoken_storm: {
    emberRgb: [0.91, 0.66, 0.36],
    secondaryRgb: [0.68, 0.76, 0.86],
    countScale: 0.96,
    speedScale: 1.18,
    turbulence: 1.52,
    flicker: 0.32,
    inkRatio: 0.34,
  },
  dissociated: {
    emberRgb: [0.9, 0.85, 0.68],
    secondaryRgb: [0.76, 0.84, 0.86],
    countScale: 0.65,
    speedScale: 0.58,
    turbulence: 0.55,
    flicker: 0.1,
    inkRatio: 0.18,
  },
};

export interface QualityParticleBudget {
  readonly maxStreamMotes: number;
  readonly maxOrbiters: number;
  readonly maxAmbientMotes: number;
  readonly showInkRibbon: boolean;
  readonly restLanternEmbers: number;
}

export const QUALITY_PARTICLE_BUDGETS: Readonly<Record<GraphicsQuality, QualityParticleBudget>> = {
  auto: {
    maxStreamMotes: 140,
    maxOrbiters: 28,
    maxAmbientMotes: 160,
    showInkRibbon: true,
    restLanternEmbers: 4,
  },
  mobile: {
    maxStreamMotes: 54,
    maxOrbiters: 10,
    maxAmbientMotes: 64,
    showInkRibbon: false,
    restLanternEmbers: 2,
  },
  low: {
    maxStreamMotes: 54,
    maxOrbiters: 10,
    maxAmbientMotes: 64,
    showInkRibbon: false,
    restLanternEmbers: 2,
  },
  medium: {
    maxStreamMotes: 96,
    maxOrbiters: 18,
    maxAmbientMotes: 110,
    showInkRibbon: true,
    restLanternEmbers: 3,
  },
  ultra: {
    maxStreamMotes: 140,
    maxOrbiters: 28,
    maxAmbientMotes: 160,
    showInkRibbon: true,
    restLanternEmbers: 4,
  },
  high: {
    maxStreamMotes: 96,
    maxOrbiters: 18,
    maxAmbientMotes: 110,
    showInkRibbon: true,
    restLanternEmbers: 3,
  },
  standard: {
    maxStreamMotes: 54,
    maxOrbiters: 10,
    maxAmbientMotes: 64,
    showInkRibbon: false,
    restLanternEmbers: 2,
  },
};

export interface GuidanceStepInput {
  readonly dt: number;
  readonly isPlay: boolean;
  readonly drawProgress: number;
  readonly idleSeconds: number;
  readonly alignDot: number;
  readonly chapterComplete: boolean;
  readonly helpOpen: boolean;
  readonly reducedMotion: boolean;
}

export interface GuidanceFrameState {
  /** Smoothed raw envelope [0..1], exact 0 off-play. */
  readonly rawIntensity: number;
  /** Reduced-motion-adjusted intensity [0..1] used for rendering alpha/opacity. */
  readonly visualIntensity: number;
  /** Whether the sweeping lantern-to-target stream should be drawn (vs resting lantern glow only). */
  readonly streamActive: boolean;
  /** Continuous seconds spent looking away from the active goal. */
  readonly lookAwaySeconds: number;
  /** True while inside the post-draw-on chapter intro window. */
  readonly introActive: boolean;
}

/**
 * Pure, deterministic state machine controlling when Mara's lantern emits guidance embers.
 * Keeps the stream off on non-play pages and decays smoothly to a whisper-quiet resting state
 * when the player is engaged and facing the objective.
 */
export class GuidanceEnvelope {
  private readonly cfg: GuidanceConfig;
  private intensity = 0;
  private pulseValue = 0;
  private introRemaining = 0;
  private introArmed = false;
  private lookAwaySeconds = 0;
  private lastWasPlay = false;

  constructor(cfg: GuidanceConfig = DEFAULT_GUIDANCE_CONFIG) {
    this.cfg = cfg;
  }

  /** Reset chapter entry state so the lantern gives a brief intro cue once draw-on settles. */
  notifyChapterEnter(): void {
    this.introArmed = true;
    this.introRemaining = 0;
    this.lookAwaySeconds = 0;
    this.pulseValue = Math.max(this.pulseValue, 0.25);
  }

  /** Trigger a transient guidance pulse on meaningful moments (action, emotion shift, completion, help). */
  pulse(strength = 0.72): void {
    const clamped = Math.max(0, Math.min(1, strength));
    this.pulseValue = Math.max(this.pulseValue, clamped);
    this.intensity = Math.max(this.intensity, Math.min(1, clamped));
  }

  /** Immediate reset (used on title/ending transitions). */
  resetOffPlay(): void {
    this.intensity = 0;
    this.pulseValue = 0;
    this.introRemaining = 0;
    this.lookAwaySeconds = 0;
    this.lastWasPlay = false;
  }

  get currentIntensity(): number {
    return this.intensity;
  }

  get currentLookAwaySeconds(): number {
    return this.lookAwaySeconds;
  }

  step(input: GuidanceStepInput): GuidanceFrameState {
    const dt = Math.max(0, Math.min(2.0, input.dt));

    if (!input.isPlay) {
      this.resetOffPlay();
      return {
        rawIntensity: 0,
        visualIntensity: 0,
        streamActive: false,
        lookAwaySeconds: 0,
        introActive: false,
      };
    }

    if (!this.lastWasPlay) {
      this.lastWasPlay = true;
      this.introArmed = true;
      this.introRemaining = 0;
      this.lookAwaySeconds = 0;
    }

    // Arm the ~4s intro guidance window right when the self-drawing charcoal reveal settles
    if (this.introArmed && input.drawProgress >= 0.36) {
      this.introArmed = false;
      this.introRemaining = this.cfg.introHoldSeconds;
    } else if (this.introRemaining > 0) {
      this.introRemaining = Math.max(0, this.introRemaining - dt);
    }

    // Track sustained look-away duration (resets as soon as player glances back toward goal)
    if (input.alignDot < this.cfg.lookAwayDotThreshold && !input.chapterComplete) {
      this.lookAwaySeconds += dt;
    } else {
      this.lookAwaySeconds = 0;
    }

    // Decay transient pulse smoothly
    if (this.pulseValue > 0) {
      this.pulseValue = Math.max(0, this.pulseValue - this.cfg.decayPerSec * dt);
    }

    // Compute target intensity from active wayfinding reasons
    const restFloor = input.chapterComplete ? this.cfg.completeRestFloor : this.cfg.restFloor;
    let target = restFloor;

    if (input.helpOpen) {
      target = Math.max(target, 1.0);
    }
    if (this.introRemaining > 0 && !input.chapterComplete) {
      // Smoothly taper off during the final 1.0s of the intro window
      const introWeight = Math.min(1, this.introRemaining / 1.0);
      target = Math.max(target, 0.85 * introWeight);
    }
    if (!input.chapterComplete && input.idleSeconds >= this.cfg.idleThresholdSeconds) {
      const ramp = Math.min(1, (input.idleSeconds - this.cfg.idleThresholdSeconds) / 1.5);
      target = Math.max(target, 0.25 + ramp * 0.62);
    }
    if (!input.chapterComplete && this.lookAwaySeconds >= this.cfg.lookAwayThresholdSeconds) {
      const ramp = Math.min(1, (this.lookAwaySeconds - this.cfg.lookAwayThresholdSeconds) / 1.2);
      target = Math.max(target, 0.3 + ramp * 0.62);
    }
    target = Math.max(target, this.pulseValue);
    target = Math.max(0, Math.min(1, target));

    // Asymmetric envelope: crisp rise on triggers, smooth calm decay back to resting glow
    const rate = target > this.intensity ? this.cfg.risePerSec : this.cfg.decayPerSec;
    const stepAmt = rate * dt;
    if (target > this.intensity) {
      this.intensity = Math.min(target, this.intensity + stepAmt);
    } else {
      this.intensity = Math.max(target, this.intensity - stepAmt);
    }

    const motionScale = input.reducedMotion ? 0.45 : 1.0;
    const visualIntensity = this.intensity * motionScale;
    const streamActive = this.intensity > this.cfg.restFloor + 0.04;

    return {
      rawIntensity: this.intensity,
      visualIntensity,
      streamActive,
      lookAwaySeconds: this.lookAwaySeconds,
      introActive: this.introRemaining > 0,
    };
  }
}
