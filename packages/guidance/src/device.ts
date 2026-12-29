import type { GlyphSet, InputDevice } from "./types.ts";

export interface DeviceProbe {
  readonly maxTouchPoints?: number;
  readonly coarsePointer?: boolean;
  readonly hasGamepad?: boolean;
}

export function inferInitialDevice(probe?: DeviceProbe): InputDevice {
  if (probe) {
    if (probe.hasGamepad) return "gamepad";
    if (probe.coarsePointer && (probe.maxTouchPoints ?? 0) > 0) return "touch";
    return "keyboard";
  }
  try {
    if (typeof navigator !== "undefined") {
      if (typeof navigator.getGamepads === "function") {
        const pads = navigator.getGamepads();
        if (pads?.some((p) => p?.connected)) return "gamepad";
      }
      const coarse =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches;
      if (coarse && (navigator.maxTouchPoints ?? 0) > 0) return "touch";
    }
  } catch {
    // Fallback to keyboard in restricted environments.
  }
  return "keyboard";
}

export function resolveGlyph(glyph: GlyphSet | string, device: InputDevice): string {
  if (typeof glyph === "string") return glyph;
  return glyph[device] || glyph.fallback || glyph.keyboard;
}

export function deviceLabel(device: InputDevice): string {
  switch (device) {
    case "touch":
      return "Touch";
    case "gamepad":
      return "Gamepad";
    default:
      return "Keyboard + Mouse";
  }
}

export class InputDeviceDetector {
  private current: InputDevice;
  private readonly listeners = new Set<(device: InputDevice) => void>();
  private abort: AbortController | null = null;
  private gamepadSelectWasDown = false;

  constructor(initial?: InputDevice | DeviceProbe) {
    if (typeof initial === "string") {
      this.current = initial;
    } else {
      this.current = inferInitialDevice(initial);
    }
  }

  get device(): InputDevice {
    return this.current;
  }

  setDevice(next: InputDevice): void {
    if (this.current === next) return;
    this.current = next;
    for (const fn of this.listeners) fn(next);
  }

  subscribe(fn: (device: InputDevice) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** Attaches passive window event listeners for automatic device switching. */
  attach(target?: Window): void {
    const win = target ?? (typeof window !== "undefined" ? window : undefined);
    if (!win || this.abort) return;
    this.abort = new AbortController();
    const opts = { signal: this.abort.signal, passive: true } as const;

    win.addEventListener(
      "pointerdown",
      (ev) => {
        if (ev.pointerType === "touch") this.setDevice("touch");
        else if (ev.pointerType === "mouse") this.setDevice("keyboard");
      },
      opts,
    );

    win.addEventListener(
      "keydown",
      (ev) => {
        if (!ev.metaKey && !ev.ctrlKey) {
          this.setDevice("keyboard");
        }
      },
      opts,
    );

    win.addEventListener(
      "gamepadconnected",
      () => {
        this.setDevice("gamepad");
      },
      opts,
    );
  }

  /**
   * Polls connected gamepads for active input and returns true on rising edge
   * of the Select/Back button (button index 8) to toggle the Help Codex.
   */
  pollGamepadSelect(): boolean {
    try {
      if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") {
        return false;
      }
      const pads = navigator.getGamepads();
      if (!pads) return false;
      let selectDown = false;
      for (const pad of pads) {
        if (!pad?.connected) continue;
        if (pad.axes.some((a) => Math.abs(a) > 0.35) || pad.buttons.some((b) => b.pressed)) {
          this.setDevice("gamepad");
        }
        if (pad.buttons[8]?.pressed) selectDown = true;
      }
      const rising = selectDown && !this.gamepadSelectWasDown;
      this.gamepadSelectWasDown = selectDown;
      return rising;
    } catch {
      return false;
    }
  }

  dispose(): void {
    this.abort?.abort();
    this.abort = null;
    this.listeners.clear();
  }
}
