import { ACTION_NAMES, keyFor, keyName, type Action } from "../content/keys.ts";
import type { Settings } from "../content/settings/index.ts";
import { WEAPONS, WEAPON_IDS } from "../content/weapons.ts";
import { el } from "./dom.ts";

export const button = (label: string, act: () => void, cls = "", note = "") => el("button", { type: "button", class: `btn ${cls}`, on: { click: act } }, el("span", {}, label), note ? el("small", {}, note) : null);

export const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

const LISTED: readonly Action[] = ["jump", "sprint", "crouch", "reload", "interact", "vehicle", "camera", "lights", "laser", "emp", "med", "inventory", "map", "guide", "pause"];

export function controlsList(s: Settings): HTMLElement {
  const keys = (a: Action) => s.keys[a].filter(Boolean).map(keyName).join(" or ") || "Not set";
  const first = (...a: Action[]) => a.map((k) => keyFor(s.keys, k)).join(" ");
  const rows: [string, string][] = [
    [first("forward", "left", "back", "right"), "Move, drive"],
    ["Mouse", "Look, aim the turret"],
    [s.swapButtons ? "Right / left click" : "Left / right click", "Fire / aim"],
    [`${first(...WEAPON_IDS.map((w) => WEAPONS[w].slot))}, wheel`, "Weapons"],
    ...LISTED.map((a): [string, string] => [keys(a), ACTION_NAMES[a]]),
    ["Inventory", "Field kit, recovered logs, and the field journal of local jobs"],
    ["Help", "Controls, touch, and mechanics only. The island is not explained here."],
  ];
  return el("dl", { class: "controls" }, ...rows.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]));
}
