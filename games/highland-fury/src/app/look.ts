/**
 * First-person mouse look helper: prefers pointer lock on click, with click-drag & edge-turn fallback
 * when pointer lock is unavailable (embedded frames or headless QA).
 */
export class LookControls {
  locked = false;
  unlockedMode = false;
  private engaged = false;
  private lookX = 0;
  private lookY = 0;
  private edgeX = 0;
  private edgeY = 0;
  private lastX: number | null = null;
  private lastY = 0;
  private readonly canvas: HTMLCanvasElement;
  private readonly abort = new AbortController();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const o = { signal: this.abort.signal };

    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.engaged) return;
        // Never request pointer lock from touch or pen taps — it hijacks every HUD/modal tap on mobile!
        if (e.pointerType !== "mouse") return;
        if (e.button === 0 && !this.locked) this.requestLock();
      },
      o,
    );

    window.addEventListener(
      "mousemove",
      (e) => {
        if (!this.engaged) return;
        if (this.locked) {
          if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) {
            this.lookX += e.movementX;
            this.lookY += e.movementY;
          }
          return;
        }
        if (e.buttons & 1) {
          if (this.lastX !== null) {
            this.lookX += e.clientX - this.lastX;
            this.lookY += e.clientY - this.lastY;
          }
          this.lastX = e.clientX;
          this.lastY = e.clientY;
        } else {
          this.lastX = null;
        }
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
        this.edgeX = Math.abs(nx) > 0.85 ? (nx - Math.sign(nx) * 0.85) * 4.5 : 0;
        this.edgeY = Math.abs(ny) > 0.88 ? (ny - Math.sign(ny) * 0.88) * 3.0 : 0;
      },
      o,
    );

    document.addEventListener(
      "pointerlockchange",
      () => {
        this.locked = document.pointerLockElement === canvas;
        if (this.locked) this.unlockedMode = false;
      },
      o,
    );
    document.addEventListener(
      "pointerlockerror",
      () => {
        this.unlockedMode = true;
      },
      o,
    );
  }

  requestLock(): void {
    try {
      const r = this.canvas.requestPointerLock() as Promise<void> | undefined;
      r?.catch(() => {
        this.unlockedMode = true;
      });
    } catch {
      this.unlockedMode = true;
    }
  }

  setEngaged(on: boolean): void {
    this.engaged = on;
    if (!on && this.locked) document.exitPointerLock();
    if (!on) {
      this.lookX = this.lookY = this.edgeX = this.edgeY = 0;
      this.lastX = null;
    }
  }

  takeLook(dt: number): { x: number; y: number } {
    const edge = this.engaged && !this.locked ? 680 * dt : 0;
    const out = {
      x: this.lookX + this.edgeX * edge,
      y: this.lookY + this.edgeY * edge,
    };
    this.lookX = this.lookY = 0;
    return out;
  }

  dispose(): void {
    this.abort.abort();
    if (this.locked) document.exitPointerLock();
  }
}
