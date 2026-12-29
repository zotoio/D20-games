import { clamp, damp, probeTouchEnvironment } from "@demos/core";
import { type Action, ACTIONS, KEYS, PAD_BUTTONS } from "../content/keys.ts";
import type { Controls } from "../game/craft.ts";
import { deadZone } from "./gesture.ts";
import type { Hand } from "./hand.ts";

const CODES = new Map<string, Action>(ACTIONS.flatMap((a) => KEYS[a].codes.map((c): [string, Action] => [c, a])));
/** How fast the keys move the stick out and back, per second. */
const OUT = 7;
const BACK = 12;
/** D-pad buttons of a standard gamepad: up, down, left, right. */
const PAD_MOVE = [12, 13, 14, 15] as const;

const typing = (t: EventTarget | null): boolean => t instanceof HTMLInputElement && !["range", "checkbox", "radio"].includes(t.type);
/** A control that has its own use for these keys. */
const busy = (t: EventTarget | null, code: string): boolean => (t instanceof HTMLButtonElement && code === "Space") || (t instanceof HTMLInputElement && t.type === "range" && code.startsWith("Arrow"));

/** Keyboard, gamepad, hand and touch, turned into one set of controls. */
export class Input {
  /** True while the race, not a menu, has the controls. */
  driving = false;
  /** True on coarse-pointer / touchscreen devices (enables auto-accelerate while racing). */
  touchActive = probeTouchEnvironment();
  /** Every press that is not driving. Returns true when it was used. */
  onAction: (a: Action) => boolean = () => false;
  /** A gamepad in the menus: a step through the buttons, or a press of one. */
  onMenu: (move: -1 | 0 | 1) => void = () => undefined;
  private readonly held = new Set<Action>();
  private readonly down = new Set<number>();
  private readonly hand: Hand;
  private readonly abort = new AbortController();
  private stick = 0;
  private touchSteer = 0;
  private touchBrake = 0;
  private touchDrift = false;
  private touchFire = false;
  private readonly taps = new Set<"overdrive" | "push" | "missile">();

  constructor(hand: Hand) {
    this.hand = hand;
    const o = { signal: this.abort.signal };
    window.addEventListener("keydown", (e) => this.key(e), o);
    window.addEventListener("keyup", (e) => {
      const a = CODES.get(e.code);
      if (a) this.held.delete(a);
    }, o);
    window.addEventListener("blur", () => this.release(), o);
    window.addEventListener("touchstart", () => this.enableTouch(), { ...o, passive: true });
  }

  enableTouch(): void {
    this.touchActive = true;
  }

  setTouchSteer(steer: number): void {
    // A release back to centre must not turn a desktop keyboard race into touch auto-throttle.
    if (steer !== 0) this.touchActive = true;
    this.touchSteer = clamp(steer, -1, 1);
  }

  setTouchBrake(on: boolean): void {
    if (on) this.touchActive = true;
    this.touchBrake = on && this.driving ? 1 : 0;
  }

  setTouchDrift(on: boolean): void {
    if (on) this.touchActive = true;
    this.touchDrift = on && this.driving;
  }

  setTouchFire(on: boolean): void {
    if (on) this.touchActive = true;
    this.touchFire = on && this.driving;
  }

  tapTouch(a: "overdrive" | "push" | "missile"): void {
    this.touchActive = true;
    if (this.driving) this.taps.add(a);
  }

  triggerAction(a: Action): void {
    this.touchActive = true;
    this.onAction(a);
  }

  /** Lets go of everything. */
  release(): void {
    this.held.clear();
    this.taps.clear();
    this.stick = 0;
    this.touchSteer = 0;
    this.touchBrake = 0;
    this.touchDrift = false;
    this.touchFire = false;
  }

  private key(e: KeyboardEvent): void {
    const a = CODES.get(e.code);
    if (!a || e.metaKey || e.ctrlKey || e.altKey) return;
    if (typing(e.target) && e.code !== "Escape") return;
    if (!this.driving && busy(e.target, e.code)) return;
    if (this.driving) e.preventDefault();
    if (e.repeat) return;
    this.press(a);
  }

  private press(a: Action): void {
    if (this.driving && KEYS[a].held) this.held.add(a);
    else if (this.driving && (a === "overdrive" || a === "push" || a === "missile")) this.taps.add(a);
    else this.onAction(a);
  }

  /** Once a frame. Fills in the controls and passes on what the gamepad's other buttons say. */
  read(out: Controls, dt: number): void {
    const { held, hand, taps } = this;
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === "standard") ?? null;
    if (pad) this.buttons(pad);
    else this.down.clear();
    if (hand.overdrive && this.driving) taps.add("overdrive");
    hand.overdrive = false;
    if (!this.driving) return;

    const keys = (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0);
    this.stick = damp(this.stick, keys, keys && Math.sign(keys) === Math.sign(this.stick || keys) ? OUT : BACK, dt);
    if (!keys && Math.abs(this.stick) < 0.01) this.stick = 0;
    const lean = pad ? deadZone(pad.axes[0] ?? 0, 0.12) + ((pad.buttons[PAD_MOVE[3]]?.pressed ? 1 : 0) - (pad.buttons[PAD_MOVE[2]]?.pressed ? 1 : 0)) : 0;
    const analog = (action: Action) => Math.max(0, ...PAD_BUTTONS.filter(([, a]) => a === action).map(([i]) => pad?.buttons[i]?.value ?? 0));
    out.steer = clamp(this.stick + lean + hand.steer + this.touchSteer, -1, 1);
    out.brake = held.has("brake") ? 1 : Math.max(analog("brake"), this.touchBrake);
    // With a hand on the wheel or touch controls active, throttle is held automatically unless braking.
    out.throttle = held.has("throttle") || ((hand.on || this.touchActive) && out.brake <= 0) ? 1 : analog("throttle");
    out.drift = held.has("drift") || hand.drift || this.touchDrift || analog("drift") > 0.5;
    out.fire = held.has("fire") || this.touchFire || analog("fire") > 0.5;
    if (taps.has("overdrive")) out.overdrive = true;
    if (taps.has("push")) out.push = true;
    if (taps.has("missile")) out.missile = true;
    taps.clear();
  }

  private buttons(pad: Gamepad): void {
    const just = new Set<number>();
    const watch = new Set<number>([...PAD_MOVE, ...PAD_BUTTONS.map(([i]) => i)]);
    for (const i of watch) {
      const on = pad.buttons[i]?.pressed ?? false;
      const was = this.down.has(i);
      if (on) this.down.add(i);
      else this.down.delete(i);
      if (on && !was) just.add(i);
    }
    if (!this.driving) {
      if (just.has(PAD_MOVE[0]) || just.has(PAD_MOVE[2])) this.onMenu(-1);
      if (just.has(PAD_MOVE[1]) || just.has(PAD_MOVE[3])) this.onMenu(1);
      if (just.has(0)) {
        this.onMenu(0);
        return;
      }
    }
    for (const [i, a] of PAD_BUTTONS) {
      if (!just.has(i) || KEYS[a].held) continue;
      if (!this.driving && (i === PAD_MOVE[0] || i === PAD_MOVE[1])) continue;
      this.press(a);
    }
  }

  dispose(): void {
    this.abort.abort();
  }
}
