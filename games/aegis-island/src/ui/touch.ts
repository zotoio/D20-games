import { mapThumbstick, probeTouchEnvironment } from "@demos/core";
import {
  DEFAULT_TOUCH_FPS_CONFIG,
  HAPTIC_PATTERNS,
  TouchFpsController,
  pickRadialSlice,
  radialSliceOffset,
  triggerHaptic,
} from "@demos/touch-fps";
import type { Action } from "../content/keys.ts";
import type { Settings } from "../content/settings/index.ts";
import { WEAPON_IDS, type WeaponId } from "../content/weapons.ts";
import type { Game } from "../game/game.ts";
import { TOUCH_LOOK_BASE_RAD, type Input } from "../game/input.ts";
import { el } from "./dom.ts";
import { createAegisTouchCodex } from "./guidance-registry.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

function safeCapture(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture?.(pointerId);
  } catch {
    // Some browsers and synthetic events throw NotFoundError when capture is unavailable.
  }
}

function svgIcon(paths: readonly string[], size = 20): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

const ICONS = {
  fire: ["M12 2v4", "M12 18v4", "M2 12h4", "M18 12h4", "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"],
  ads: ["M12 3v3", "M12 18v3", "M3 12h3", "M18 12h3", "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z", "M12 11v2", "M11 12h2"],
  reload: ["M20 11a8 8 0 1 0 1 5", "M20 4v7h-7"],
  swap: ["M4 7h14", "M14 3l4 4-4 4", "M20 17H6", "M10 13l-4 4 4 4"],
  jump: ["M6 15l6-6 6 6", "M8 19l4-4 4 4"],
  crouch: ["M6 9l6 6 6-6", "M7 18h10"],
  use: ["M12 3l8 9-8 9-8-9z", "M12 9v6", "M9 12h6"],
  gas: ["M6 17l6-10 6 10", "M9 17h6"],
  brake: ["M6 7h12v10H6z", "M9 10v4", "M15 10v4"],
  handbrake: ["M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z", "M9 15V9h4a2 2 0 0 1 0 4H9"],
  exit: ["M14 4h5v16h-5", "M10 8l4 4-4 4", "M4 12h10"],
  tune: ["M4 7h16", "M4 12h16", "M4 17h16", "M9 5v4", "M15 10v4", "M11 15v4"],
} as const;

const SHORT_NAMES: Record<WeaponId, string> = {
  pistol: "PISTOL",
  rifle: "RIFLE",
  hmg: "HMG",
  scatter: "SHOT",
  rail: "RAIL",
  flame: "FLAME",
  arc: "ARC",
};

/** Maps a thumbstick pixel offset to Isle of Aegis move axes (moveX right+, moveY forward+). */
export function mapAegisStick(dx: number, dy: number, radius: number): { moveX: number; moveY: number; mag: number } {
  const v = mapThumbstick(dx, dy, radius, 0.14, 1.15);
  return { moveX: v.x, moveY: v.y === 0 ? 0 : -v.y, mag: v.mag };
}

const LOOK_STICK_DEADZONE = 0.12;
const LOOK_STICK_CURVE = 1.7;
const LOOK_STICK_YAW_RATE = 1.43;
const LOOK_STICK_PITCH_RATE = 0.94;
const LOOK_STICK_PITCH_LIMIT = 1.5;

/**
 * Maps a right-hand look-stick offset to yaw/pitch rates (rad/s).
 * Deflection sets speed: small dead zone, acceleration curve, sensitivity scale, and a pitch clamp.
 */
export function mapAegisLookStick(
  dx: number,
  dy: number,
  radius: number,
  sensitivity: number,
  invertY: boolean,
  pitch = 0,
): { yawRate: number; pitchRate: number; mag: number } {
  const v = mapThumbstick(dx, dy, radius, LOOK_STICK_DEADZONE, LOOK_STICK_CURVE);
  const sens = Number.isFinite(sensitivity) ? Math.max(0, sensitivity) : 1;
  const yawRate = v.x === 0 ? 0 : -v.x * LOOK_STICK_YAW_RATE * sens;
  const maxPitch = LOOK_STICK_PITCH_RATE * sens;
  let pitchRate = v.y === 0 ? 0 : -v.y * LOOK_STICK_PITCH_RATE * sens * (invertY ? -1 : 1);
  pitchRate = Math.max(-maxPitch, Math.min(maxPitch, pitchRate));
  if (pitch >= LOOK_STICK_PITCH_LIMIT && pitchRate > 0) pitchRate = 0;
  if (pitch <= -LOOK_STICK_PITCH_LIMIT && pitchRate < 0) pitchRate = 0;
  return { yawRate, pitchRate, mag: v.mag };
}

/** Extracts a concise contextual verb for the mobile USE button. */
export function shortPromptLabel(text: string): string {
  const head = text.trim().split(/\s+/)[0]?.toUpperCase() ?? "USE";
  if (head === "HACK" || head === "BREACH") return "HACK";
  if (head === "TALK" || head === "SPEAK") return "TALK";
  if (head === "OPEN" || head === "SEARCH" || head === "TAKE") return "OPEN";
  if (head === "DRIVE" || head === "ENTER" || head === "BOARD") return "DRIVE";
  if (head === "READ") return "READ";
  return "USE";
}

export interface TouchControlsOptions {
  settings: () => Settings;
  onChange: (next: Settings) => void;
  onAudio: () => void;
}

/**
 * On-screen touchscreen FPS controls for Isle of Aegis, powered by `@demos/touch-fps`:
 * - Left half: floating virtual thumbstick (spawns under the thumb) with deadzone + forward auto-sprint
 * - Right half: drag-to-look on empty areas, plus a fixed look thumbstick whose deflection sets yaw/pitch speed
 * - Look uses sensitivity, invert-Y, and gentle aim assist
 * - On-foot gun cluster: large >=72px FIRE (hold + drag-to-aim), ADS toggle, RELOAD, SWAP (tap cycles,
 *   long-press opens radial), JUMP, CROUCH toggle, and contextual INTERACT / DRIVE buttons
 * - Vehicle mode: switches cluster to THROTTLE, BRAKE, HANDBRAKE, BOOST, EXIT, VIEW, and turret FIRE
 *   with left-stick steering
 * - Auto-hides when physical keyboard, mouse, or gamepad is used; auto-shows on touch
 */
export class TouchControls {
  readonly root: HTMLElement;
  readonly controller: TouchFpsController;
  private readonly input: Input;
  private readonly getSettings: () => Settings;
  private readonly changeSettings: (next: Settings) => void;
  private readonly onAudio: () => void;
  private readonly abort = new AbortController();

  private readonly stickZone: HTMLElement;
  private readonly stickBase: HTMLElement;
  private readonly stickKnob: HTMLElement;
  private readonly sprintPip: HTMLElement;
  private readonly lookZone: HTMLElement;
  private readonly lookStickZone: HTMLElement;
  private readonly lookStickBase: HTMLElement;
  private readonly lookStickKnob: HTMLElement;
  private readonly footCluster: HTMLElement;
  private readonly driveCluster: HTMLElement;
  private readonly radial: HTMLElement;
  private readonly radialSlices: HTMLElement[] = [];
  private readonly drawer: HTMLElement;
  private readonly codex: ReturnType<typeof createAegisTouchCodex>;
  private readonly drawerRefs: {
    sens: HTMLInputElement;
    sensOut: HTMLElement;
    invert: HTMLInputElement;
    assist: HTMLInputElement;
    haptics: HTMLInputElement;
    autoSprint: HTMLInputElement;
  };

  private readonly btns: Record<string, HTMLButtonElement> = {};
  private readonly labels: Record<string, HTMLElement> = {};
  private readonly memo = new Map<string, string>();

  private enabled: boolean;
  private riding = false;
  private aimToggle = false;
  private crouchToggle = false;
  private drawerOpen = false;
  private hapticsOn = true;
  private activeGame: Game | null = null;
  private stickActiveId: number | null = null;
  private lookStickId: number | null = null;
  private lookStickOffset = { x: 0, y: 0 };

  private swapPointerId: number | null = null;
  private swapOrigin = { x: 0, y: 0 };
  private swapTimer: ReturnType<typeof setTimeout> | null = null;
  private radialOpen = false;
  private radialChoice = -1;

  constructor(input: Input, options: TouchControlsOptions) {
    this.input = input;
    this.getSettings = options.settings;
    this.changeSettings = options.onChange;
    this.onAudio = options.onAudio;
    this.enabled = probeTouchEnvironment();

    const s = options.settings();
    this.hapticsOn = s.touchHaptics;
    this.controller = new TouchFpsController({
      ...DEFAULT_TOUCH_FPS_CONFIG,
      lookBaseRadPerPx: TOUCH_LOOK_BASE_RAD,
      sensitivity: s.touchSensitivity,
      invertY: s.touchInvertY,
      aimAssist: s.touchAimAssist,
      haptics: s.touchHaptics,
      autoSprintEnabled: s.touchAutoSprint,
    });

    // Left floating thumbstick
    this.sprintPip = el("span", { class: "touch-sprint-pip" }, "SPRINT");
    this.stickKnob = el("span", { class: "touch-knob" });
    this.stickBase = el(
      "div",
      { class: "touch-stick-base" },
      el("span", { class: "touch-stick-ticks", "aria-hidden": "true" }),
      this.sprintPip,
      this.stickKnob,
    );
    this.stickZone = el(
      "div",
      { class: "touch-stick-zone", "aria-label": "Move thumbstick", "data-touch-zone": "stick" },
      this.stickBase,
    );

    // Right look surface
    this.lookZone = el("div", {
      class: "touch-look-zone",
      "aria-label": "Look area",
      "data-touch-zone": "look",
    });

    this.lookStickKnob = el("span", { class: "touch-knob" });
    this.lookStickBase = el(
      "div",
      { class: "touch-stick-base touch-look-stick-base" },
      el("span", { class: "touch-stick-ticks", "aria-hidden": "true" }),
      this.lookStickKnob,
    );
    this.lookStickZone = el(
      "div",
      { class: "touch-look-stick-zone", "aria-label": "Look thumbstick", "data-touch-zone": "look-stick" },
      this.lookStickBase,
    );

    const mkBtn = (
      id: string,
      label: string,
      cls: string,
      aria: string,
      icon?: readonly string[],
      iconSize = 18,
    ) => {
      const span = el("span", { class: "touch-lbl" }, label);
      const b = el(
        "button",
        {
          type: "button",
          class: `touch-btn ${cls}`,
          "aria-label": aria,
          "data-touch-btn": id,
        },
        icon ? svgIcon(icon, iconSize) : null,
        span,
      );
      this.btns[id] = b;
      this.labels[id] = span;
      return b;
    };

    // Compact top utility pills
    const topBar = el(
      "div",
      { class: "touch-top" },
      mkBtn("pause", "PAUSE", "touch-pill", "Pause menu"),
      mkBtn("map", "MAP", "touch-pill", "Tactical map"),
      mkBtn("inv", "BAG", "touch-pill", "Inventory"),
      mkBtn("med", "MED", "touch-pill touch-med", "Use med-stim or horn"),
      mkBtn("tune", "TOUCH", "touch-pill touch-tune", "Touch settings", ICONS.tune, 14),
      mkBtn("laser", "LASER", "touch-pill touch-laser", "Toggle weapon laser"),
    );

    // On-foot gun cluster
    this.footCluster = el(
      "div",
      { class: "touch-actions touch-foot", "data-touch-mode": "foot" },
      mkBtn("interact", "USE", "touch-act touch-use", "Interact", ICONS.use, 17),
      mkBtn("vehicle", "DRIVE", "touch-act touch-veh", "Enter vehicle", ICONS.gas, 17),
      mkBtn("swap", "SWAP", "touch-act touch-swap", "Swap weapon (hold for radial)", ICONS.swap, 17),
      mkBtn("reload", "RLD", "touch-act touch-reload", "Reload weapon", ICONS.reload, 17),
      mkBtn("aim", "ADS", "touch-act touch-ads", "Aim down sights", ICONS.ads, 19),
      mkBtn("crouch", "CRCH", "touch-act touch-crouch", "Toggle crouch", ICONS.crouch, 17),
      mkBtn("jump", "JMP", "touch-act touch-jump", "Jump", ICONS.jump, 17),
      mkBtn("fire", "FIRE", "touch-fire", "Fire weapon (drag to aim)", ICONS.fire, 26),
    );

    // Vehicle driving cluster
    this.driveCluster = el(
      "div",
      { class: "touch-actions touch-drive", "data-touch-mode": "vehicle", hidden: true },
      mkBtn("exit", "EXIT", "touch-act touch-exit", "Exit vehicle", ICONS.exit, 17),
      mkBtn("view", "VIEW", "touch-act touch-view", "Toggle camera view"),
      mkBtn("boost", "BOOST", "touch-act touch-boost", "Boost"),
      mkBtn("vfire", "TURRET", "touch-act touch-vfire", "Fire turret (drag to aim)", ICONS.fire, 18),
      mkBtn("handbrake", "HBK", "touch-act touch-hbk", "Handbrake", ICONS.handbrake, 18),
      mkBtn("brake", "BRAKE", "touch-act touch-brake", "Brake or reverse", ICONS.brake, 20),
      mkBtn("gas", "GAS", "touch-pedal-gas", "Throttle", ICONS.gas, 26),
    );

    // Weapon radial overlay (opened by long-pressing SWAP)
    this.radial = el("div", { class: "touch-radial", hidden: true, "aria-label": "Weapon selector" });
    WEAPON_IDS.forEach((id, i) => {
      const off = radialSliceOffset(i, WEAPON_IDS.length, 68);
      const slice = el(
        "div",
        { class: "touch-radial-item", "data-weapon": id },
        el("b", {}, SHORT_NAMES[id]),
        el("small", {}, String(i + 1)),
      );
      slice.style.transform = `translate(${off.x.toFixed(1)}px, ${off.y.toFixed(1)}px)`;
      this.radialSlices.push(slice);
      this.radial.append(slice);
    });
    this.radial.append(el("div", { class: "touch-radial-center" }, "SWAP"));

    // Quick in-HUD touch tuning drawer (live-synced with Settings)
    const sensOut = el("output", {}, `x${s.touchSensitivity.toFixed(1)}`);
    const sens = el("input", {
      type: "range",
      min: "0.4",
      max: "4",
      step: "0.1",
      "aria-label": "Touch look sensitivity",
    });
    sens.value = String(s.touchSensitivity);
    const invert = el("input", { type: "checkbox", "aria-label": "Invert touch vertical look" });
    invert.checked = s.touchInvertY;
    const assist = el("input", { type: "checkbox", "aria-label": "Touch aim assist" });
    assist.checked = s.touchAimAssist;
    const haptics = el("input", { type: "checkbox", "aria-label": "Touch haptics" });
    haptics.checked = s.touchHaptics;
    const autoSprint = el("input", { type: "checkbox", "aria-label": "Push stick forward to sprint" });
    autoSprint.checked = s.touchAutoSprint;
    this.drawerRefs = { sens, sensOut, invert, assist, haptics, autoSprint };

    const guideBtn = el("button", { type: "button", class: "touch-drawer-guide", "aria-label": "Open touch controls guide" }, "GUIDE");
    guideBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setDrawer(false);
      this.codex.codex.open();
    }, { signal: this.abort.signal });

    const closeBtn = el("button", { type: "button", class: "touch-drawer-close", "aria-label": "Close touch settings" }, "DONE");
    closeBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setDrawer(false);
    }, { signal: this.abort.signal });

    this.drawer = el(
      "div",
      { class: "touch-drawer", hidden: true, role: "dialog", "aria-label": "Touch controls settings" },
      el("div", { class: "touch-drawer-head" }, el("b", {}, "TOUCH CONTROLS"), el("div", { class: "touch-drawer-actions" }, guideBtn, closeBtn)),
      el("label", { class: "touch-drawer-row" }, el("span", {}, "Sensitivity"), sens, sensOut),
      el("label", { class: "touch-drawer-check" }, invert, el("span", {}, "Invert Y look")),
      el("label", { class: "touch-drawer-check" }, assist, el("span", {}, "Aim assist (touch only)")),
      el("label", { class: "touch-drawer-check" }, haptics, el("span", {}, "Haptics")),
      el("label", { class: "touch-drawer-check" }, autoSprint, el("span", {}, "Push stick forward to sprint")),
    );

    this.root = el(
      "div",
      { class: "touch-ui", hidden: true },
      this.lookZone,
      this.stickZone,
      this.lookStickZone,
      topBar,
      this.footCluster,
      this.driveCluster,
      this.radial,
      this.drawer,
    );

    this.codex = createAegisTouchCodex(this.root);

    this.bind();
    this.bindDrawer();

    // Auto-show on touch and auto-hide on physical keyboard/mouse/gamepad.
    this.input.onModalityChange = (_m, touchActive) => {
      this.enabled = touchActive;
      if (!touchActive) {
        this.release();
        this.setDrawer(false);
      }
    };
  }

  get active(): boolean {
    return this.enabled;
  }

  configure(s: Settings): void {
    this.hapticsOn = s.touchHaptics;
    this.controller.updateConfig({
      sensitivity: s.touchSensitivity,
      invertY: s.touchInvertY,
      aimAssist: s.touchAimAssist,
      haptics: s.touchHaptics,
      autoSprintEnabled: s.touchAutoSprint,
    });
    this.drawerRefs.sens.value = String(s.touchSensitivity);
    this.drawerRefs.sensOut.textContent = `x${s.touchSensitivity.toFixed(1)}`;
    this.drawerRefs.invert.checked = s.touchInvertY;
    this.drawerRefs.assist.checked = s.touchAimAssist;
    this.drawerRefs.haptics.checked = s.touchHaptics;
    this.drawerRefs.autoSprint.checked = s.touchAutoSprint;
  }

  private haptic(pattern: number | readonly number[]): void {
    triggerHaptic(pattern, this.hapticsOn);
  }

  private activate(): void {
    this.onAudio();
    this.input.enableTouch();
    if (!this.enabled) this.enabled = true;
  }

  private setDrawer(open: boolean): void {
    this.drawerOpen = open;
    this.drawer.hidden = !open;
    this.btns.tune!.classList.toggle("down", open);
    if (open) this.release();
  }

  private bindDrawer(): void {
    const o = { signal: this.abort.signal };
    const patch = (next: Partial<Settings>) => {
      const merged = { ...this.getSettings(), ...next };
      this.changeSettings(merged);
    };
    this.drawer.addEventListener("pointerdown", (e) => e.stopPropagation(), o);
    this.drawerRefs.sens.addEventListener("input", () => {
      const v = Number(this.drawerRefs.sens.value);
      this.drawerRefs.sensOut.textContent = `x${v.toFixed(1)}`;
      this.controller.updateConfig({ sensitivity: v });
      patch({ touchSensitivity: v });
    }, o);
    this.drawerRefs.invert.addEventListener("change", () => {
      patch({ touchInvertY: this.drawerRefs.invert.checked });
      this.haptic(HAPTIC_PATTERNS.tap);
    }, o);
    this.drawerRefs.assist.addEventListener("change", () => {
      patch({ touchAimAssist: this.drawerRefs.assist.checked });
      this.haptic(HAPTIC_PATTERNS.tap);
    }, o);
    this.drawerRefs.haptics.addEventListener("change", () => {
      this.hapticsOn = this.drawerRefs.haptics.checked;
      patch({ touchHaptics: this.hapticsOn });
      this.haptic(HAPTIC_PATTERNS.tap);
    }, o);
    this.drawerRefs.autoSprint.addEventListener("change", () => {
      patch({ touchAutoSprint: this.drawerRefs.autoSprint.checked });
      this.haptic(HAPTIC_PATTERNS.tap);
    }, o);
  }

  private syncStickVisual(notifyInput = true): void {
    const st = this.controller.getState();
    this.stickBase.classList.toggle("live", st.stickActive);
    this.stickBase.classList.toggle("sprinting", st.autoSprint && !this.riding);
    this.sprintPip.classList.toggle("on", st.autoSprint && !this.riding);
    if (st.stickActive) {
      const rect = this.stickZone.getBoundingClientRect();
      const lx = st.stickOrigin.x - rect.left;
      const ly = st.stickOrigin.y - rect.top;
      this.stickBase.style.left = `${lx.toFixed(1)}px`;
      this.stickBase.style.top = `${ly.toFixed(1)}px`;
      this.stickBase.style.right = "auto";
      this.stickBase.style.bottom = "auto";
      this.stickBase.style.transform = "translate(-50%, -50%)";
      this.stickKnob.style.transform = `translate(${st.stickOffset.x.toFixed(1)}px, ${st.stickOffset.y.toFixed(1)}px)`;
    } else {
      this.stickBase.style.left = "";
      this.stickBase.style.top = "";
      this.stickBase.style.right = "";
      this.stickBase.style.bottom = "";
      this.stickBase.style.transform = "";
      this.stickKnob.style.transform = "";
    }
    if (notifyInput) {
      const throttle = this.riding ? st.driveThrottle : st.moveY;
      this.input.setTouchMove(st.moveX, throttle, !this.riding && st.autoSprint);
    }
  }

  private lookStickRadius(): number {
    const rect = this.lookStickZone.getBoundingClientRect();
    return Math.max(24, Math.min(rect.width, rect.height) * 0.44);
  }

  private moveLookStick(pointerId: number, x: number, y: number, rect = this.lookStickZone.getBoundingClientRect()): void {
    if (this.lookStickId !== pointerId) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.hypot(dx, dy);
    const radius = this.lookStickRadius();
    const clamped = Math.min(radius, dist);
    this.lookStickOffset = {
      x: dist > 1e-4 ? (dx / dist) * clamped : 0,
      y: dist > 1e-4 ? (dy / dist) * clamped : 0,
    };
    this.syncLookStickVisual();
  }

  private syncLookStickVisual(): void {
    const live = this.lookStickId !== null;
    this.lookStickBase.classList.toggle("live", live);
    this.lookStickKnob.style.transform = live
      ? `translate(${this.lookStickOffset.x.toFixed(1)}px, ${this.lookStickOffset.y.toFixed(1)}px)`
      : "";
  }

  private endLookStick(pointerId: number): boolean {
    if (this.lookStickId !== pointerId) return false;
    this.lookStickId = null;
    this.lookStickOffset = { x: 0, y: 0 };
    this.syncLookStickVisual();
    return true;
  }

  private flushLook(dt = 1 / 60): void {
    const { dYaw, dPitch, active } = this.controller.consumeLook(dt);
    if (active) this.input.addTouchLookRad(dYaw, dPitch);
  }

  private flushLookStick(dt: number): void {
    if (this.lookStickId === null || this.riding) return;
    const s = this.getSettings();
    const pitch = this.activeGame?.player.pitch ?? 0;
    const { yawRate, pitchRate } = mapAegisLookStick(
      this.lookStickOffset.x,
      this.lookStickOffset.y,
      this.lookStickRadius(),
      s.touchSensitivity,
      s.touchInvertY,
      pitch,
    );
    if (yawRate === 0 && pitchRate === 0) return;
    const safeDt = Math.max(1 / 240, Math.min(0.1, dt));
    this.input.addTouchLookRad(yawRate * safeDt, pitchRate * safeDt);
  }

  private bind(): void {
    const o = { signal: this.abort.signal };
    window.addEventListener("touchstart", () => this.activate(), { ...o, passive: true });
    window.addEventListener(
      "pointerdown",
      (e) => {
        if (e.pointerType === "touch") this.activate();
      },
      { ...o, passive: true },
    );
    window.addEventListener("blur", () => this.release(), o);
    // Global safety net so lost pointerup/capture events can never freeze turning or movement.
    const safeRelease = (e: PointerEvent) => {
      const wasStick = this.stickActiveId === e.pointerId;
      const wasLookStick = this.lookStickId === e.pointerId;
      const wasSwap = this.swapPointerId === e.pointerId;
      if (wasLookStick) this.endLookStick(e.pointerId);
      if (this.controller.releasePointer(e.pointerId)) {
        if (wasStick) this.stickActiveId = null;
        this.syncStickVisual();
        const st = this.controller.getState();
        if (!st.firing) {
          this.input.setTouchFire(false);
          this.btns.fire!.classList.remove("down");
          this.btns.vfire!.classList.remove("down");
        }
        if (!st.throttle) this.btns.gas!.classList.remove("down");
        if (!st.brake) this.btns.brake!.classList.remove("down");
        if (!st.heldButtons.includes("jump")) {
          this.input.setTouchAction("jump", false);
          this.btns.jump!.classList.remove("down");
          this.btns.handbrake!.classList.remove("down");
        }
        if (!st.heldButtons.includes("sprint")) {
          this.input.setTouchAction("sprint", false);
          this.btns.boost!.classList.remove("down");
        }
      }
      if (wasSwap) this.finishSwap(e.clientX, e.clientY, true);
    };
    window.addEventListener("pointerup", safeRelease, o);
    window.addEventListener("pointercancel", safeRelease, o);

    // Floating left virtual thumbstick
    this.stickZone.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        this.activate();
        const rect = this.stickZone.getBoundingClientRect();
        const pad = 56;
        const ok = this.controller.startStick(e.pointerId, e.clientX, e.clientY, {
          minX: rect.left + pad,
          maxX: Math.max(rect.left + pad, rect.right - pad),
          minY: rect.top + pad,
          maxY: Math.max(rect.top + pad, rect.bottom - pad),
        });
        if (!ok) return;
        this.stickActiveId = e.pointerId;
        safeCapture(this.stickZone, e.pointerId);
        this.syncStickVisual();
      },
      o,
    );
    this.stickZone.addEventListener(
      "pointermove",
      (e) => {
        if (!this.controller.moveStick(e.pointerId, e.clientX, e.clientY)) return;
        e.preventDefault();
        this.syncStickVisual();
      },
      o,
    );
    const endStick = (e: PointerEvent) => {
      if (!this.controller.endStick(e.pointerId)) return;
      this.stickActiveId = null;
      this.syncStickVisual();
    };
    this.stickZone.addEventListener("pointerup", endStick, o);
    this.stickZone.addEventListener("pointercancel", endStick, o);
    this.stickZone.addEventListener("lostpointercapture", endStick, o);

    // Right-half drag-to-look
    this.lookZone.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        this.activate();
        if (!this.controller.startLook(e.pointerId, e.clientX, e.clientY)) return;
        safeCapture(this.lookZone, e.pointerId);
      },
      o,
    );
    this.lookZone.addEventListener(
      "pointermove",
      (e) => {
        if (!this.controller.moveLook(e.pointerId, e.clientX, e.clientY)) return;
        e.preventDefault();
        this.flushLook();
      },
      o,
    );
    const endLook = (e: PointerEvent) => {
      this.controller.endLook(e.pointerId);
    };
    this.lookZone.addEventListener("pointerup", endLook, o);
    this.lookZone.addEventListener("pointercancel", endLook, o);
    this.lookZone.addEventListener("lostpointercapture", endLook, o);

    // Fixed right-hand look thumbstick: deflection sets yaw/pitch rate
    this.lookStickZone.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        if (this.riding || this.lookStickId !== null) return;
        this.lookStickId = e.pointerId;
        safeCapture(this.lookStickZone, e.pointerId);
        const rect = this.lookStickZone.getBoundingClientRect();
        this.moveLookStick(e.pointerId, e.clientX, e.clientY, rect);
      },
      o,
    );
    this.lookStickZone.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== this.lookStickId) return;
        e.preventDefault();
        this.moveLookStick(e.pointerId, e.clientX, e.clientY);
      },
      o,
    );
    const endLookStick = (e: PointerEvent) => {
      this.endLookStick(e.pointerId);
    };
    this.lookStickZone.addEventListener("pointerup", endLookStick, o);
    this.lookStickZone.addEventListener("pointercancel", endLookStick, o);
    this.lookStickZone.addEventListener("lostpointercapture", endLookStick, o);

    // Fire buttons (on-foot + vehicle turret): hold to fire + drag finger to track targets seamlessly
    this.bindFire(this.btns.fire!);
    this.bindFire(this.btns.vfire!);

    // On-foot hold / toggle buttons
    this.bindHold(this.btns.jump!, "jump");
    this.btns.aim!.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        this.aimToggle = !this.aimToggle;
        this.input.setTouchAim(this.aimToggle);
        this.btns.aim!.classList.toggle("down", this.aimToggle);
        this.haptic(HAPTIC_PATTERNS.tap);
      },
      o,
    );
    this.btns.crouch!.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        this.crouchToggle = !this.crouchToggle;
        this.input.setTouchCrouch(this.crouchToggle);
        this.btns.crouch!.classList.toggle("down", this.crouchToggle);
        this.haptic(HAPTIC_PATTERNS.tap);
      },
      o,
    );

    // Swap weapon: tap cycles, long-press opens radial
    this.bindSwap(this.btns.swap!);

    // On-foot tap buttons
    this.bindTap(this.btns.reload!, () => {
      this.haptic(HAPTIC_PATTERNS.reload);
      this.input.tapTouchAction("reload");
    });
    this.bindTap(this.btns.interact!, () => {
      this.haptic(HAPTIC_PATTERNS.interact);
      this.input.tapTouchAction("interact");
    });
    this.bindTap(this.btns.vehicle!, () => {
      this.haptic(HAPTIC_PATTERNS.interact);
      this.input.tapTouchAction("vehicle");
    });

    // Vehicle pedals & actions
    this.bindPedal(this.btns.gas!, "throttle");
    this.bindPedal(this.btns.brake!, "brake");
    this.bindHold(this.btns.handbrake!, "jump");
    this.bindHold(this.btns.boost!, "sprint");
    this.bindTap(this.btns.exit!, () => {
      this.haptic(HAPTIC_PATTERNS.interact);
      this.input.tapTouchAction("vehicle");
    });
    this.bindTap(this.btns.view!, () => {
      this.haptic(HAPTIC_PATTERNS.tap);
      this.input.tapTouchAction("camera");
    });

    // Top bar pills
    this.bindTap(this.btns.pause!, () => this.input.tapTouchAction("pause"));
    this.bindTap(this.btns.map!, () => this.input.tapTouchAction("map"));
    this.bindTap(this.btns.inv!, () => this.input.tapTouchAction("inventory"));
    this.bindTap(this.btns.med!, () => {
      this.haptic(HAPTIC_PATTERNS.tap);
      this.input.tapTouchAction("med");
    });
    this.bindTap(this.btns.tune!, () => {
      this.haptic(HAPTIC_PATTERNS.tap);
      this.setDrawer(!this.drawerOpen);
    });
    this.bindTap(this.btns.laser!, () => {
      this.haptic(HAPTIC_PATTERNS.tap);
      this.input.tapTouchAction("laser");
    });
  }

  private bindFire(btn: HTMLButtonElement): void {
    const o = { signal: this.abort.signal };
    btn.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        if (!this.controller.startFire(e.pointerId, e.clientX, e.clientY)) return;
        safeCapture(btn, e.pointerId);
        btn.classList.add("down");
        this.input.setTouchFire(true);
        this.haptic(HAPTIC_PATTERNS.fire);
      },
      o,
    );
    btn.addEventListener(
      "pointermove",
      (e) => {
        if (!this.controller.moveFire(e.pointerId, e.clientX, e.clientY)) return;
        e.preventDefault();
        this.flushLook();
      },
      o,
    );
    const endFire = (e: PointerEvent) => {
      if (!this.controller.endFire(e.pointerId)) return;
      btn.classList.remove("down");
      this.input.setTouchFire(false);
    };
    btn.addEventListener("pointerup", endFire, o);
    btn.addEventListener("pointercancel", endFire, o);
    btn.addEventListener("lostpointercapture", endFire, o);
  }

  private bindPedal(btn: HTMLButtonElement, pedal: "throttle" | "brake"): void {
    const o = { signal: this.abort.signal };
    btn.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        if (!this.controller.startPedal(pedal, e.pointerId)) return;
        safeCapture(btn, e.pointerId);
        btn.classList.add("down");
        this.syncStickVisual();
        this.haptic(HAPTIC_PATTERNS.tap);
      },
      o,
    );
    const end = (e: PointerEvent) => {
      if (!this.controller.endPedal(pedal, e.pointerId)) return;
      btn.classList.remove("down");
      this.syncStickVisual();
    };
    btn.addEventListener("pointerup", end, o);
    btn.addEventListener("pointercancel", end, o);
    btn.addEventListener("lostpointercapture", end, o);
  }

  private bindHold(b: HTMLButtonElement, action: Action): void {
    const o = { signal: this.abort.signal };
    b.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        if (!this.controller.startButton(action, e.pointerId)) return;
        safeCapture(b, e.pointerId);
        b.classList.add("down");
        this.input.setTouchAction(action, true);
        this.haptic(HAPTIC_PATTERNS.tap);
      },
      o,
    );
    const up = (e: PointerEvent) => {
      if (!this.controller.endButton(action, e.pointerId)) return;
      b.classList.remove("down");
      this.input.setTouchAction(action, false);
    };
    b.addEventListener("pointerup", up, o);
    b.addEventListener("pointercancel", up, o);
    b.addEventListener("lostpointercapture", up, o);
  }

  private bindSwap(b: HTMLButtonElement): void {
    const o = { signal: this.abort.signal };
    b.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        if (this.swapPointerId !== null) return;
        this.swapPointerId = e.pointerId;
        this.swapOrigin = { x: e.clientX, y: e.clientY };
        safeCapture(b, e.pointerId);
        b.classList.add("down");
        this.swapTimer = setTimeout(() => {
          this.swapTimer = null;
          this.openRadial();
        }, this.controller.config.longPressMs);
      },
      o,
    );
    b.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== this.swapPointerId || !this.radialOpen) return;
        e.preventDefault();
        this.updateRadial(e.clientX, e.clientY);
      },
      o,
    );
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.swapPointerId) return;
      this.finishSwap(e.clientX, e.clientY, e.type === "pointercancel" || e.type === "lostpointercapture");
    };
    b.addEventListener("pointerup", end, o);
    b.addEventListener("pointercancel", end, o);
    b.addEventListener("lostpointercapture", end, o);
  }

  private openRadial(): void {
    this.radialOpen = true;
    this.radialChoice = -1;
    this.radial.hidden = false;
    this.footCluster.classList.add("radial-open");
    this.radial.style.left = `${this.swapOrigin.x.toFixed(1)}px`;
    this.radial.style.top = `${this.swapOrigin.y.toFixed(1)}px`;
    this.refreshRadial();
    this.haptic(HAPTIC_PATTERNS.radial);
  }

  private refreshRadial(): void {
    const g = this.activeGame;
    WEAPON_IDS.forEach((id, i) => {
      const slice = this.radialSlices[i]!;
      const owned = !!g?.inventory.weapons.includes(id);
      const current = g?.sys.arsenal.weapons.current === id;
      slice.classList.toggle("own", owned);
      slice.classList.toggle("cur", current);
      slice.classList.toggle("sel", owned && i === this.radialChoice);
    });
  }

  private updateRadial(x: number, y: number): void {
    const next = pickRadialSlice(x - this.swapOrigin.x, y - this.swapOrigin.y, WEAPON_IDS.length, 24);
    if (next !== this.radialChoice) {
      this.radialChoice = next;
      this.refreshRadial();
      if (next >= 0) this.haptic(HAPTIC_PATTERNS.tap);
    }
  }

  private finishSwap(x: number, y: number, cancelled: boolean): void {
    if (this.swapTimer !== null) {
      clearTimeout(this.swapTimer);
      this.swapTimer = null;
    }
    const wasOpen = this.radialOpen;
    const choice = this.radialChoice;
    this.swapPointerId = null;
    this.radialOpen = false;
    this.radialChoice = -1;
    this.radial.hidden = true;
    this.footCluster.classList.remove("radial-open");
    this.btns.swap!.classList.remove("down");

    if (cancelled) return;
    if (wasOpen) {
      const idx = choice >= 0 ? choice : pickRadialSlice(x - this.swapOrigin.x, y - this.swapOrigin.y, WEAPON_IDS.length, 24);
      const id = idx >= 0 ? WEAPON_IDS[idx] : undefined;
      if (id && this.activeGame?.inventory.weapons.includes(id)) {
        this.activeGame.sys.arsenal.weapons.equip(id);
        this.haptic(HAPTIC_PATTERNS.swap);
      }
      return;
    }
    this.input.cycleTouchWeapon(1);
    this.haptic(HAPTIC_PATTERNS.swap);
  }

  private bindTap(b: HTMLButtonElement, fn: () => void): void {
    const o = { signal: this.abort.signal };
    let pid: number | null = null;
    b.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        pid = e.pointerId;
        b.classList.add("down");
        fn();
      },
      o,
    );
    const up = (e: PointerEvent) => {
      if (pid !== null && e.pointerId !== pid) return;
      pid = null;
      b.classList.remove("down");
    };
    b.addEventListener("pointerup", up, o);
    b.addEventListener("pointercancel", up, o);
    b.addEventListener("lostpointercapture", up, o);
  }

  /** Clears every active touch gesture (e.g. when a menu or dialogue opens, or switching to mouse/keyboard). */
  release(): void {
    this.controller.releaseAll();
    this.stickActiveId = null;
    this.lookStickId = null;
    this.lookStickOffset = { x: 0, y: 0 };
    this.syncLookStickVisual();
    this.aimToggle = false;
    this.crouchToggle = false;
    if (this.swapTimer !== null) {
      clearTimeout(this.swapTimer);
      this.swapTimer = null;
    }
    this.swapPointerId = null;
    this.radialOpen = false;
    this.radial.hidden = true;
    this.footCluster.classList.remove("radial-open");
    // Clear input state directly without re-triggering enableTouch().
    this.input.fire = false;
    this.input.aim = false;
    this.input.moveX = 0;
    this.input.moveY = 0;
    this.input.touchAutoSprint = false;
    this.input.touchCrouch = false;
    if (this.input.touchMode) {
      this.input.setTouchAction("sprint", false);
      this.input.setTouchAction("jump", false);
    }
    this.syncStickVisual(false);
    for (const b of Object.values(this.btns)) b.classList.remove("down");
  }

  private put(id: string, text: string): void {
    if (this.memo.get(id) === text) return;
    this.memo.set(id, text);
    this.labels[id]!.textContent = text;
  }

  update(g: Game | null, screenOpen: boolean, dt = 1 / 60): void {
    this.activeGame = g;
    const show = this.enabled && !!g && !screenOpen && g.player.alive;
    if (this.root.hidden === show) this.root.hidden = !show;
    if (!show || !g) return;

    // Drain any residual smoothed look deltas from the controller.
    this.flushLook(dt);
    this.flushLookStick(dt);

    const riding = !!g.sys.garage.riding;
    if (riding !== this.riding) {
      this.riding = riding;
      this.aimToggle = false;
      this.crouchToggle = false;
      this.input.setTouchAim(false);
      this.input.setTouchCrouch(false);
      this.input.setTouchAction("sprint", false);
      this.input.setTouchAction("jump", false);
      this.btns.aim!.classList.remove("down");
      this.btns.crouch!.classList.remove("down");
      this.btns.gas!.classList.remove("down");
      this.btns.brake!.classList.remove("down");
      this.btns.handbrake!.classList.remove("down");
      this.btns.boost!.classList.remove("down");
      if (this.radialOpen) this.finishSwap(0, 0, true);
      this.footCluster.hidden = riding;
      this.driveCluster.hidden = !riding;
      this.lookStickZone.hidden = riding;
      if (riding && this.lookStickId !== null) this.endLookStick(this.lookStickId);
      this.syncStickVisual();
    }

    this.put("med", riding ? "HORN" : `MED ${g.inventory.items.med}`);

    if (!riding) {
      this.btns.swap!.hidden = g.inventory.weapons.length < 2;
      this.btns.reload!.classList.toggle("busy", g.sys.arsenal.weapons.reloading > 0);
      const prompt = g.sys.interaction.prompt;
      const hasPrompt = !!prompt && !prompt.text.startsWith("Drive ");
      this.btns.interact!.hidden = !hasPrompt;
      this.btns.interact!.classList.toggle("hot", hasPrompt);
      if (hasPrompt && prompt) this.put("interact", shortPromptLabel(prompt.text));

      const nearVeh = g.sys.garage.vehicles.some(
        (v) => v.alive && !v.driver && !v.remote && Math.hypot(v.x - g.player.x, v.z - g.player.z) < 6.5,
      );
      this.btns.vehicle!.hidden = !nearVeh;
      this.btns.vehicle!.classList.toggle("hot", nearVeh);
    }
  }

  dispose(): void {
    if (this.swapTimer !== null) clearTimeout(this.swapTimer);
    this.codex.codex.dispose();
    this.abort.abort();
    this.root.remove();
  }
}
