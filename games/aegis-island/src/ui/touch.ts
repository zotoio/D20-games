import { mapThumbstick, probeTouchEnvironment } from "@demos/core";
import type { Action } from "../content/keys.ts";
import type { Game } from "../game/game.ts";
import type { Input } from "../game/input.ts";
import { el } from "./dom.ts";

/** Maps a thumbstick pixel offset to Isle of Aegis move axes (moveX right+, moveY forward+). */
export function mapAegisStick(dx: number, dy: number, radius: number): { moveX: number; moveY: number; mag: number } {
  const v = mapThumbstick(dx, dy, radius, 0.14, 1.2);
  return { moveX: v.x, moveY: v.y === 0 ? 0 : -v.y, mag: v.mag };
}

/**
 * On-screen touchscreen controls for Isle of Aegis:
 * - Left virtual thumbstick (360-degree analog movement on foot, throttle + steer in vehicles)
 * - Right half drag-to-look (and simultaneous drag-to-aim while holding Fire)
 * - Ergonomic right-thumb action buttons that adapt between on-foot and vehicle modes
 */
export class TouchControls {
  readonly root: HTMLElement;
  private readonly input: Input;
  private readonly onAudio: () => void;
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
  private sprintToggle = false;
  private aimToggle = false;
  private riding = false;

  constructor(input: Input, onAudio: () => void) {
    this.input = input;
    this.onAudio = onAudio;
    this.enabled = probeTouchEnvironment();

    this.stickKnob = el("span", { class: "touch-knob" });
    this.stickBase = el("div", { class: "touch-stick-base" }, this.stickKnob);
    this.stickZone = el("div", { class: "touch-stick-zone", "aria-label": "Move thumbstick" }, this.stickBase);
    this.lookZone = el("div", { class: "touch-look-zone", "aria-label": "Look area" });

    const btn = (id: string, label: string, cls: string, aria: string) => {
      const b = el("button", { type: "button", class: `touch-btn ${cls}`, "aria-label": aria }, label);
      this.btns[id] = b;
      return b;
    };

    const topBar = el(
      "div",
      { class: "touch-top" },
      btn("pause", "PAUSE", "touch-pill", "Pause menu"),
      btn("map", "MAP", "touch-pill", "Tactical map"),
      btn("inv", "BAG", "touch-pill", "Inventory"),
      btn("med", "MED", "touch-pill touch-med", "Use med-stim or horn"),
    );

    const actions = el(
      "div",
      { class: "touch-actions" },
      btn("interact", "USE", "touch-act touch-use", "Interact or hack"),
      btn("vehicle", "DRIVE", "touch-act touch-veh", "Enter or exit vehicle"),
      btn("aim", "ADS", "touch-act touch-ads", "Aim down sights"),
      btn("reload", "RELOAD", "touch-act touch-reload", "Reload or switch view"),
      btn("weapon", "WEAP", "touch-act touch-weap", "Next weapon"),
      btn("sprint", "SPRINT", "touch-act touch-sprint", "Sprint or boost"),
      btn("jump", "JUMP", "touch-act touch-jump", "Jump or handbrake"),
      btn("fire", "FIRE", "touch-fire", "Fire weapon"),
    );

    this.root = el("div", { class: "touch-ui", hidden: true }, this.lookZone, this.stickZone, topBar, actions);
    this.bind();
  }

  get active(): boolean {
    return this.enabled;
  }

  private activate(): void {
    this.onAudio();
    this.input.enableTouch();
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
      if (e.pointerId !== this.stickId) return;
      this.resetStick();
    };
    this.stickZone.addEventListener("pointerup", endStick, o);
    this.stickZone.addEventListener("pointercancel", endStick, o);

    // Right-half drag-to-look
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
        this.input.addTouchLook(e.clientX - this.lookLast.x, e.clientY - this.lookLast.y);
        this.lookLast = { x: e.clientX, y: e.clientY };
      },
      o,
    );
    const endLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    this.lookZone.addEventListener("pointerup", endLook, o);
    this.lookZone.addEventListener("pointercancel", endLook, o);

    // Fire button: hold to fire + drag finger to track targets seamlessly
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
        this.input.setTouchFire(true);
      },
      o,
    );
    fireBtn.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== this.fireId) return;
        e.preventDefault();
        this.input.addTouchLook(e.clientX - this.fireLast.x, e.clientY - this.fireLast.y);
        this.fireLast = { x: e.clientX, y: e.clientY };
      },
      o,
    );
    const endFire = (e: PointerEvent) => {
      if (e.pointerId !== this.fireId) return;
      this.fireId = null;
      fireBtn.classList.remove("down");
      this.input.setTouchFire(false);
    };
    fireBtn.addEventListener("pointerup", endFire, o);
    fireBtn.addEventListener("pointercancel", endFire, o);

    // Hold buttons (Jump/Handbrake, Sprint/Boost)
    this.bindHold(this.btns.jump!, "jump");
    this.bindSprint(this.btns.sprint!);

    // Toggle ADS
    this.btns.aim!.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        this.aimToggle = !this.aimToggle;
        this.input.setTouchAim(this.aimToggle);
        this.btns.aim!.classList.toggle("down", this.aimToggle);
      },
      o,
    );

    // Tap buttons
    this.bindTap(this.btns.reload!, () => this.input.tapTouchAction(this.riding ? "camera" : "reload"));
    this.bindTap(this.btns.interact!, () => this.input.tapTouchAction("interact"));
    this.bindTap(this.btns.vehicle!, () => this.input.tapTouchAction("vehicle"));
    this.bindTap(this.btns.weapon!, () => this.input.cycleTouchWeapon(1));
    this.bindTap(this.btns.pause!, () => this.input.tapTouchAction("pause"));
    this.bindTap(this.btns.map!, () => this.input.tapTouchAction("map"));
    this.bindTap(this.btns.inv!, () => this.input.tapTouchAction("inventory"));
    this.bindTap(this.btns.med!, () => this.input.tapTouchAction("med"));
  }

  private bindHold(b: HTMLButtonElement, action: Action): void {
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
        this.input.setTouchAction(action, true);
      },
      o,
    );
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = null;
      b.classList.remove("down");
      this.input.setTouchAction(action, false);
    };
    b.addEventListener("pointerup", up, o);
    b.addEventListener("pointercancel", up, o);
  }

  private bindSprint(b: HTMLButtonElement): void {
    const o = { signal: this.abort.signal };
    let pid: number | null = null;
    b.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.activate();
        if (this.riding) {
          pid = e.pointerId;
          b.setPointerCapture?.(e.pointerId);
          b.classList.add("down");
          this.input.setTouchAction("sprint", true);
        } else {
          this.sprintToggle = !this.sprintToggle;
          b.classList.toggle("down", this.sprintToggle);
          this.input.setTouchAction("sprint", this.sprintToggle);
        }
      },
      o,
    );
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = null;
      b.classList.remove("down");
      this.input.setTouchAction("sprint", false);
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
    const mapped = mapAegisStick(dx, dy, r);
    this.input.setTouchMove(mapped.moveX, mapped.moveY);
  }

  private resetStick(): void {
    this.stickId = null;
    this.stickBase.classList.remove("live");
    this.stickKnob.style.transform = "";
    this.input.setTouchMove(0, 0);
  }

  /** Clears every active touch gesture (e.g. when a menu or dialogue opens). */
  release(): void {
    if (this.stickId !== null) this.resetStick();
    this.lookId = null;
    this.fireId = null;
    this.sprintToggle = false;
    this.aimToggle = false;
    this.input.setTouchFire(false);
    this.input.setTouchAim(false);
    this.input.setTouchAction("sprint", false);
    this.input.setTouchAction("jump", false);
    for (const b of Object.values(this.btns)) b.classList.remove("down");
  }

  private put(id: string, text: string): void {
    if (this.memo.get(id) === text) return;
    this.memo.set(id, text);
    this.btns[id]!.textContent = text;
  }

  update(g: Game | null, screenOpen: boolean): void {
    const show = this.enabled && !!g && !screenOpen && g.player.alive;
    if (this.root.hidden === show) this.root.hidden = !show;
    if (!show || !g) return;

    const riding = !!g.sys.garage.riding;
    if (riding !== this.riding) {
      this.riding = riding;
      this.sprintToggle = false;
      this.aimToggle = false;
      this.btns.sprint!.classList.remove("down");
      this.btns.aim!.classList.remove("down");
    }

    this.put("jump", riding ? "BRAKE" : "JUMP");
    this.put("sprint", riding ? "BOOST" : "SPRINT");
    this.put("reload", riding ? "VIEW" : "RELOAD");
    this.put("med", riding ? "HORN" : `MED ${g.inventory.items.med}`);
    this.btns.aim!.hidden = riding;
    this.btns.weapon!.hidden = riding || g.inventory.weapons.length < 2;

    const hasPrompt = !!g.sys.interaction.prompt;
    this.btns.interact!.hidden = !hasPrompt;
    this.btns.interact!.classList.toggle("hot", hasPrompt);

    const nearVeh =
      riding ||
      g.sys.garage.vehicles.some((v) => v.alive && Math.hypot(v.x - g.player.x, v.z - g.player.z) < 6.5);
    this.btns.vehicle!.hidden = !nearVeh;
    this.put("vehicle", riding ? "EXIT" : "DRIVE");
    this.btns.vehicle!.classList.toggle("hot", nearVeh && !riding);
  }

  dispose(): void {
    this.abort.abort();
    this.root.remove();
  }
}
