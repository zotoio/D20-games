import type { InputModality } from "./types.ts";

export interface ModalityOptions {
  /** Initial touch-capable hint (e.g. from probeTouchEnvironment()). */
  initialTouch: boolean;
  /** Milliseconds after a touch event during which synthesized mouse events are ignored. */
  touchMouseGuardMs?: number;
  /** Minimum physical mouse travel (px) required to switch from touch back to mouse mode. */
  mouseMoveThresholdPx?: number;
  /** Callback fired whenever `touchActive` changes. */
  onChange?: (modality: InputModality, touchActive: boolean) => void;
}

/**
 * Tracks whether the player is actively using touch or a physical input device
 * (keyboard, mouse, gamepad), automatically showing/hiding on-screen touch controls.
 */
export class InputModalityTracker {
  private modality: InputModality;
  private lastTouchAt = Number.NEGATIVE_INFINITY;
  private readonly guardMs: number;
  private readonly mouseThreshold: number;
  private readonly onChange: ((modality: InputModality, touchActive: boolean) => void) | undefined;

  constructor(options: ModalityOptions) {
    this.modality = options.initialTouch ? "touch" : "mouse";
    this.guardMs = options.touchMouseGuardMs ?? 750;
    this.mouseThreshold = options.mouseMoveThresholdPx ?? 6;
    this.onChange = options.onChange;
  }

  get current(): InputModality {
    return this.modality;
  }

  get touchActive(): boolean {
    return this.modality === "touch";
  }

  /** Returns true when synthesized mouse events following touch should be suppressed. */
  shouldIgnoreMouse(now: number): boolean {
    return now - this.lastTouchAt < this.guardMs;
  }

  onTouch(now: number): boolean {
    this.lastTouchAt = now;
    return this.set("touch");
  }

  onKeyboard(): boolean {
    return this.set("keyboard");
  }

  /** Switches to mouse mode only if outside the post-touch guard and above jitter threshold. */
  onMouse(now: number, travelPx = this.mouseThreshold): boolean {
    if (this.shouldIgnoreMouse(now)) return false;
    if (travelPx < this.mouseThreshold) return false;
    return this.set("mouse");
  }

  onGamepad(): boolean {
    return this.set("gamepad");
  }

  private set(next: InputModality): boolean {
    if (this.modality === next) return false;
    const wasTouch = this.touchActive;
    this.modality = next;
    if (wasTouch !== this.touchActive) this.onChange?.(next, this.touchActive);
    return true;
  }
}

/** Returns true when any connected gamepad reports meaningful button or stick activity. */
export function hasActiveGamepadInput(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return false;
  try {
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (!pad?.connected) continue;
      if (pad.buttons.some((b) => b.pressed)) return true;
      if (pad.axes.some((a) => Math.abs(a) > 0.25)) return true;
    }
  } catch {
    return false;
  }
  return false;
}
