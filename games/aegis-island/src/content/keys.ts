import { WEAPONS, WEAPON_IDS, type WeaponSlot } from "./weapons.ts";

const BASE_ACTIONS = [
  "forward", "back", "left", "right", "jump", "sprint", "crouch", "reload", "interact", "vehicle", "camera", "lights", "laser",
  "emp", "med", "inventory", "map", "guide", "pause",
] as const;
type BaseAction = (typeof BASE_ACTIONS)[number];
/** Everything a key can do. Each weapon in the content table adds its own slot. */
export type Action = BaseAction | WeaponSlot;
export const ACTIONS: readonly Action[] = [...BASE_ACTIONS, ...WEAPON_IDS.map((w) => WEAPONS[w].slot)];
export type KeyPair = [string | null, string | null];
export type KeyMap = Record<Action, KeyPair>;

const perSlot = <T>(pick: (w: (typeof WEAPONS)[keyof typeof WEAPONS]) => T) => Object.fromEntries(WEAPON_IDS.map((id) => [WEAPONS[id].slot, pick(WEAPONS[id])])) as Record<WeaponSlot, T>;

export const ACTION_NAMES: Record<Action, string> = {
  forward: "Forward, accelerate", back: "Back, reverse", left: "Left", right: "Right", jump: "Jump, handbrake", sprint: "Sprint, boost", crouch: "Crouch",
  reload: "Reload", interact: "Talk, hack, open", vehicle: "Enter or leave vehicle", camera: "Vehicle view", lights: "Lights", emp: "Throw EMP", med: "Med-stim, horn",
  inventory: "Inventory", map: "Map", guide: "Field guide", pause: "Pause", laser: "Weapon laser",
  ...perSlot((w) => w.label),
};

export const DEFAULT_KEYS: KeyMap = {
  forward: ["KeyW", "ArrowUp"], back: ["KeyS", "ArrowDown"], left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"],
  jump: ["Space", null], sprint: ["ShiftLeft", "ShiftRight"], crouch: ["KeyC", "ControlLeft"], reload: ["KeyR", null],
  interact: ["KeyE", null], vehicle: ["KeyF", null], camera: ["KeyV", null], lights: ["KeyL", null], laser: ["KeyT", null], emp: ["KeyG", null], med: ["KeyH", null],
  inventory: ["KeyI", "Tab"], map: ["KeyM", null], guide: ["KeyB", null], pause: ["Escape", "KeyP"],
  ...perSlot((w): KeyPair => [w.key, null]),
};

/** Codes a browser reports for physical keys. Function keys are left to the browser. */
const CODE = /^(Key[A-Z]|Digit\d|Numpad[A-Za-z0-9]{1,10}|Arrow(Up|Down|Left|Right)|(Shift|Control|Alt)(Left|Right)|Space|Tab|Enter|Backspace|CapsLock|Escape|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Insert|Delete|Home|End|Page(Up|Down)|IntlBackslash)$/;
export const isBindable = (code: string): boolean => CODE.test(code);

const NAMES: Record<string, string> = {
  Space: "Space", Escape: "Esc", ShiftLeft: "Shift", ShiftRight: "Right Shift", ControlLeft: "Ctrl", ControlRight: "Right Ctrl", AltLeft: "Alt", AltRight: "Right Alt",
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", IntlBackslash: "\\",
  Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", CapsLock: "Caps", PageUp: "Page Up", PageDown: "Page Down",
};
export const keyName = (code: string | null): string => (!code ? "" : (NAMES[code] ?? code.replace(/^(Key|Digit)/, "").replace(/^Numpad/, "Num ")));

/** The key to show in a prompt: the first one bound, or a question mark when there is none. */
export const keyFor = (keys: KeyMap, a: Action): string => keyName(keys[a][0] ?? keys[a][1]) || "?";
