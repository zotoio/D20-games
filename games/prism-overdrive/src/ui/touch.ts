import { mapThumbstick, probeTouchEnvironment } from "@demos/core";
import type { Action } from "../content/keys.ts";
import { MIND, OVERDRIVE } from "../content/tuning.ts";
import type { Race } from "../game/race.ts";
import { el, put } from "./dom.ts";

/** Maps a steering thumbstick offset to Prism Overdrive horizontal steering (-1 left .. +1 right). */
export function mapPrismSteer(dx: number, dy: number, radius: number): { steer: number; mag: number } {
  const v = mapThumbstick(dx, dy, radius, 0.08, 1.15);
  return { steer: v.x, mag: v.mag };
}

/** Interface between the UI touch overlay and the app/input layer (keeps ui -> app decoupled). */
export interface PrismTouchSink {
  enableTouch(): void;
  setTouchSteer(steer: number): void;
  setTouchBrake(on: boolean): void;
  setTouchDrift(on: boolean): void;
  setTouchFire(on: boolean): void;
  tapTouch(a: "overdrive" | "push" | "missile"): void;
  triggerAction(a: Action): void;
  onAudio(): void;
}

/**
 * On-screen touchscreen controls for Prism Overdrive:
 * - Left silky analog flight/steer thumbstick (with auto-accelerate while racing)
 * - Right-thumb tactile Drift-Charge / Prism Overdrive / Kinetic Fire / Mind Push / Portal / Brake pads
 * - Compact top bar for Pause, Camera, Reset, Effects Lab, and Mute
 */
export class TouchControls {
  readonly root: HTMLElement;
  private readonly sink: PrismTouchSink;
  private readonly abort = new AbortController();
  private readonly steerZone: HTMLElement;
  private readonly steerBase: HTMLElement;
  private readonly steerKnob: HTMLElement;
  private readonly btns: Record<string, HTMLButtonElement> = {};
  private enabled: boolean;
  private steerId: number | null = null;
  private steerOrigin = { x: 0, y: 0, r: 58 };

  constructor(sink: PrismTouchSink) {
    this.sink = sink;
    this.enabled = probeTouchEnvironment();

    this.steerKnob = el("span", { class: "touch-knob" });
    this.steerBase = el("div", { class: "touch-steer-base" }, el("span", { class: "touch-rail", "aria-hidden": "true" }), this.steerKnob);
    this.steerZone = el("div", { class: "touch-steer-zone", "aria-label": "Steer craft thumbstick" }, this.steerBase);

    const btn = (id: string, label: string, cls: string, aria: string) => {
      const b = el("button", { type: "button", class: `touch-btn ${cls}`, "aria-label": aria }, label);
      this.btns[id] = b;
      return b;
    };

    const topBar = el(
      "div",
      { class: "touch-top" },
      btn("pause", "PAUSE", "touch-pill", "Pause race"),
      btn("cam", "CAM", "touch-pill", "Cycle camera"),
      btn("reset", "RESET", "touch-pill", "Reset to road"),
      btn("lab", "LAB", "touch-pill", "Effects Lab"),
      btn("mute", "MUTE", "touch-pill", "Mute or unmute audio"),
    );

    const actions = el(
      "div",
      { class: "touch-actions" },
      btn("overdrive", "OVERDRIVE", "touch-overdrive", "Trigger Prism Overdrive and Fractal Rift"),
      btn("push", "PUSH", "touch-act touch-push", "Mind push rival"),
      btn("missile", "PORTAL", "touch-act touch-missile", "Fire portal missile"),
      btn("fire", "FIRE", "touch-act touch-fire", "Kinetic defence gun"),
      btn("brake", "BRAKE", "touch-act touch-brake", "Brake or glide nose up"),
      btn("drift", "DRIFT", "touch-drift", "Hold to drift-charge, release to boost"),
    );

    this.root = el("div", { class: "touch-ui", hidden: true }, this.steerZone, topBar, actions);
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

    // Left flight/steer thumbstick
    this.steerZone.addEventListener(
      "pointerdown",
      (e) => {
        if (this.steerId !== null) return;
        e.preventDefault();
        this.activate();
        this.steerId = e.pointerId;
        this.steerZone.setPointerCapture?.(e.pointerId);
        const rect = this.steerBase.getBoundingClientRect();
        const r = Math.max(44, rect.width * 0.42);
        this.steerOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, r };
        this.steerBase.classList.add("live");
        this.moveSteer(e.clientX, e.clientY);
      },
      o,
    );
    this.steerZone.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== this.steerId) return;
        e.preventDefault();
        this.moveSteer(e.clientX, e.clientY);
      },
      o,
    );
    const endSteer = (e: PointerEvent) => {
      if (e.pointerId === this.steerId) this.resetSteer();
    };
    this.steerZone.addEventListener("pointerup", endSteer, o);
    this.steerZone.addEventListener("pointercancel", endSteer, o);

    // Hold controls: Drift, Brake, Kinetic Fire
    this.bindHold(this.btns.drift!, (on) => this.sink.setTouchDrift(on));
    this.bindHold(this.btns.brake!, (on) => this.sink.setTouchBrake(on));
    this.bindHold(this.btns.fire!, (on) => this.sink.setTouchFire(on));

    // One-shot combat/boost taps
    this.bindTap(this.btns.overdrive!, () => this.sink.tapTouch("overdrive"));
    this.bindTap(this.btns.push!, () => this.sink.tapTouch("push"));
    this.bindTap(this.btns.missile!, () => this.sink.tapTouch("missile"));

    // Top bar actions
    this.bindTap(this.btns.pause!, () => this.sink.triggerAction("pause"));
    this.bindTap(this.btns.cam!, () => this.sink.triggerAction("camera"));
    this.bindTap(this.btns.reset!, () => this.sink.triggerAction("reset"));
    this.bindTap(this.btns.lab!, () => this.sink.triggerAction("lab"));
    this.bindTap(this.btns.mute!, () => this.sink.triggerAction("mute"));
  }

  private bindHold(b: HTMLButtonElement, fn: (on: boolean) => void): void {
    const o = { signal: this.abort.signal };
    let pid: number | null = null;
    b.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        pid = e.pointerId;
        b.setPointerCapture?.(e.pointerId);
        b.classList.add("down");
        fn(true);
      },
      o,
    );
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = null;
      b.classList.remove("down");
      fn(false);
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

  private moveSteer(clientX: number, clientY: number): void {
    const { x, y, r } = this.steerOrigin;
    const dx = clientX - x;
    const dy = clientY - y;
    const kx = Math.max(-r, Math.min(r, dx));
    const ky = Math.max(-r * 0.35, Math.min(r * 0.35, dy));
    this.steerKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    const { steer } = mapPrismSteer(dx, dy, r);
    this.sink.setTouchSteer(steer);
  }

  private resetSteer(): void {
    this.steerId = null;
    this.steerBase.classList.remove("live");
    this.steerKnob.style.transform = "";
    this.sink.setTouchSteer(0);
  }

  release(): void {
    if (this.steerId !== null) this.resetSteer();
    this.sink.setTouchBrake(false);
    this.sink.setTouchDrift(false);
    this.sink.setTouchFire(false);
    for (const b of Object.values(this.btns)) b.classList.remove("down");
  }

  update(race: Race | null, visible: boolean): void {
    const show = this.enabled && visible && !!race;
    if (this.root.hidden === show) this.root.hidden = !show;
    if (!show || !race) return;

    const { player, sys, perks } = race;
    const ready = player.gauge >= OVERDRIVE.need && player.overdrive <= 0;
    const over = player.overdrive > 0;
    this.btns.overdrive!.classList.toggle("ready", ready);
    this.btns.overdrive!.classList.toggle("live", over);
    put(this.btns.overdrive!, over ? "WARP!" : ready ? "OVERDRIVE" : `${Math.round(player.gauge * 100)}%`);

    const pushReady = sys.psyche.psi >= MIND.push.cost && sys.psyche.locks.push !== null;
    this.btns.push!.classList.toggle("ready", pushReady);

    const hasMissile = perks.missile > 0;
    this.btns.missile!.hidden = !hasMissile;
    const missileReady = hasMissile && sys.psyche.psi >= MIND.missile.cost && sys.psyche.locks.missile !== null;
    this.btns.missile!.classList.toggle("ready", missileReady);

    const danger = !!sys.wrathing.warning || sys.wrathing.darts.some((d) => d.live);
    this.btns.fire!.classList.toggle("alert-hot", danger);
  }

  dispose(): void {
    this.abort.abort();
    this.root.remove();
  }
}
