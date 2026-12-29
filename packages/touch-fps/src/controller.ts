import { clamp, mapThumbstick, mapTouchLook } from "@demos/core";
import {
  DEFAULT_TOUCH_FPS_CONFIG,
  type PedalId,
  type Point2D,
  type StickBounds,
  type TouchFpsConfig,
  type TouchFpsState,
} from "./types.ts";

/**
 * Pure, DOM-free multi-touch FPS input controller.
 *
 * Manages pointer-ID-isolated routing for:
 * - A floating virtual thumbstick (spawns at touch origin) with deadzone + forward auto-sprint
 * - Drag-to-look (smooth yaw/pitch with sensitivity, invert-Y, and gentle flick acceleration)
 * - Simultaneous FIRE hold + drag-to-aim tracking
 * - Generic hold buttons and vehicle throttle/brake pedals
 *
 * Every active pointer ID is released cleanly via `endPointer`, `cancelPointer`, or `lostCapture`
 * so a dropped gesture never freezes turning or movement.
 */
export class TouchFpsController {
  private cfg: TouchFpsConfig;
  private stickId: number | null = null;
  private stickOrigin: Point2D = { x: 0, y: 0 };
  private stickOffset: Point2D = { x: 0, y: 0 };
  private moveX = 0;
  private moveY = 0;
  private stickMag = 0;
  private autoSprint = false;

  private lookId: number | null = null;
  private lookLast: Point2D = { x: 0, y: 0 };

  private fireId: number | null = null;
  private fireLast: Point2D = { x: 0, y: 0 };

  private pendingYaw = 0;
  private pendingPitch = 0;
  private carryYaw = 0;
  private carryPitch = 0;

  private readonly buttonOwners = new Map<string, number>();
  private readonly pedalOwners: Record<PedalId, number | null> = { throttle: null, brake: null };

  constructor(config: Partial<TouchFpsConfig> = {}) {
    this.cfg = { ...DEFAULT_TOUCH_FPS_CONFIG, ...config };
  }

  get config(): Readonly<TouchFpsConfig> {
    return this.cfg;
  }

  updateConfig(patch: Partial<TouchFpsConfig>): void {
    this.cfg = { ...this.cfg, ...patch };
    if (!this.cfg.autoSprintEnabled) this.autoSprint = false;
  }

  // ---- Floating left thumbstick -----------------------------------------

  startStick(pointerId: number, x: number, y: number, bounds?: StickBounds): boolean {
    if (this.stickId !== null) return false;
    this.stickId = pointerId;
    const ox = bounds ? clamp(x, bounds.minX, bounds.maxX) : x;
    const oy = bounds ? clamp(y, bounds.minY, bounds.maxY) : y;
    this.stickOrigin = { x: ox, y: oy };
    this.moveStick(pointerId, x, y);
    return true;
  }

  moveStick(pointerId: number, x: number, y: number): boolean {
    if (pointerId !== this.stickId) return false;
    const r = Math.max(24, this.cfg.stickRadius);
    const dx = x - this.stickOrigin.x;
    const dy = y - this.stickOrigin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(r, dist);
    this.stickOffset = {
      x: dist > 1e-4 ? (dx / dist) * clamped : 0,
      y: dist > 1e-4 ? (dy / dist) * clamped : 0,
    };
    const v = mapThumbstick(dx, dy, r, this.cfg.deadzone, this.cfg.curve);
    this.moveX = v.x;
    this.moveY = v.y === 0 ? 0 : -v.y;
    this.stickMag = v.mag;
    this.autoSprint =
      this.cfg.autoSprintEnabled &&
      this.moveY >= this.cfg.sprintThreshold &&
      Math.abs(this.moveX) <= this.cfg.sprintMaxStrafe;
    return true;
  }

  endStick(pointerId: number): boolean {
    if (pointerId !== this.stickId) return false;
    this.stickId = null;
    this.stickOffset = { x: 0, y: 0 };
    this.moveX = 0;
    this.moveY = 0;
    this.stickMag = 0;
    this.autoSprint = false;
    return true;
  }

  // ---- Right-half drag-to-look ------------------------------------------

  startLook(pointerId: number, x: number, y: number): boolean {
    if (this.lookId !== null) return false;
    this.lookId = pointerId;
    this.lookLast = { x, y };
    return true;
  }

  moveLook(pointerId: number, x: number, y: number): boolean {
    if (pointerId !== this.lookId) return false;
    this.accumulateLook(x - this.lookLast.x, y - this.lookLast.y);
    this.lookLast = { x, y };
    return true;
  }

  endLook(pointerId: number): boolean {
    if (pointerId !== this.lookId) return false;
    this.lookId = null;
    return true;
  }

  // ---- Fire button + simultaneous drag-to-aim ---------------------------

  startFire(pointerId: number, x: number, y: number): boolean {
    if (this.fireId !== null) return false;
    this.fireId = pointerId;
    this.fireLast = { x, y };
    return true;
  }

  moveFire(pointerId: number, x: number, y: number): boolean {
    if (pointerId !== this.fireId) return false;
    this.accumulateLook(x - this.fireLast.x, y - this.fireLast.y);
    this.fireLast = { x, y };
    return true;
  }

  endFire(pointerId: number): boolean {
    if (pointerId !== this.fireId) return false;
    this.fireId = null;
    return true;
  }

  // ---- Generic hold buttons and vehicle pedals --------------------------

  startButton(id: string, pointerId: number): boolean {
    if (this.buttonOwners.has(id)) return false;
    this.buttonOwners.set(id, pointerId);
    return true;
  }

  endButton(id: string, pointerId: number): boolean {
    if (this.buttonOwners.get(id) !== pointerId) return false;
    this.buttonOwners.delete(id);
    return true;
  }

  isButtonHeld(id: string): boolean {
    return this.buttonOwners.has(id);
  }

  startPedal(pedal: PedalId, pointerId: number): boolean {
    if (this.pedalOwners[pedal] !== null) return false;
    this.pedalOwners[pedal] = pointerId;
    return true;
  }

  endPedal(pedal: PedalId, pointerId: number): boolean {
    if (this.pedalOwners[pedal] !== pointerId) return false;
    this.pedalOwners[pedal] = null;
    return true;
  }

  // ---- Unified pointer cancellation & lost capture cleanup --------------

  /**
   * Releases every channel owned by `pointerId` (use on pointercancel, lostpointercapture, or
   * fallback window pointerup). Returns true if any channel was cleared.
   */
  releasePointer(pointerId: number): boolean {
    let changed = false;
    if (this.endStick(pointerId)) changed = true;
    if (this.endLook(pointerId)) changed = true;
    if (this.endFire(pointerId)) changed = true;
    if (this.endPedal("throttle", pointerId)) changed = true;
    if (this.endPedal("brake", pointerId)) changed = true;
    for (const [id, owner] of this.buttonOwners) {
      if (owner === pointerId) {
        this.buttonOwners.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  releaseAll(): void {
    this.stickId = null;
    this.stickOffset = { x: 0, y: 0 };
    this.moveX = 0;
    this.moveY = 0;
    this.stickMag = 0;
    this.autoSprint = false;
    this.lookId = null;
    this.fireId = null;
    this.pendingYaw = 0;
    this.pendingPitch = 0;
    this.carryYaw = 0;
    this.carryPitch = 0;
    this.buttonOwners.clear();
    this.pedalOwners.throttle = null;
    this.pedalOwners.brake = null;
  }

  // ---- Look delta consumption -------------------------------------------

  private accumulateLook(rawDx: number, rawDy: number): void {
    const clamped = mapTouchLook(rawDx, rawDy, 1, this.cfg.maxLookStep);
    const speedPx = Math.hypot(clamped.x, clamped.y);
    // Gentle flick acceleration keeps slow aiming precise while letting quick swipes turn 180°.
    const accel = 1 + clamp(speedPx / 42, 0, 1.4) * this.cfg.acceleration;
    const radPerPx = this.cfg.lookBaseRadPerPx * this.cfg.sensitivity * accel;
    const signY = this.cfg.invertY ? -1 : 1;
    // Drag right -> negative yaw delta (turns camera right); drag up (negative dy) -> positive pitch delta.
    this.pendingYaw -= clamped.x * radPerPx;
    this.pendingPitch -= clamped.y * radPerPx * this.cfg.verticalScale * signY;
  }

  /**
   * Returns smoothed yaw/pitch deltas in radians accumulated since the previous frame.
   */
  consumeLook(dt: number): { dYaw: number; dPitch: number; active: boolean } {
    const active = Math.abs(this.pendingYaw) + Math.abs(this.pendingPitch) > 1e-6;
    this.carryYaw += this.pendingYaw;
    this.carryPitch += this.pendingPitch;
    this.pendingYaw = 0;
    this.pendingPitch = 0;

    const smooth = clamp(this.cfg.smoothing, 0, 0.9);
    const safeDt = clamp(dt, 1 / 240, 0.1);
    const k = smooth > 0 ? 1 - Math.exp((-safeDt * 60 * (1 - smooth)) / (0.35 + smooth)) : 1;
    const dYaw = this.carryYaw * k;
    const dPitch = this.carryPitch * k;
    this.carryYaw -= dYaw;
    this.carryPitch -= dPitch;

    if (Math.abs(this.carryYaw) < 1e-6) this.carryYaw = 0;
    if (Math.abs(this.carryPitch) < 1e-6) this.carryPitch = 0;

    return { dYaw, dPitch, active: active || Math.abs(dYaw) + Math.abs(dPitch) > 1e-6 };
  }

  get driveThrottle(): number {
    const hasThrottle = this.pedalOwners.throttle !== null;
    const hasBrake = this.pedalOwners.brake !== null;
    if (hasThrottle || hasBrake) return (hasThrottle ? 1 : 0) - (hasBrake ? 1 : 0);
    return this.moveY;
  }

  getState(): TouchFpsState {
    return {
      stickActive: this.stickId !== null,
      stickOrigin: { ...this.stickOrigin },
      stickOffset: { ...this.stickOffset },
      moveX: this.moveX,
      moveY: this.moveY,
      stickMag: this.stickMag,
      autoSprint: this.autoSprint,
      lookActive: this.lookId !== null,
      firing: this.fireId !== null,
      fireDragging: this.fireId !== null,
      throttle: this.pedalOwners.throttle !== null,
      brake: this.pedalOwners.brake !== null,
      driveThrottle: this.driveThrottle,
      heldButtons: [...this.buttonOwners.keys()],
    };
  }
}
