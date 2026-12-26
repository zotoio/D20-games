import { clamp, damp } from "@demos/core";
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

/** Keyboard, gamepad and hand, turned into one set of controls. */
export class Input {
  /** True while the race, not a menu, has the controls. */
  driving = false;
  /** Every press that is not driving. Returns true when it was used. */
  onAction: (a: Action) => boolean = () => false;
  /** A gamepad in the menus: a step through the buttons, or a press of one. */
  onMenu: (move: -1 | 0 | 1) => void = () => undefined;
  private readonly held = new Set<Action>();
  private readonly down = new Set<number>();
  private readonly hand: Hand;
  private readonly abort = new AbortController();
  private stick = 0;
  private fire = false;

  constructor(hand: Hand) {
    this.hand = hand;
    const o = { signal: this.abort.signal };
    window.addEventListener("keydown", (e) => this.key(e), o);
    window.addEventListener("keyup", (e) => {
      const a = CODES.get(e.code);
      if (a) this.held.delete(a);
    }, o);
    window.addEventListener("blur", () => this.release(), o);
  }

  /** Lets go of everything. */
  release(): void {
    this.held.clear();
    this.fire = false;
    this.stick = 0;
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
    else if (this.driving && a === "overdrive") this.fire = true;
    else this.onAction(a);
  }

  /** Once a frame. Fills in the controls and passes on what the gamepad's other buttons say. */
  read(out: Controls, dt: number): void {
    const { held, hand } = this;
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === "standard") ?? null;
    if (pad) this.buttons(pad);
    else this.down.clear();
    if (hand.overdrive && this.driving) this.fire = true;
    hand.overdrive = false;
    if (!this.driving) return;

    const keys = (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0);
    this.stick = damp(this.stick, keys, keys && Math.sign(keys) === Math.sign(this.stick || keys) ? OUT : BACK, dt);
    if (!keys && Math.abs(this.stick) < 0.01) this.stick = 0;
    const lean = pad ? deadZone(pad.axes[0] ?? 0, 0.12) + ((pad.buttons[PAD_MOVE[3]]?.pressed ? 1 : 0) - (pad.buttons[PAD_MOVE[2]]?.pressed ? 1 : 0)) : 0;
    const analog = (action: Action) => Math.max(0, ...PAD_BUTTONS.filter(([, a]) => a === action).map(([i]) => pad?.buttons[i]?.value ?? 0));
    out.steer = clamp(this.stick + lean + hand.steer, -1, 1);
    out.brake = held.has("brake") ? 1 : analog("brake");
    // With a hand on the wheel there is no thumb for the throttle, so it is held for the player.
    out.throttle = held.has("throttle") || (hand.on && !out.brake) ? 1 : analog("throttle");
    out.drift = held.has("drift") || hand.drift || analog("drift") > 0.5;
    if (this.fire) out.overdrive = true;
    this.fire = false;
  }

  private buttons(pad: Gamepad): void {
    const fresh = (i: number) => {
      const on = pad.buttons[i]?.pressed ?? false;
      const was = this.down.has(i);
      if (on) this.down.add(i);
      else this.down.delete(i);
      return on && !was;
    };
    const [up, dn, lt, rt] = PAD_MOVE.map(fresh);
    const pressed = PAD_BUTTONS.filter(([i]) => fresh(i));
    if (!this.driving) {
      if (up || lt) this.onMenu(-1);
      if (dn || rt) this.onMenu(1);
      if (pressed.some(([i]) => i === 0)) {
        this.onMenu(0);
        return;
      }
    }
    for (const [, a] of pressed) if (!KEYS[a].held) this.press(a);
  }

  dispose(): void {
    this.abort.abort();
  }
}
