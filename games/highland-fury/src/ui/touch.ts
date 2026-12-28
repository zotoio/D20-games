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
}

/** Maps a thumbstick pixel offset to Highland Fury axes (forward+, strafe right+). */
export function mapHighlandStick(
  dx: number,
  dy: number,
  radius: number,
): { forward: number; strafe: number; mag: number } {
  const v = mapThumbstick(dx, dy, radius, 0.14, 1.25);
  return { forward: v.y === 0 ? 0 : -v.y, strafe: v.x, mag: v.mag };
}

/** Classifies a touch X coordinate into left (movement) or right (look / direct brush) zone. */
export function classifyHighlandTouchZone(clientX: number, viewportWidth: number): "left" | "right" {
  return splitTouchZone(clientX, viewportWidth, 0.44);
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

/**
 * Mobile browser & touchscreen controls for Highland Fury:
 * - Left virtual thumbstick (`mapThumbstick`) for 360-degree herding/movement
 * - Right zone drag-to-look (`splitTouchZone` + `mapTouchLook`)
 * - Direct touch brushing/dragging directly onto cows on the 3D canvas!
 * - Ergonomic contextual tap buttons (Moo Shockwave / Dash / Brush / Feed / Rage / Cam / 1-2-3 / Pause / Lineage)
 * - Passive `touchstart` audio unlock
 */
export class HighlandTouchControls {
  readonly root: HTMLDivElement;
  private readonly cb: HighlandTouchCallbacks;
  private readonly canvas: HTMLCanvasElement;
  private readonly abort = new AbortController();
  private readonly stickZone: HTMLDivElement;
  private readonly stickBase: HTMLDivElement;
  private readonly stickKnob: HTMLSpanElement;
  private readonly lookZone: HTMLDivElement;
  private readonly mooBtn: HTMLButtonElement;
  private readonly brushBtns: HTMLButtonElement[] = [];
  private enabled: boolean;
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0, r: 54 };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private lastBrushTouchMs = 0;

  constructor(canvas: HTMLCanvasElement, cb: HighlandTouchCallbacks) {
    this.canvas = canvas;
    this.cb = cb;
    this.enabled = probeTouchEnvironment();

    this.stickKnob = makeEl("span", "hf-touch-knob");
    this.stickBase = makeEl("div", "hf-touch-stick-base");
    this.stickBase.appendChild(this.stickKnob);
    this.stickZone = makeEl("div", "hf-touch-stick-zone", undefined, "Movement thumbstick");
    this.stickZone.appendChild(this.stickBase);

    this.lookZone = makeEl("div", "hf-touch-look-zone", undefined, "Drag to look or swipe over a cow to brush");

    const topBar = makeEl("div", "hf-touch-top");
    const pauseBtn = makeEl("button", "hf-touch-pill", "PAUSE", "Pause game");
    pauseBtn.type = "button";
    const lineageBtn = makeEl("button", "hf-touch-pill", "HERD", "Toggle lineage panel");
    lineageBtn.type = "button";
    const camBtn = makeEl("button", "hf-touch-pill", "CAM", "Recenter camera");
    camBtn.type = "button";
    topBar.append(pauseBtn, lineageBtn, camBtn);

    const brushBar = makeEl("div", "hf-touch-brushes");
    for (const [slot, label] of [
      [1, "1 OAK"],
      [2, "2 AMP"],
      [3, "3 KELP"],
    ] as const) {
      const b = makeEl("button", "hf-touch-pill hf-touch-brush-slot", label, `Equip brush ${slot}`);
      b.type = "button";
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.cb.onAudioUnlock();
        this.cb.onSelectBrushSlot(slot);
      }, { signal: this.abort.signal });
      brushBar.appendChild(b);
      this.brushBtns.push(b);
    }

    const actions = makeEl("div", "hf-touch-actions");
    const feedBtn = makeEl("button", "hf-touch-btn hf-touch-feed", "FEED", "Feed or plant");
    feedBtn.type = "button";
    const dashBtn = makeEl("button", "hf-touch-btn hf-touch-dash", "DASH", "Dodge dash");
    dashBtn.type = "button";
    const rageBtn = makeEl("button", "hf-touch-btn hf-touch-rage", "RAGE", "Rage charge");
    rageBtn.type = "button";
    this.mooBtn = makeEl("button", "hf-touch-btn hf-touch-moo", "MOO", "Herd Moo Shockwave");
    this.mooBtn.type = "button";
    const brushBtn = makeEl("button", "hf-touch-btn hf-touch-brush", "BRUSH", "Brush Highland cow");
    brushBtn.type = "button";
    actions.append(feedBtn, dashBtn, rageBtn, this.mooBtn, brushBtn);

    this.root = makeEl("div", "hf-touch-ui");
    this.root.hidden = true;
    this.root.append(this.lookZone, this.stickZone, topBar, brushBar, actions);

    const sig = { signal: this.abort.signal };
    const bindTap = (btn: HTMLButtonElement, fn: () => void) => {
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.cb.onAudioUnlock();
        fn();
      }, sig);
    };

    bindTap(pauseBtn, () => this.cb.onTogglePause());
    bindTap(lineageBtn, () => this.cb.onToggleLineage());
    bindTap(camBtn, () => this.cb.onRecenterCamera());
    bindTap(brushBtn, () => this.cb.onBrush());
    bindTap(feedBtn, () => this.cb.onFeed());
    bindTap(this.mooBtn, () => this.cb.onMooShockwave());
    bindTap(dashBtn, () => this.cb.onDash());
    bindTap(rageBtn, () => this.cb.onCharge());

    // Passive audio unlock on first touch anywhere (iOS Safari / mobile Chrome requirement!)
    window.addEventListener("touchstart", () => {
      this.cb.onAudioUnlock();
    }, { passive: true, signal: this.abort.signal });

    // Left virtual movement thumbstick
    this.stickZone.addEventListener("pointerdown", (e) => {
      if (this.stickId !== null) return;
      e.preventDefault();
      this.cb.onAudioUnlock();
      const rect = this.stickBase.getBoundingClientRect();
      this.stickId = e.pointerId;
      this.stickOrigin = {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
        r: Math.max(40, rect.width * 0.5),
      };
      this.stickZone.setPointerCapture(e.pointerId);
      this.updateStick(e.clientX, e.clientY);
    }, sig);

    this.stickZone.addEventListener("pointermove", (e) => {
      if (e.pointerId !== this.stickId) return;
      e.preventDefault();
      this.updateStick(e.clientX, e.clientY);
    }, sig);

    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = null;
      this.stickKnob.style.transform = "translate3d(0,0,0)";
      this.cb.onMove(0, 0);
    };
    this.stickZone.addEventListener("pointerup", endStick, sig);
    this.stickZone.addEventListener("pointercancel", endStick, sig);

    // Right look zone + direct touch brushing/dragging on Highland cows!
    this.lookZone.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.cb.onAudioUnlock();
      const rect = this.canvas.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      // Direct tap on a cow triggers an instant tactile brush stroke!
      if (this.cb.onDirectBrushAtNdc(ndcX, ndcY)) {
        this.lastBrushTouchMs = performance.now();
      }
      if (this.lookId === null) {
        this.lookId = e.pointerId;
        this.lookLast = { x: e.clientX, y: e.clientY };
        this.lookZone.setPointerCapture(e.pointerId);
      }
    }, sig);

    this.lookZone.addEventListener("pointermove", (e) => {
      if (e.pointerId !== this.lookId) return;
      e.preventDefault();
      const dx = e.clientX - this.lookLast.x;
      const dy = e.clientY - this.lookLast.y;
      this.lookLast = { x: e.clientX, y: e.clientY };
      const look = mapTouchLook(dx, dy, 0.0042, 0.0036);
      this.cb.onLookDelta(look.x, look.y);

      // Rubbing/dragging a finger directly across a cow brushes her shaggy hair continuously!
      const now = performance.now();
      if (now - this.lastBrushTouchMs > 180) {
        const rect = this.canvas.getBoundingClientRect();
        const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ndcY = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
        if (this.cb.onDirectBrushAtNdc(ndcX, ndcY)) {
          this.lastBrushTouchMs = now;
        }
      }
    }, sig);

    const endLook = (e: PointerEvent) => {
      if (e.pointerId !== this.lookId) return;
      this.lookId = null;
    };
    this.lookZone.addEventListener("pointerup", endLook, sig);
    this.lookZone.addEventListener("pointercancel", endLook, sig);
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

  sync(visible: boolean, mooReady: boolean, activeBrushIndex: number): void {
    if (!this.enabled) this.enabled = probeTouchEnvironment();
    this.root.hidden = !(this.enabled && visible);
    this.mooBtn.classList.toggle("ready", mooReady);
    for (let i = 0; i < this.brushBtns.length; i++) {
      this.brushBtns[i]!.classList.toggle("active", i === activeBrushIndex);
    }
  }

  dispose(): void {
    this.abort.abort();
    this.root.remove();
  }
}
