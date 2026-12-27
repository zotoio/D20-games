import { clamp, clamp01, lerp } from "@demos/core";

/**
 * Analytical critically/underdamped 2nd-order harmonic spring.
 * Numerically unconditional for any positive `dt` so frame spikes never explode.
 */
export class Spring1D {
  value: number;
  velocity = 0;

  constructor(initial = 0) {
    this.value = initial;
  }

  /** Advances toward `target` with natural frequency `omega` (rad/s) and damping ratio `zeta` (1 = critical, <1 = springy overshoot). */
  step(target: number, dt: number, omega = 12, zeta = 0.85): number {
    const h = Math.min(Math.max(dt, 0), 0.1);
    if (h <= 0) return this.value;
    const x0 = this.value - target;
    const v0 = this.velocity;
    const w = Math.max(0.01, omega);
    const z = Math.max(0.05, zeta);
    if (z < 0.999) {
      const wd = w * Math.sqrt(1 - z * z);
      const decay = Math.exp(-z * w * h);
      const cos = Math.cos(wd * h);
      const sin = Math.sin(wd * h);
      const b = (v0 + z * w * x0) / wd;
      this.value = target + decay * (x0 * cos + b * sin);
      this.velocity = decay * ((b * wd - z * w * x0) * cos - (x0 * wd + z * w * b) * sin);
    } else {
      const decay = Math.exp(-w * h);
      const c2 = v0 + w * x0;
      this.value = target + decay * (x0 + c2 * h);
      this.velocity = decay * (v0 - c2 * w * h);
    }
    return this.value;
  }

  impulse(dv: number): void {
    this.velocity += dv;
  }

  reset(value = 0): void {
    this.value = value;
    this.velocity = 0;
  }
}

export class Spring2D {
  readonly x: Spring1D;
  readonly y: Spring1D;

  constructor(x = 0, y = 0) {
    this.x = new Spring1D(x);
    this.y = new Spring1D(y);
  }

  step(tx: number, ty: number, dt: number, omega = 12, zeta = 0.85): void {
    this.x.step(tx, dt, omega, zeta);
    this.y.step(ty, dt, omega, zeta);
  }

  impulse(dx: number, dy: number): void {
    this.x.impulse(dx);
    this.y.impulse(dy);
  }
}

export interface BipedInput {
  dt: number;
  /** Local forward speed (m/s). */
  fwd: number;
  /** Local lateral strafe speed (m/s). */
  side: number;
  /** Yaw turn rate (rad/s) for banking lean & follow-through. */
  turnRate: number;
  crouch: boolean;
  air: boolean;
  seated: boolean;
  idle: boolean;
  /** Optional landing or flinch impulse (0..1). */
  flinch?: number;
}

export interface BipedState {
  phase: number;
  moving: number;
  run: number;
  crouch: number;
  /** Vertical pelvic drop/bounce offset (m). */
  hipBob: number;
  /** Lateral weight-transfer shift (m). */
  hipShiftX: number;
  /** Forward/back pelvic pitch (rad). */
  hipPitch: number;
  /** Pelvic roll as stance foot absorbs weight (rad). */
  hipRoll: number;
  /** Pelvic yaw twist along stride (rad). */
  hipYaw: number;
  /** Upper torso forward acceleration & sprint lean (rad). */
  torsoPitch: number;
  /** Upper torso counter-rotation opposite to pelvis (rad). */
  torsoYaw: number;
  /** Banking lean into turns and lateral strafes (rad). */
  torsoRoll: number;
  /** Subtle thoracic breathing expansion (0..1). */
  breath: number;
  /** Subtle natural head look-around drift when idle (rad). */
  idleLookYaw: number;
  idleLookPitch: number;
  /** Landing/impact knee compression dip (m). */
  landDip: number;
}

/**
 * Natural humanoid locomotion & weight-transfer solver.
 * Couples gait phase, double-peak pelvic bounce, stance weight shift,
 * pelvic/thoracic counter-rotation, banking turn lean, breathing, and idle micro-life.
 */
export class BipedGait {
  phase = 0;
  time: number;
  private readonly crouchS = new Spring1D(0);
  private readonly moveS = new Spring1D(0);
  private readonly runS = new Spring1D(0);
  private readonly leanPitch = new Spring1D(0);
  private readonly leanRoll = new Spring1D(0);
  private readonly landS = new Spring1D(0);
  private wasAir = false;
  private prevFwd = 0;

  constructor(seed = 0) {
    this.time = seed;
  }

  update(i: BipedInput): BipedState {
    const dt = Math.min(Math.max(i.dt, 0), 0.1);
    this.time += dt;
    const speed = Math.hypot(i.fwd, i.side);
    const moving = this.moveS.step(i.seated || i.air ? 0 : clamp01(speed / 2.2), dt, 10, 0.9);
    const run = this.runS.step(i.seated || i.air ? 0 : clamp01((speed - 3.8) / 3.2), dt, 9, 0.88);
    const crouch = this.crouchS.step(i.crouch && !i.seated ? 1 : 0, dt, 11, 0.86);

    if (this.wasAir && !i.air && !i.seated) this.landS.impulse(-1.45);
    this.wasAir = i.air;
    const landDip = clamp(this.landS.step(0, dt, 14, 0.65), -0.18, 0.04);

    if (!i.seated && !i.air) {
      const strideLen = lerp(1.45, 2.55, run);
      this.phase = (this.phase + (speed * dt * Math.PI) / strideLen) % (Math.PI * 200);
    }

    const accel = dt > 1e-4 ? clamp((i.fwd - this.prevFwd) / dt, -14, 14) : 0;
    this.prevFwd = i.fwd;

    const targetPitch = i.seated
      ? 0.06
      : -(run * 0.19 + moving * 0.055 + crouch * 0.24 + clamp(accel * 0.012, -0.09, 0.12));
    const targetRoll = i.seated
      ? 0
      : clamp(-i.side * 0.024 - i.turnRate * Math.min(speed, 7) * 0.018, -0.22, 0.22);

    const torsoPitch = this.leanPitch.step(targetPitch, dt, 8.5, 0.78);
    const torsoRoll = this.leanRoll.step(targetRoll, dt, 9, 0.78);

    const c = this.phase;
    const breathWave = 0.5 + 0.5 * Math.sin(this.time * 1.65) + 0.15 * Math.sin(this.time * 3.3);
    const breath = breathWave * lerp(1, 1.55, run);

    // Subtle organic weight shift from foot to foot while standing idle.
    const idleBlend = (1 - moving) * (i.seated ? 0 : 1) * (i.idle ? 1 : 0.35);
    const idleShift = Math.sin(this.time * 0.46) * 0.026 * idleBlend;
    const idleRoll = Math.sin(this.time * 0.46 + 0.2) * 0.032 * idleBlend;

    // Double-frequency vertical bounce: hips drop on double-support / heel strike, rise over mid-stance.
    const strideBounce = (-Math.abs(Math.sin(c)) * lerp(0.032, 0.065, run) + Math.cos(c * 2) * 0.012 * run) * moving;
    const hipBob = strideBounce + breath * 0.0045 + landDip;
    const hipShiftX = Math.cos(c) * lerp(0.024, 0.034, run) * moving + idleShift;
    const hipYaw = Math.sin(c) * lerp(0.09, 0.16, run) * moving;
    const hipRoll = Math.cos(c) * lerp(0.038, 0.068, run) * moving + idleRoll;
    const hipPitch = i.seated ? 0 : -run * 0.08 - crouch * 0.18 + landDip * 0.6;

    const flinch = i.flinch ?? 0;
    const torsoYaw = -Math.sin(c) * lerp(0.11, 0.22, run) * moving + flinch * 0.18;

    // Slow natural saccade-like gaze drift when idle.
    const idleLookYaw =
      idleBlend * (Math.sin(this.time * 0.37) * 0.26 + Math.sin(this.time * 0.89 + 1.4) * 0.12);
    const idleLookPitch =
      idleBlend * (Math.sin(this.time * 0.29 + 0.7) * 0.06 + Math.cos(this.time * 0.73) * 0.03);

    return {
      phase: c,
      moving,
      run,
      crouch,
      hipBob,
      hipShiftX,
      hipPitch,
      hipRoll,
      hipYaw,
      torsoPitch: torsoPitch + breath * 0.012 - flinch * 0.22,
      torsoYaw,
      torsoRoll,
      breath,
      idleLookYaw,
      idleLookPitch,
      landDip,
    };
  }
}

export interface WeaponSpringInput {
  dt: number;
  lookX: number;
  lookY: number;
  aim: number;
  speed: number;
  grounded: boolean;
  vy: number;
  sprinting: boolean;
  swayScale?: number;
}

export interface WeaponSpringOutput {
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

/**
 * 6-DOF spring-damper inertia for first-person weapons and EVA tools:
 * gives tactile barrel weight on mouse turn, punchy recoil kick with damped rebound,
 * breathing figure-8 idle, and landing impact follow-through.
 */
export class WeaponMotionSpring {
  private readonly swayX = new Spring1D(0);
  private readonly swayY = new Spring1D(0);
  private readonly kickZ = new Spring1D(0);
  private readonly kickPitch = new Spring1D(0);
  private readonly kickRoll = new Spring1D(0);
  private readonly dropY = new Spring1D(0);
  private time = 0;
  private wasGrounded = true;

  impulse(kickBack: number, pitchKick: number, rollKick: number): void {
    this.kickZ.impulse(kickBack * 12);
    this.kickPitch.impulse(pitchKick * 11);
    this.kickRoll.impulse(rollKick * 14);
  }

  step(i: WeaponSpringInput): WeaponSpringOutput {
    const dt = Math.min(Math.max(i.dt, 0), 0.1);
    this.time += dt;
    const scale = (1 - i.aim * 0.85) * (i.swayScale ?? 1);

    if (!this.wasGrounded && i.grounded) {
      this.dropY.impulse(-clamp(Math.abs(i.vy) * 0.085, 0.12, 0.55));
    }
    this.wasGrounded = i.grounded;

    const sx = this.swayX.step(clamp(-i.lookX * 0.0014, -0.055, 0.055), dt, 13, 0.72) * scale;
    const sy = this.swayY.step(clamp(i.lookY * 0.0014, -0.048, 0.048), dt, 13, 0.72) * scale;
    const kz = clamp(this.kickZ.step(0, dt, 22, 0.62), -0.02, 0.11);
    const kp = clamp(this.kickPitch.step(0, dt, 19, 0.58), -0.06, 0.24);
    const kr = clamp(this.kickRoll.step(0, dt, 18, 0.56), -0.14, 0.14);
    const dy = clamp(this.dropY.step(i.grounded ? 0 : clamp(-i.vy * 0.0028, -0.022, 0.032), dt, 15, 0.66), -0.07, 0.035);

    // Organic Lissajous figure-8 breathing sway.
    const breathX = Math.sin(this.time * 0.92) * 0.0022 * scale;
    const breathY = Math.sin(this.time * 1.84) * 0.0028 * scale;
    const sprintRoll = i.sprinting ? 0.06 : 0;

    return {
      posX: sx + breathX,
      posY: sy + breathY + dy,
      posZ: kz * lerp(1, 0.55, i.aim),
      rotX: kp * lerp(1, 0.32, i.aim) + sy * 1.75 + dy * 1.2,
      rotY: sx * 2.1,
      rotZ: kr * lerp(1, 0.4, i.aim) + sx * 1.55 + sprintRoll,
    };
  }
}

export interface ChassisInput {
  dt: number;
  speed: number;
  steer: number;
  accel: number;
  grounded: boolean;
  bump?: number;
}

export interface ChassisPose {
  heave: number;
  pitch: number;
  roll: number;
}

/** Spring-damper vehicle suspension & weight transfer for rovers and off-road craft. */
export class ChassisSpring {
  private readonly heaveS = new Spring1D(0);
  private readonly pitchS = new Spring1D(0);
  private readonly rollS = new Spring1D(0);
  private wasGrounded = true;

  step(i: ChassisInput): ChassisPose {
    const dt = Math.min(Math.max(i.dt, 0), 0.1);
    if (!this.wasGrounded && i.grounded) {
      this.heaveS.impulse(-1.4);
      this.pitchS.impulse(-0.45);
    }
    this.wasGrounded = i.grounded;
    if (i.bump) this.heaveS.impulse(i.bump);

    const lateralG = clamp(i.steer * i.speed * 0.022, -0.22, 0.22);
    const squat = clamp(i.accel * 0.009, -0.14, 0.14);

    return {
      heave: clamp(this.heaveS.step(0, dt, 12.5, 0.52), -0.22, 0.18),
      pitch: clamp(this.pitchS.step(squat, dt, 9.5, 0.58), -0.18, 0.18),
      roll: clamp(this.rollS.step(lateralG, dt, 10, 0.56), -0.24, 0.24),
    };
  }
}
