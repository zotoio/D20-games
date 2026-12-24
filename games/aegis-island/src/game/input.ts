export type Action =
  | "forward" | "back" | "left" | "right" | "jump" | "sprint" | "crouch" | "reload" | "interact" | "vehicle" | "camera" | "lights"
  | "emp" | "med" | "inventory" | "map" | "pause" | "w1" | "w2" | "w3" | "w4";

const KEYS: Record<string, Action[]> = {
  KeyW: ["forward"], ArrowUp: ["forward"], KeyS: ["back"], ArrowDown: ["back"], KeyA: ["left"], ArrowLeft: ["left"], KeyD: ["right"], ArrowRight: ["right"],
  Space: ["jump"], ShiftLeft: ["sprint"], ShiftRight: ["sprint"], KeyC: ["crouch"], ControlLeft: ["crouch"], KeyR: ["reload"],
  KeyE: ["interact"], KeyF: ["vehicle"], KeyV: ["camera"], KeyL: ["lights"], KeyG: ["emp"], KeyH: ["med"],
  KeyI: ["inventory"], Tab: ["inventory"], KeyM: ["map"], Escape: ["pause"], KeyP: ["pause"],
  Digit1: ["w1"], Digit2: ["w2"], Digit3: ["w3"], Digit4: ["w4"],
};

/**
 * Keyboard and mouse. Pointer lock is preferred; when the page is embedded and the browser refuses
 * it, looking still works by moving the mouse over the view, with the screen edges turning further.
 */
export class Input {
  fire = false;
  aim = false;
  lookX = 0;
  lookY = 0;
  wheel = 0;
  /** True while the game, not a menu, owns the mouse. */
  engaged = false;
  locked = false;
  /** Set when the browser refused pointer lock at least once. */
  unlockedMode = false;
  onLockLost: () => void = () => undefined;
  onKey: (action: Action) => boolean = () => false;
  private readonly down = new Set<Action>();
  private readonly pressed = new Set<Action>();
  private readonly canvas: HTMLCanvasElement;
  private readonly abort = new AbortController();
  private edgeX = 0;
  private edgeY = 0;
  private lastX: number | null = null;
  private lastY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const o = { signal: this.abort.signal };
    window.addEventListener("keydown", (e) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
      const acts = KEYS[e.code];
      if (!acts || (typing && e.code !== "Escape")) return;
      if (e.repeat) {
        if (this.engaged) e.preventDefault();
        return;
      }
      // Menus see the key first; if they use it, the game does not.
      if (acts.some((a) => this.onKey(a))) {
        e.preventDefault();
        return;
      }
      if (!this.engaged) return;
      e.preventDefault();
      for (const a of acts) {
        this.down.add(a);
        this.pressed.add(a);
      }
    }, o);
    window.addEventListener("keyup", (e) => {
      for (const a of KEYS[e.code] ?? []) this.down.delete(a);
    }, o);
    window.addEventListener("blur", () => this.release(), o);
    canvas.addEventListener("mousedown", (e) => {
      if (!this.engaged) return;
      if (!this.locked) this.lock();
      if (e.button === 0) this.fire = true;
      if (e.button === 2) this.aim = true;
    }, o);
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.fire = false;
      if (e.button === 2) this.aim = false;
    }, o);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    window.addEventListener("mousemove", (e) => {
      if (!this.engaged) return;
      if (this.locked) {
        // Some browsers emit a single huge delta right after locking.
        if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) {
          this.lookX += e.movementX;
          this.lookY += e.movementY;
        }
        return;
      }
      if (this.lastX !== null) {
        this.lookX += e.clientX - this.lastX;
        this.lookY += e.clientY - this.lastY;
      }
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      this.edgeX = Math.abs(nx) > 0.82 ? (nx - Math.sign(nx) * 0.82) * 5.5 : 0;
      this.edgeY = Math.abs(ny) > 0.86 ? (ny - Math.sign(ny) * 0.86) * 4 : 0;
    }, o);
    document.addEventListener("mouseleave", () => {
      this.lastX = null;
      this.edgeX = this.edgeY = 0;
    }, o);
    canvas.addEventListener("wheel", (e) => {
      if (!this.engaged) return;
      e.preventDefault();
      this.wheel += Math.sign(e.deltaY);
    }, { ...o, passive: false });
    document.addEventListener("pointerlockchange", () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.unlockedMode = false;
      if (was && !this.locked && this.engaged) this.onLockLost();
    }, o);
    document.addEventListener("pointerlockerror", () => (this.unlockedMode = true), o);
  }

  private lock(): void {
    try {
      const r = this.canvas.requestPointerLock() as Promise<void> | undefined;
      r?.catch(() => (this.unlockedMode = true));
    } catch {
      this.unlockedMode = true;
    }
  }

  engage(): void {
    this.engaged = true;
    this.lastX = null;
    this.edgeX = this.edgeY = 0;
    if (!this.locked) this.lock();
  }

  disengage(): void {
    this.engaged = false;
    this.release();
    if (this.locked) document.exitPointerLock();
  }

  private release(): void {
    this.down.clear();
    this.pressed.clear();
    this.fire = this.aim = false;
    this.lookX = this.lookY = this.wheel = 0;
  }

  held(a: Action): boolean {
    return this.down.has(a);
  }

  /** True once per key press. */
  take(a: Action): boolean {
    return this.pressed.delete(a);
  }

  /** Mouse travel since the last call, in pixels. */
  takeLook(dt: number): { x: number; y: number } {
    const edge = this.engaged && !this.locked ? 900 * dt : 0;
    const r = { x: this.lookX + this.edgeX * edge, y: this.lookY + this.edgeY * edge };
    this.lookX = this.lookY = 0;
    return r;
  }

  takeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  endFrame(): void {
    this.pressed.clear();
  }

  /** Used by the QA hooks to drive the game without real devices. */
  simulate(a: Action, on: boolean): void {
    if (on) {
      this.down.add(a);
      this.pressed.add(a);
    } else this.down.delete(a);
  }

  dispose(): void {
    this.abort.abort();
    if (this.locked) document.exitPointerLock();
  }
}
