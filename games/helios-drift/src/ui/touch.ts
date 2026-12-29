import { mapThumbstick, probeTouchEnvironment } from "@demos/core";
import type { Action } from "../content/keys.ts";
import type { Game } from "../game/game.ts";
import { el } from "./dom.ts";

/** Maps a thumbstick pixel offset to Helios Drift stick axes (stickX right+, stickY forward/throttle+). */
export function mapHeliosStick(dx: number, dy: number, radius: number): { stickX: number; stickY: number; mag: number } {
  const v = mapThumbstick(dx, dy, radius, 0.14, 1.2);
  return { stickX: v.x, stickY: v.y === 0 ? 0 : -v.y, mag: v.mag };
}

/** Interface between the UI touch overlay and the app/input layer (keeps ui -> app decoupled). */
export interface TouchSink {
  enableTouch(): void;
  setTouchStick(x: number, y: number): void;
  addTouchLook(dx: number, dy: number): void;
  setTouchFire(on: boolean): void;
  setTouchAction(a: Action, on: boolean): void;
  tapTouchAction(a: Action): void;
  onMenuAction(a: "pause" | "nav" | "cargo" | "camera"): void;
  onAudio(): void;
}

/**
 * Context-aware touchscreen controls for Helios Drift across flight, ship interior, EVA surface, and rover:
 * - Left virtual thumbstick (throttle/strafe in flight, walk on foot/interior, throttle/steer in rover)
 * - Right half drag-to-steer (flight) / drag-to-look (interior, surface, rover) + drag-to-aim while holding Fire
 * - Tactile right-thumb pads adapting cleanly to the current crew mode and focus prompts
 */
export class TouchControls {
  readonly root: HTMLElement;
  private readonly sink: TouchSink;
  private readonly abort = new AbortController();
  private readonly stickZone: HTMLElement;
  private readonly stickBase: HTMLElement;
  private readonly stickKnob: HTMLElement;
  private readonly lookZone: HTMLElement;
  private readonly btns: Record<string, HTMLButtonElement> = {};
  private readonly memo = new Map<string, string>();
  private enabled: boolean;
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0, r: 54 };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private fireId: number | null = null;
  private fireLast = { x: 0, y: 0 };
  private mode: Game["crew"]["mode"] = "seat";
  private transitAction: "cryo" | "resume" | null = null;

  constructor(sink: TouchSink) {
    this.sink = sink;
    this.enabled = probeTouchEnvironment();

    this.stickKnob = el("span", { class: "touch-knob" });
    this.stickBase = el("div", { class: "touch-stick-base" }, this.stickKnob);
    this.stickZone = el("div", { class: "touch-stick-zone", "aria-label": "Throttle and movement thumbstick" }, this.stickBase);
    this.lookZone = el("div", { class: "touch-look-zone", "aria-label": "Steer and look area" });

    const btn = (id: string, label: string, cls: string, aria: string) => {
      const b = el("button", { type: "button", class: `touch-btn ${cls}`, "aria-label": aria }, label);
      this.btns[id] = b;
      return b;
    };

    const topBar = el(
      "div",
      { class: "touch-top" },
      btn("pause", "PAUSE", "touch-pill", "Pause menu"),
      btn("nav", "NAV", "touch-pill", "Route planner"),
      btn("cargo", "CARGO", "touch-pill", "Cargo manifest"),
      btn("view", "VIEW", "touch-pill", "Toggle cockpit or chase camera"),
    );

    const actions = el(
      "div",
      { class: "touch-actions" },
      btn("transit", "WAKE", "touch-act touch-transit", "Wake from cryosleep or resume crossing"),
      btn("use", "USE", "touch-act touch-use", "Dock, interact or hold to repair"),
      btn("land", "LAND", "touch-act touch-land", "Landing assist or lift off"),
      btn("seat", "SEAT", "touch-act touch-seat", "Unstrap, sit down or exit rover"),
      btn("scan", "SCAN", "touch-act touch-scan", "Orbital scan or ore ping"),
      btn("mode", "BEAM", "touch-act touch-mode", "Switch guns or mining beam"),
      btn("stop", "STOP", "touch-act touch-stop", "Cut throttle or crouch"),
      btn("up", "RISE", "touch-act touch-up", "Rise, jump or jet"),
      btn("boost", "BOOST", "touch-act touch-boost", "Boost drives or sprint"),
      btn("fire", "FIRE", "touch-fire", "Fire guns or mining beam"),
    );

    this.root = el("div", { class: "touch-ui", hidden: true }, this.lookZone, this.stickZone, topBar, actions);
    this.bind();
  }

  get active(): boolean {
    return this.enabled;
  }

  private activate(): void {
    this.sink.onAudio();
    this.sink.enableTouch();
    if (!this.enabled) this.enabled = true;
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

    // Left virtual thumbstick
    this.stickZone.addEventListener(
      "pointerdown",
      (e) => {
        if (this.stickId !== null) return;
        e.preventDefault();
        this.activate();
        this.stickId = e.pointerId;
        this.stickZone.setPointerCapture?.(e.pointerId);
        const rect = this.stickBase.getBoundingClientRect();
        const r = Math.max(40, rect.width * 0.44);
        this.stickOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, r };
        this.stickBase.classList.add("live");
        this.moveStick(e.clientX, e.clientY);
      },
      o,
    );
    this.stickZone.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== this.stickId) return;
        e.preventDefault();
        this.moveStick(e.clientX, e.clientY);
      },
      o,
    );
    const endStick = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) this.resetStick();
    };
    this.stickZone.addEventListener("pointerup", endStick, o);
    this.stickZone.addEventListener("pointercancel", endStick, o);

    // Right-half drag-to-steer / drag-to-look
    this.lookZone.addEventListener(
      "pointerdown",
      (e) => {
        if (this.lookId !== null) return;
        e.preventDefault();
        this.activate();
        this.lookId = e.pointerId;
        this.lookLast = { x: e.clientX, y: e.clientY };
        this.lookZone.setPointerCapture?.(e.pointerId);
      },
      o,
    );
    this.lookZone.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== this.lookId) return;
        e.preventDefault();
        this.sink.addTouchLook(e.clientX - this.lookLast.x, e.clientY - this.lookLast.y);
        this.lookLast = { x: e.clientX, y: e.clientY };
      },
      o,
    );
    const endLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    this.lookZone.addEventListener("pointerup", endLook, o);
    this.lookZone.addEventListener("pointercancel", endLook, o);

    // Primary Fire / Beam button with simultaneous drag-to-aim
    const fireBtn = this.btns.fire!;
    fireBtn.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        this.fireId = e.pointerId;
        this.fireLast = { x: e.clientX, y: e.clientY };
        fireBtn.setPointerCapture?.(e.pointerId);
        fireBtn.classList.add("down");
        this.sink.setTouchFire(true);
      },
      o,
    );
    fireBtn.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== this.fireId) return;
        e.preventDefault();
        this.sink.addTouchLook(e.clientX - this.fireLast.x, e.clientY - this.fireLast.y);
        this.fireLast = { x: e.clientX, y: e.clientY };
      },
      o,
    );
    const endFire = (e: PointerEvent) => {
      if (e.pointerId !== this.fireId) return;
      this.fireId = null;
      fireBtn.classList.remove("down");
      this.sink.setTouchFire(false);
    };
    fireBtn.addEventListener("pointerup", endFire, o);
    fireBtn.addEventListener("pointercancel", endFire, o);

    // Hold buttons: Boost, Rise/Jump/Jet, Use (supports hold-to-repair!), Stop/Crouch
    this.bindHold(this.btns.boost!, () => "boost");
    this.bindHold(this.btns.up!, () => "up");
    this.bindHold(this.btns.use!, () => "use");
    this.bindHold(this.btns.stop!, () => (this.mode === "seat" ? "stop" : "down"));

    // Tap buttons
    this.bindTap(this.btns.land!, () => this.sink.tapTouchAction("land"));
    this.bindTap(this.btns.seat!, () => this.sink.tapTouchAction("seat"));
    this.bindTap(this.btns.scan!, () => this.sink.tapTouchAction("scan"));
    this.bindTap(this.btns.mode!, () => this.sink.tapTouchAction("mode"));
    this.bindTap(this.btns.transit!, () => {
      if (this.transitAction) this.sink.tapTouchAction(this.transitAction);
    });
    this.bindTap(this.btns.pause!, () => this.sink.onMenuAction("pause"));
    this.bindTap(this.btns.nav!, () => this.sink.onMenuAction("nav"));
    this.bindTap(this.btns.cargo!, () => this.sink.onMenuAction("cargo"));
    this.bindTap(this.btns.view!, () => this.sink.onMenuAction("camera"));
  }

  private bindHold(b: HTMLButtonElement, actionOf: () => Action): void {
    const o = { signal: this.abort.signal };
    let pid: number | null = null;
    let active: Action | null = null;
    b.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        pid = e.pointerId;
        active = actionOf();
        b.setPointerCapture?.(e.pointerId);
        b.classList.add("down");
        this.sink.setTouchAction(active, true);
      },
      o,
    );
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = null;
      b.classList.remove("down");
      if (active) this.sink.setTouchAction(active, false);
      active = null;
    };
    b.addEventListener("pointerup", up, o);
    b.addEventListener("pointercancel", up, o);
  }

  private bindTap(b: HTMLButtonElement, fn: () => void): void {
    const o = { signal: this.abort.signal };
    b.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        b.classList.add("down");
        fn();
      },
      o,
    );
    const up = () => b.classList.remove("down");
    b.addEventListener("pointerup", up, o);
    b.addEventListener("pointercancel", up, o);
  }

  private moveStick(clientX: number, clientY: number): void {
    const { x, y, r } = this.stickOrigin;
    const dx = clientX - x;
    const dy = clientY - y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(r, dist);
    const kx = dist > 0.001 ? (dx / dist) * clamped : 0;
    const ky = dist > 0.001 ? (dy / dist) * clamped : 0;
    this.stickKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    const mapped = mapHeliosStick(dx, dy, r);
    this.sink.setTouchStick(mapped.stickX, mapped.stickY);
  }

  private resetStick(): void {
    this.stickId = null;
    this.stickBase.classList.remove("live");
    this.stickKnob.style.transform = "";
    this.sink.setTouchStick(0, 0);
  }

  release(): void {
    if (this.stickId !== null) this.resetStick();
    this.lookId = null;
    this.fireId = null;
    this.sink.setTouchFire(false);
    for (const a of ["boost", "up", "use", "stop", "down"] as const) this.sink.setTouchAction(a, false);
    for (const b of Object.values(this.btns)) b.classList.remove("down");
  }

  private put(id: string, text: string): void {
    if (this.memo.get(id) === text) return;
    this.memo.set(id, text);
    this.btns[id]!.textContent = text;
  }

  update(game: Game | null, visible: boolean): void {
    const show = this.enabled && visible && !!game;
    if (this.root.hidden === show) this.root.hidden = !show;
    if (!show || !game) return;

    const { crew, ship, sys, place } = game;
    this.mode = crew.mode;
    const seated = crew.mode === "seat";
    const walking = crew.mode === "walk";
    const onFoot = crew.mode === "foot" || crew.mode === "eva";
    const eva = crew.mode === "eva";
    const rover = crew.mode === "rover";
    const asleep = sys.transit.sleeping;
    const halted = sys.transit.halted;

    this.transitAction = asleep ? "cryo" : halted ? "resume" : null;
    this.btns.transit!.hidden = !this.transitAction;
    if (this.transitAction) {
      this.put("transit", asleep ? "WAKE" : "RESUME");
      this.btns.transit!.classList.add("hot");
    }

    const focus = sys.boarding.focus;
    this.btns.use!.hidden = !focus;
    if (focus) {
      this.put("use", focus.hold ? "HOLD" : "USE");
      this.btns.use!.classList.add("hot");
    }

    const canLand = seated && !asleep && (ship.landed || (!!place.planet && sys.flight.altitude <= 2500));
    this.btns.land!.hidden = !canLand;
    this.put("land", ship.landed ? "LIFT" : sys.flight.landing ? "CANCEL" : "LAND");
    this.btns.land!.classList.toggle("hot", ship.landed || sys.flight.landing);

    this.btns.fire!.hidden = walking || asleep;
    this.put("fire", onFoot || rover ? "CUT" : "FIRE");

    this.btns.boost!.hidden = asleep;
    this.put("boost", seated || rover || eva ? "BOOST" : "SPRINT");

    this.btns.up!.hidden = rover || asleep;
    this.put("up", seated ? (ship.landed ? "LIFT" : "RISE") : eva ? "RISE" : onFoot ? "JUMP" : "UP");

    this.btns.stop!.hidden = rover || asleep;
    this.put("stop", seated ? "STOP" : eva ? "SINK" : "CROUCH");

    this.btns.scan!.hidden = walking || rover || asleep;
    this.put("scan", seated ? "SCAN" : "PING");

    this.btns.mode!.hidden = walking || rover || asleep;
    this.put("mode", seated ? "MODE" : crew.tool === "cutter" ? "PULSE" : "BEAM");

    this.btns.seat!.hidden = onFoot || asleep;
    this.put("seat", seated ? "STAND" : rover ? "EXIT" : "SEAT");

    this.btns.nav!.hidden = !crew.aboard;
    this.btns.cargo!.hidden = !crew.aboard;
    this.btns.view!.hidden = !seated;
  }

  dispose(): void {
    this.abort.abort();
    this.root.remove();
  }
}
