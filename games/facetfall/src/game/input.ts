export interface PlayIntent {
  left: boolean;
  right: boolean;
  down: boolean;
  rotL: boolean;
  rotR: boolean;
  hard: boolean;
  cubeL: boolean;
  cubeR: boolean;
  cubeU: boolean;
  cubeD: boolean;
  pushL: boolean;
  pushR: boolean;
  pause: boolean;
  help: boolean;
}

export function emptyIntent(): PlayIntent {
  return {
    left: false,
    right: false,
    down: false,
    rotL: false,
    rotR: false,
    hard: false,
    cubeL: false,
    cubeR: false,
    cubeU: false,
    cubeD: false,
    pushL: false,
    pushR: false,
    pause: false,
    help: false,
  };
}

export class IntentReader {
  readonly keys = new Set<string>();
  queued = emptyIntent();
  dragX = 0;
  dragY = 0;
  dragging = false;
  pointerOnCube = false;

  press(code: string): void {
    this.keys.add(code);
    if (code === "ArrowLeft" || code === "KeyA") this.queued.left = true;
    if (code === "ArrowRight" || code === "KeyD") this.queued.right = true;
    if (code === "ArrowDown" || code === "KeyS") this.queued.down = true;
    if (code === "KeyZ" || code === "KeyQ") this.queued.rotL = true;
    if (code === "ArrowUp" || code === "KeyW" || code === "KeyX") this.queued.rotR = true;
    if (code === "Space") this.queued.hard = true;
    if (code === "KeyJ") this.queued.cubeL = true;
    if (code === "KeyL") this.queued.cubeR = true;
    if (code === "KeyI") this.queued.cubeU = true;
    if (code === "KeyK") this.queued.cubeD = true;
    if (code === "KeyU") this.queued.pushL = true;
    if (code === "KeyO") this.queued.pushR = true;
    if (code === "Escape" || code === "KeyP") this.queued.pause = true;
    if (code === "KeyH" || code === "F1") this.queued.help = true;
  }

  release(code: string): void {
    this.keys.delete(code);
  }

  consume(): PlayIntent {
    const out = { ...this.queued };
    this.queued = emptyIntent();
    if (this.keys.has("ArrowDown") || this.keys.has("KeyS")) out.down = true;
    return out;
  }
}
