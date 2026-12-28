/**
 * Hybrid Stop-Motion Puppet Cadence + Locked 60 fps Hyper-Detail Micro-Motion math utilities.
 *
 * Design signature:
 * - Handcrafted wool-felt puppets (cows, farmers, bull, seagulls, robo-mowers) step on
 *   authentic ~12–14 Hz stop-motion ticks ("on twos/threes") with per-puppet phase offsets.
 * - Gameplay simulation, hit detection, movement, camera, miniature macro tilt-shift,
 *   brushable eye-fringe springs, coastal grass wind, ocean surf, micro-fibers, dust motes,
 *   sea-spray, and slow-motion bullet-time impact physics all stay locked at silky 60 fps.
 */

export const STOP_MOTION = {
  /** Primary stop-motion puppet cadence for Highland cows & wool characters (~12 fps on twos). */
  cowHz: 12,
  /** Stop-motion cadence for knit-sweater rival farmers (`Jed` & `Mae`). */
  farmerHz: 12,
  /** Stop-motion cadence for Rival Bull `Barnacle`. */
  bullHz: 12,
  /** Slightly snappier mechanical stop-motion chatter for boxy weathered-tin robo-mowers (~14 Hz). */
  mowerHz: 14,
  /** Stop-motion wing-beat cadence for coastal seagulls (~14 Hz). */
  gullHz: 14,
  /** Slow-motion bullet-time scale dipped during a high-energy Rage Charge slam (locked 60 fps render). */
  slowMoMinScale: 0.18,
  /** Real-time duration (seconds) of a Rage Charge micro-detail slow-mo impact burst. */
  slowMoDurationSec: 0.42,
} as const;

/**
 * Quantizes continuous time (seconds) onto discrete stop-motion ticks (`hz`, e.g., 12–15 Hz).
 * Per-entity `phaseOffset` ensures handcrafted puppets don't all snap on the exact same frame.
 */
export function quantizeStopMotion(time: number, hz: number = STOP_MOTION.cowHz, phaseOffset = 0): number {
  const safeHz = Math.max(1, hz);
  return Math.floor((time + phaseOffset) * safeHz) / safeHz;
}

/**
 * Quantizes an advancing periodic animation phase (radians) onto discrete stop-motion pose ticks.
 * `stepsPerRad` ~ 2.4–3.2 yields crisp ~12–14 Hz stop-motion pose holds during walking/flapping.
 */
export function quantizePhase(phase: number, stepsPerRad = 2.6, phaseOffset = 0): number {
  const s = Math.max(0.5, stepsPerRad);
  return Math.floor((phase + phaseOffset) * s) / s;
}

/**
 * Gently quantizes a puppet rotation angle (radians) into discrete hand-posed increments
 * so turning puppets feel physically repositioned between frames without jittering gameplay.
 */
export function quantizeAngle(angle: number, stepRad = 0.085): number {
  const s = Math.max(0.005, stepRad);
  return Math.round(angle / s) * s;
}

export interface SpringResult {
  readonly pos: number;
  readonly vel: number;
}

/**
 * Smooth 60 fps damped spring solver for hyper-close micro-motion:
 * - Brushable Highland cow wool-fringe parting (`Cow_Fringe_Brushable` + procedural locks)
 * - First-person wooden bristle brush sweep & camera macro lean-in
 */
export function stepDampedSpring(
  pos: number,
  vel: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): SpringResult {
  const clampedDt = Math.max(0, Math.min(0.05, dt));
  const accel = (target - pos) * stiffness - vel * damping;
  const nextVel = vel + accel * clampedDt;
  const nextPos = pos + nextVel * clampedDt;
  return { pos: nextPos, vel: nextVel };
}

/**
 * Smooth time-dilation curve for microsecond-feel Rage Charge slow-mo impacts:
 * Holds `minScale` (~0.18x) across the dramatic impact peak, then eases smoothly back to `1.0x`.
 */
export function computeSlowMoTimeScale(
  remainingSec: number,
  durationSec: number = STOP_MOTION.slowMoDurationSec,
  minScale: number = STOP_MOTION.slowMoMinScale,
): number {
  if (remainingSec <= 0 || durationSec <= 0) return 1.0;
  const progress = 1 - Math.max(0, Math.min(1, remainingSec / durationSec));
  // Hold crisp bullet-time for the first 52% of the burst, then smoothstep back to full speed
  if (progress <= 0.52) return minScale;
  const t = (progress - 0.52) / 0.48;
  const eased = t * t * (3 - 2 * t);
  return minScale + (1 - minScale) * eased;
}

export interface TiltShiftInput {
  /** Nearest forward-facing subject distance in meters (large values >= 8 m indicate wide coastal vistas). */
  readonly nearestForwardSubjectDist: number;
  /** 0..1 proximity strength for a hero Highland cow close-up / brushing portrait. */
  readonly cowCloseUp: number;
  /** 0..1 camera angular pan/sweep or fast dolly energy. */
  readonly sweepEnergy: number;
  /** 0..1 camera FOV zoom / Rage Charge punch / slow-mo zoom lean-in energy. */
  readonly zoomEnergy: number;
  /** Camera vertical pitch in radians (negative looks slightly down over the coastal diorama). */
  readonly pitchRad: number;
}

export interface TiltShiftProfile {
  /** Vertical UV focal plane center (0..1). */
  readonly focusY: number;
  /** Blur multiplier for `MiniatureTiltShiftPass` (low ~0.28 for crisp cow close-ups; high ~2.8–3.6 for wide/sweeps/zooms). */
  readonly blurStrength: number;
  /** Half-width of the razor-sharp central UV band (wide ~0.36 for cow close-ups; tight ~0.13 for miniature wide/sweeps/zooms). */
  readonly bandHalfWidth: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * Dynamic miniature diorama tilt-shift cinematography profile:
 * - Hero Highland cow close-ups (e.g. brushing close-ups) stay crisp & sharp across wet eyes and wool fringe.
 * - Very wide coastal establishing shots, sweeping pans, and zooms dial up a strong top/bottom miniature blur band.
 */
export function computeTiltShiftProfile(input: TiltShiftInput): TiltShiftProfile {
  const wideShot = clamp01((input.nearestForwardSubjectDist - 4.4) / 4.8);
  const sweep = clamp01(input.sweepEnergy);
  const zoom = clamp01(input.zoomEnergy);
  const cowClose = clamp01(input.cowCloseUp);

  // Sweeps and zooms override stillness; close-up cow portrait suppresses blur so glossy wet eyes & fringe stay razor sharp!
  const dynamicMotion = Math.max(sweep, zoom);
  const wideOrMove = Math.max(wideShot, dynamicMotion);
  const portraitCrisp = clamp01(cowClose * (1 - dynamicMotion * 0.72));

  // Base medium pasture diorama tilt-shift ramps strongly up on wide vistas / sweeps / zooms,
  // and drops down to a gentle edge polish on hero Highland cow close-ups.
  const scenicBlur = 1.35 + wideShot * 1.55 + Math.max(sweep * 1.15, zoom * 1.25);
  const cappedScenicBlur = Math.min(3.55, scenicBlur);
  const blurStrength = cappedScenicBlur * (1 - portraitCrisp) + 0.28 * portraitCrisp;

  // Tight miniature tabletop band (0.125–0.16) on wide shots / sweeps / zooms; generous crisp band (0.36) on close-ups!
  const scenicBand = Math.max(0.125, 0.21 - wideOrMove * 0.08);
  const bandHalfWidth = scenicBand * (1 - portraitCrisp) + 0.36 * portraitCrisp;

  // Focal plane tracks diorama horizon slightly on wide shots, and centers on the cow's eyes & fringe on close-ups.
  const pitchShift = Math.max(-0.07, Math.min(0.07, -input.pitchRad * 0.16));
  const focusY = (0.46 + pitchShift) * (1 - portraitCrisp) + 0.5 * portraitCrisp;

  return { focusY, blurStrength, bandHalfWidth };
}
