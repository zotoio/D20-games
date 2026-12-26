/** What each key does. The help page and the input both read this. */
export const KEYS = {
  throttle: { name: "Accelerate", codes: ["KeyW", "ArrowUp"], held: true },
  brake: { name: "Brake, nose up in the air", codes: ["KeyS", "ArrowDown"], held: true },
  left: { name: "Steer left, roll left in the air", codes: ["KeyA", "ArrowLeft"], held: true },
  right: { name: "Steer right, roll right in the air", codes: ["KeyD", "ArrowRight"], held: true },
  drift: { name: "Drift, let go to boost. Nose down in the air", codes: ["Space"], held: true },
  overdrive: { name: "Prism Overdrive", codes: ["ShiftLeft", "ShiftRight"], held: false },
  fire: { name: "Fire", codes: ["KeyF"], held: true },
  push: { name: "Mind push", codes: ["KeyQ"], held: false },
  missile: { name: "Portal missile", codes: ["KeyE"], held: false },
  camera: { name: "Change camera", codes: ["KeyC"], held: false },
  reset: { name: "Back to the road", codes: ["KeyR"], held: false },
  mute: { name: "Mute", codes: ["KeyM"], held: false },
  lab: { name: "Effects Lab", codes: ["KeyL"], held: false },
  pause: { name: "Pause", codes: ["Escape", "KeyP"], held: false },
} as const satisfies Record<string, { name: string; codes: readonly string[]; held: boolean }>;
export type Action = keyof typeof KEYS;
export const ACTIONS = Object.keys(KEYS) as Action[];

/** Standard gamepad layout. */
export const PAD_BUTTONS: readonly (readonly [button: number, action: Action, label: string])[] = [
  [7, "throttle", "Right trigger"],
  [6, "brake", "Left trigger"],
  [0, "drift", "A"],
  [2, "overdrive", "X"],
  [5, "drift", "Right bumper"],
  [4, "fire", "Left bumper"],
  [13, "push", "D-pad down"],
  [12, "missile", "D-pad up"],
  [3, "camera", "Y"],
  [1, "reset", "B"],
  [9, "pause", "Start"],
  [8, "lab", "Select"],
];
