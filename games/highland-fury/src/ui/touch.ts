import {
  detectTouchCapable,
  mapThumbstick,
  mapTouchLook,
  probeTouchEnvironment,
  splitTouchZone,
} from "@demos/core";

export interface HighlandTouchCallbacks {
  readonly onAudioUnlock: () => void;
  readonly onMove: (forward: number, strafe: number) => void;
  readonly onLookDelta: (yawDelta: number, pitchDelta: number) => void;
  readonly onDirectBrushAtNdc: (ndcX: number, ndcY: number) => boolean;
  readonly onBrush: () => void;
  readonly onFeed: () => void;
  readonly onMooShockwave: () => void;
  readonly onDash: () => void;
  readonly onCharge: () => void;
  readonly onRecenterCamera: () => void;
  readonly onSelectBrushSlot: (slot: 1 | 2 | 3) => void;
  readonly onTogglePause: () => void;
  readonly onToggleLineage: () => void;
  readonly onSkipIntro: () => void;
}

export const TOUCH_LOOK_SENSITIVITY_MIN = 0.4;
export const TOUCH_LOOK_SENSITIVITY_MAX = 2.4;
export const TOUCH_LOOK_SENSITIVITY_DEFAULT = 1;
const BASE_YAW_RAD_PER_PX = 0.0052;
const BASE_PITCH_RAD_PER_PX = 0.0042;
const MAX_LOOK_STEP_PX = 90;
const STICK_RADIUS_PX = 52;
const TAP_MAX_TRAVEL_PX = 14;
const TAP_MAX_MS = 350;

/** Maps a thumbstick pixel offset to Highland Fury axes (forward+, strafe right+). */
export function mapHighlandStick(
  dx: number,
  dy: number,
  radius: number,
): { forward: number; strafe: number; mag: number } {
  const v = mapThumbstick(dx, dy, radius, 0.14, 1.25);
  return { forward: v.y === 0 ? 0 : -v.y, strafe: v.x, mag: v.mag };
}

/** Maps a touch drag delta in pixels to clamped yaw/pitch radians (smooth, jump-free). */
export function mapHighlandLook(
  dx: number,
  dy: number,
  sensitivity = TOUCH_LOOK_SENSITIVITY_DEFAULT,
): { yaw: number; pitch: number } {
  const safeSens = Number.isFinite(sensitivity)
    ? Math.max(TOUCH_LOOK_SENSITIVITY_MIN, Math.min(TOUCH_LOOK_SENSITIVITY_MAX, sensitivity))
    : TOUCH_LOOK_SENSITIVITY_DEFAULT;
  // Pass MAX_LOOK_STEP_PX (in pixels) as maxStep — never pitch sensitivity!
  const px = mapTouchLook(dx, dy, safeSens, MAX_LOOK_STEP_PX);
  return {
    yaw: px.x * BASE_YAW_RAD_PER_PX,
    pitch: px.y * BASE_PITCH_RAD_PER_PX,
  };
}

/** Classifies a touch X coordinate into left half (floating thumbstick) or right half (look / tap-to-brush). */
export function classifyHighlandTouchZone(clientX: number, viewportWidth: number): "left" | "right" {
  return splitTouchZone(clientX, viewportWidth, 0.5);
}

/** Re-exported touch detection helper honoring `@demos/core`. */
export { detectTouchCapable };

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
  ariaLabel?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  if (ariaLabel) node.setAttribute("aria-label", ariaLabel);
  return node;
}

function safeCapture(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Synthetic or already-released pointers can throw here; ignore safely.
  }
}

/**
 * Mobile FPS touchscreen controls for Highland Fury:
 * - Left half: floating virtual thumbstick (appears wherever the left thumb lands, with deadzone)
 * - Right half: smooth yaw + pitch drag-to-look bound directly on the 3D canvas (no blocking div!)
 * - Multi-touch safe: separate pointerIds for simultaneous move + look
 * - Quick tap on right half directly brushes the targeted cow
 * - Thumb-reachable >=56px action buttons (primary BRUSH, FEED, DASH, MOO, contextual RAGE)
 * - Compact 1/2/3 brush chips and small PAUSE / HERD / CAM / SKIP top pills
 * - Safe pointer reset on hide, tab blur, visibilitychange, and orientation changes
 */
export class HighlandTouchControls {
  readonly root: HTMLDivElement;
  private readonly cb: HighlandTouchCallbacks;
  private readonly canvas: HTMLCanvasElement;
  private readonly abort = new AbortController();
  private readonly stickBase: HTMLDivElement;
  private readonly stickKnob: HTMLSpanElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly mooBtn: HTMLButtonElement;
  private readonly rageBtn: HTMLButtonElement;
  private readonly brushBtns: HTMLButtonElement[] = [];
  private enabled: boolean;
  private visible = false;
  private sensitivity = TOUCH_LOOK_SENSITIVITY_DEFAULT;
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0, r: STICK_RADIUS_PX };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private lookTravel = 0;
  private lookStartMs = 0;

  constructor(canvas: HTMLCanvasElement, cb: HighlandTouchCallbacks) {
    this.canvas = canvas;
    this.cb = cb;
    this.enabled = probeTouchEnvironment();

    this.stickKnob = makeEl("span", "hf-touch-knob");
    this.stickBase = makeEl("div", "hf-touch-stick-base", undefined, "Floating movement thumbstick");
    this.stickBase.appendChild(this.stickKnob);

    const topBar = makeEl("div", "hf-touch-top");
    this.skipBtn = makeEl("button", "hf-touch-pill hf-touch-skip", "SKIP", "Skip intro to beach");
    this.skipBtn.type = "button";
    this.skipBtn.hidden = true;
    const pauseBtn = makeEl("button", "hf-touch-pill", "PAUSE", "Pause game");
    pauseBtn.type = "button";
    const lineageBtn = makeEl("button", "hf-touch-pill", "HERD", "Toggle lineage panel");
    lineageBtn.type = "button";
    const camBtn = makeEl("button", "hf-touch-pill", "CAM", "Recenter camera");
    camBtn.type = "button";
    topBar.append(this.skipBtn, pauseBtn, lineageBtn, camBtn);

    const brushBar = makeEl("div", "hf-touch-brushes");
    for (const [slot, label] of [
      [1, "1 OAK"],
      [2, "2 AMP"],
      [3, "3 KELP"],
    ] as const) {
      const b = makeEl("button", "hf-touch-pill hf-touch-brush-slot", label, `Equip brush ${slot}`);
      b.type = "button";
      b.addEventListener(
        "pointerdown",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.cb.onAudioUnlock();
          this.cb.onSelectBrushSlot(slot);
        },
        { signal: this.abort.signal },
      );
      brushBar.appendChild(b);
      this.brushBtns.push(b);
    }

    const actions = makeEl("div", "hf-touch-actions");
    this.rageBtn = makeEl("button", "hf-touch-btn hf-touch-rage", "RAGE", "Rage charge");
    this.rageBtn.type = "button";
    this.rageBtn.hidden = true;
    const feedBtn = makeEl("button", "hf-touch-btn hf-touch-feed", "FEED", "Feed or plant");
    feedBtn.type = "button";
    const dashBtn = makeEl("button", "hf-touch-btn hf-touch-dash", "DASH", "Dodge dash");
    dashBtn.type = "button";
    this.mooBtn = makeEl("button", "hf-touch-btn hf-touch-moo", "MOO", "Herd Moo Shockwave");
    this.mooBtn.type = "button";
    const brushBtn = makeEl("button", "hf-touch-btn hf-touch-brush", "BRUSH", "Brush Highland cow");
    brushBtn.type = "button";
    actions.append(this.rageBtn, feedBtn, dashBtn, this.mooBtn, brushBtn);

    this.root = makeEl("div", "hf-touch-ui");
    this.root.hidden = true;
    this.root.append(this.stickBase, topBar, brushBar, actions);

    const sig = { signal: this.abort.signal };
    const bindActionTap = (btn: HTMLButtonElement, fn: () => void) => {
      btn.addEventListener(
        "pointerdown",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.cb.onAudioUnlock();
          fn();
        },
        sig,
      );
    };
    // Modal-opening pills trigger on click so releasing a finger never clicks through onto the new modal.
    const bindUiClick = (btn: HTMLButtonElement, fn: () => void) => {
      btn.addEventListener(
        "click",
        (e) => {
          e.stopPropagation();
          this.cb.onAudioUnlock();
          fn();
        },
        sig,
      );
    };

    bindUiClick(this.skipBtn, () => this.cb.onSkipIntro());
    bindUiClick(pauseBtn, () => this.cb.onTogglePause());
    bindUiClick(lineageBtn, () => this.cb.onToggleLineage());
    bindActionTap(camBtn, () => this.cb.onRecenterCamera());
    bindActionTap(brushBtn, () => this.cb.onBrush());
    bindActionTap(feedBtn, () => this.cb.onFeed());
    bindActionTap(this.mooBtn, () => this.cb.onMooShockwave());
    bindActionTap(dashBtn, () => this.cb.onDash());
    bindActionTap(this.rageBtn, () => this.cb.onCharge());

    // Passive audio unlock on first touch anywhere (iOS Safari / mobile Chrome requirement!)
    window.addEventListener(
      "touchstart",
      () => {
        this.cb.onAudioUnlock();
      },
      { passive: true, signal: this.abort.signal },
    );

    // Block iOS Safari pinch-zoom gestures during active touch gameplay.
    const blockPinch = (e: Event) => {
      if (this.visible) e.preventDefault();
    };
    window.addEventListener("gesturestart", blockPinch, { passive: false, signal: this.abort.signal });
    window.addEventListener("gesturechange", blockPinch, { passive: false, signal: this.abort.signal });

    window.addEventListener("blur", () => this.cancelActivePointers(), sig);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) this.cancelActivePointers();
      },
      sig,
    );

    // Unified multi-touch FPS input directly on the 3D canvas:
    // - Left half spawns a floating virtual thumbstick under the thumb
    // - Right half smoothly rotates camera yaw + pitch (quick tap brushes the targeted cow)
    this.canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.visible || !this.enabled || e.pointerType === "mouse") return;
        this.cb.onAudioUnlock();
        const zone = classifyHighlandTouchZone(e.clientX, window.innerWidth);
        if (zone === "left") {
          if (this.stickId !== null) return;
          this.stickId = e.pointerId;
          const margin = STICK_RADIUS_PX + 10;
          const cx = Math.max(margin, Math.min(window.innerWidth - margin, e.clientX));
          const cy = Math.max(margin, Math.min(window.innerHeight - margin, e.clientY));
          this.stickOrigin = { x: cx, y: cy, r: STICK_RADIUS_PX };
          this.stickBase.classList.add("floating");
          this.stickBase.style.left = `${cx}px`;
          this.stickBase.style.top = `${cy}px`;
          this.stickKnob.style.transform = "translate3d(0,0,0)";
          safeCapture(this.canvas, e.pointerId);
          this.updateStick(e.clientX, e.clientY);
          return;
        }
        if (this.lookId === null) {
          this.lookId = e.pointerId;
          this.lookLast = { x: e.clientX, y: e.clientY };
          this.lookTravel = 0;
          this.lookStartMs = performance.now();
          safeCapture(this.canvas, e.pointerId);
        }
      },
      sig,
    );

    this.canvas.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId === this.stickId) {
          e.preventDefault();
          this.updateStick(e.clientX, e.clientY);
          return;
        }
        if (e.pointerId === this.lookId) {
          e.preventDefault();
          const dx = e.clientX - this.lookLast.x;
          const dy = e.clientY - this.lookLast.y;
          this.lookLast = { x: e.clientX, y: e.clientY };
          this.lookTravel += Math.hypot(dx, dy);
          const look = mapHighlandLook(dx, dy, this.sensitivity);
          this.cb.onLookDelta(look.yaw, look.pitch);
        }
      },
      sig,
    );

    const endPointer = (e: PointerEvent, allowTapBrush: boolean) => {
      if (e.pointerId === this.stickId) {
        this.resetStick();
        return;
      }
      if (e.pointerId === this.lookId) {
        const wasQuickTap =
          allowTapBrush && this.lookTravel < TAP_MAX_TRAVEL_PX && performance.now() - this.lookStartMs < TAP_MAX_MS;
        this.lookId = null;
        this.lookTravel = 0;
        if (wasQuickTap && this.visible) {
          const rect = this.canvas.getBoundingClientRect();
          const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          const ndcY = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
          this.cb.onDirectBrushAtNdc(ndcX, ndcY);
        }
      }
    };
    this.canvas.addEventListener("pointerup", (e) => endPointer(e, true), sig);
    this.canvas.addEventListener("pointercancel", (e) => endPointer(e, false), sig);
    this.canvas.addEventListener("lostpointercapture", (e) => endPointer(e, false), sig);
  }

  get isEnabled(): boolean {
    if (!this.enabled) this.enabled = probeTouchEnvironment();
    return this.enabled;
  }

  setSensitivity(value: number): void {
    this.sensitivity = Number.isFinite(value)
      ? Math.max(TOUCH_LOOK_SENSITIVITY_MIN, Math.min(TOUCH_LOOK_SENSITIVITY_MAX, value))
      : TOUCH_LOOK_SENSITIVITY_DEFAULT;
  }

  private resetStick(): void {
    this.stickId = null;
    this.stickBase.classList.remove("floating");
    this.stickBase.style.left = "";
    this.stickBase.style.top = "";
    this.stickKnob.style.transform = "translate3d(0,0,0)";
    this.cb.onMove(0, 0);
  }

  cancelActivePointers(): void {
    this.resetStick();
    this.lookId = null;
    this.lookTravel = 0;
  }

  private updateStick(clientX: number, clientY: number): void {
    const dx = clientX - this.stickOrigin.x;
    const dy = clientY - this.stickOrigin.y;
    const mapped = mapHighlandStick(dx, dy, this.stickOrigin.r);
    const clampR = this.stickOrigin.r * 0.62;
    const dist = Math.hypot(dx, dy);
    const k = dist > clampR ? clampR / dist : 1;
    this.stickKnob.style.transform = `translate3d(${(dx * k).toFixed(1)}px, ${(dy * k).toFixed(1)}px, 0)`;
    this.cb.onMove(mapped.forward, mapped.strafe);
  }

  sync(visible: boolean, mooReady: boolean, rageReady: boolean, activeBrushIndex: number, isIntro = false): void {
    const nextEnabled = this.isEnabled;
    const shouldShow = nextEnabled && visible;
    if (this.visible && !shouldShow) {
      this.cancelActivePointers();
    }
    this.visible = shouldShow;
    this.root.hidden = !shouldShow;
    this.skipBtn.hidden = !(shouldShow && isIntro);
    this.rageBtn.hidden = !rageReady;
    this.rageBtn.classList.toggle("ready", rageReady);
    this.mooBtn.classList.toggle("ready", mooReady);
    for (let i = 0; i < this.brushBtns.length; i++) {
      this.brushBtns[i]!.classList.toggle("active", i === activeBrushIndex);
    }
  }

  dispose(): void {
    this.cancelActivePointers();
    this.abort.abort();
    this.root.remove();
  }
}
